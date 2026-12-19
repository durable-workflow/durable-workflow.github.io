---
sidebar_position: 6
title: Von Laravel-Workflows umsteigen (Rust)
description: Workflows aus Laravel for Rust mit der Crate durable-workflow-laravel zu Durable Workflow verschieben und jedes Workflow-Konzept seiner Entsprechung in Durable Workflow zuordnen.
tags:
  - Rust
  - Laravel
  - migration
  - workers
keywords:
  - Laravel for Rust
  - laravel-rust
  - durable-workflow-laravel
  - Rust-Workflow-Migration
  - durable-workflow:work
---

# Von Laravel-Workflows umsteigen (Rust) {#coming-from-laravel-workflows-rust}

Laravel for Rust (`laravel-rust`) enthält dauerhafte Workflows. Die Methode `handle` einer
`#[workflow]`-Struct speichert jeden `run.step` in einem Store und setzt nach dem zuletzt
gespeicherten Schritt fort. Das genügt vielen Anwendungen. Diese Seite richtet sich an den
Punkt, an dem Sie mehr brauchen als eine Folge von Schritten, Warteoperationen und Pausen auf
einer Queue. Beispiele sind Child-Workflows, Signale und Abfragen, parallele Schritte,
Continue-as-new, Aktivitäts-Heartbeats, Versionierung, Worker in anderen Sprachen oder eine
Laufzeitumgebung mit eigener Historie und Oberfläche.

Durable Workflow läuft in derselben Anwendung. Die Crate `durable-workflow-laravel` ergänzt
einen Service Provider, einen injizierbaren Einstiegspunkt `DurableWorkflow`, einen Befehl
`durable-workflow:work` und ein Test-Fake. Beide Arten von Workflows können nebeneinander
laufen, während Sie sie einzeln umstellen.

## Konzepte im Vergleich {#concepts-side-by-side}

| Laravel for Rust | Durable Workflow | Hinweise |
| --- | --- | --- |
| `#[workflow] impl Checkout { async fn handle(self, run: &Run) }` | `worker.register_typed_workflow("orders.checkout", checkout)` | Der Workflow-Code wird aus der Historie des Servers erneut abgespielt und muss daher deterministisch sein. |
| `run.step("charge card", work)` | `ctx.activity_typed("orders.charge", input)` | Eine Aktivität läuft auf jedem Worker, der ihre Task Queue abfragt, mit eigener Retry-Richtlinie und eigenen Timeouts (`ActivityOptions`). |
| `Step::tries` / `Step::backoff` / `Step::timeout` | `ActivityOptions::retry_policy`, `start_to_close_timeout`, `schedule_to_close_timeout`, `heartbeat_timeout` | Aktivitäten können Fortschritt per Heartbeat melden und an einem Checkpoint fortsetzen. |
| `run.sleep(3.days())` | `ctx.sleep(Duration::from_secs(3 * 86_400))` | Ein dauerhafter Timer, den der Server verwaltet. |
| `run.wait_for::<T>(token)` und `workflow::resume(token, value)` | Ein Signal: `workflows.signal(id, "approve", value)` und im Workflow `ctx.next_signal("approve")` | Signale werden über Workflow-ID und Namen adressiert, nicht über ein Token. |
| `run.inbox_for::<T>(token)` und `Inbox::next` | `ctx.next_signal(name)` in einer Schleife oder ein Nachrichtenstrom (`ctx.message_stream(name)`) | Jeder Aufruf liefert das nächste Signal in Eingangsreihenfolge, auch Signale, die gesendet wurden, bevor der Workflow den Aufruf erreicht hat. |
| `Wait::resume_url` | `DurableWorkflow::signal_url(id, run_id, name, value, expires)` und `signal_url::routes` | Ein signierter Link für ein Signal an einen Lauf. `GET` fragt nach einer Bestätigung, und `POST` sendet das Signal einmal. |
| `webhook_url` | Eine Route in Ihrer Anwendung, die `DurableWorkflow::signal` oder `update` aufruft | Sie wählen die URL, ihre Authentifizierung und ihre Validierung. |
| `Wait::timeout(5.days())` | `ctx.next_signal("approve").timeout(Duration::from_secs(5 * 86_400))` | Liefert `None`, wenn die Frist abläuft, wie in Laravel. |
| `workflow::cancel(run_id)` | `workflows.cancel(id, Some("reason"))` | Kooperative Abbruchbereiche stehen ebenfalls zur Verfügung. |
| `workflow::find(run_id)` / `RunInfo` | `client.describe_workflow(id)`, Laufhistorie und Waterline | |
| `OnboardUser { .. }.start().await` | `workflows.start("users.onboard", input).await` | Startet auf der konfigurierten Task Queue mit einer generierten ID, sofern `StartOptions` nichts anderes festlegen. |
| `workflow::fake()` und `assert_started` | `DurableWorkflow::fake(&app)` und `assert_workflow_started` | Siehe [Mit dem Fake testen](#test-with-the-fake). |
| `laravel queue:work` führt die Schritte aus | `laravel durable-workflow:work` | Worker fragen den Server ab. Ihre Datenbank braucht keine Workflow-Tabellen. |

### Auf eine Genehmigung warten {#waiting-for-an-approval}

Ein Laravel-Workflow wartet auf ein Token und wird über eine URL fortgesetzt:

```rust
let decision = run.wait::<Decision>();
let approve = decision.resume_url(Decision::Approved)?.to_string();
run.step("email the manager", email(approve)).await?;
let decision = decision.timeout(3.days()).await?;
```

In Durable Workflow wartet der Workflow auf ein Signal, und eine gewöhnliche Route sendet es:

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

### Signale, die vor der Warteoperation eintreffen {#signals-before-the-wait}

`ctx.next_signal` liefert auch ein Signal, das eingetroffen ist, bevor der Workflow den Aufruf
erreicht hat, so wie eine Genehmigung, während die E-Mail-Aktivität noch läuft. Wie bei einer
Laravel-Inbox liefert jeder Aufruf das nächste Signal mit diesem Namen in Eingangsreihenfolge,
und ein Aufruf mit abgelaufenem Timeout verbraucht nichts. Ein Laravel-Token behält Werte erst,
nachdem ein Lauf es beansprucht hat. Ein Durable-Workflow-Lauf behält jedes Signal, das an ihn
gesendet wird, solange er offen ist.

`ctx.wait_signal` verhält sich anders. Es wartet nur auf ein Signal, das nach dem Öffnen der
Warteoperation zugestellt wird. Lesen Sie jeden Signalnamen entweder mit `next_signal` oder mit
`wait_signal`. `ctx.next_signal` erfordert Rust SDK 4.33.0 oder neuer.

### Die Entscheidung über einen E-Mail-Link senden {#send-a-signal-from-a-link}

`DurableWorkflow::signal_url` tritt an die Stelle von `resume_url`. Es erzeugt einen signierten
Link, der ein Signal mit festen Argumenten an einen Lauf sendet, bis er abläuft:

```rust
let approve = workflows
    .signal_url(workflow.id(), run_id, "decide", Decision::Approved, 3.days())?
    .build()?;
```

Registrieren Sie `durable_workflow_laravel::signal_url::routes` außerhalb von Gruppen, die eine
Session oder ein CSRF-Token erfordern, denn die Signatur ist die Autorisierung. Laravel signiert
Workflow-ID, Lauf-ID, Signalnamen, Argumente, Request-ID und Ablaufzeit mit `APP_KEY`. Ein
veränderter oder abgelaufener Link erhält daher `403`.

- Ein `GET` des Links zeigt eine Bestätigungsseite und sendet nichts. So genehmigen Mail-Scanner,
  die Links öffnen, nichts. Die Schaltfläche der Seite sendet einen POST an den Link, der das
  Signal sendet.
- Jeder POST desselben Links trägt dieselbe Request-ID, daher zeichnet der Server das Signal
  einmal auf. Signal-URLs brauchen deshalb einen Server, der Request-IDs dedupliziert
  (`capabilities.command_request_keys`, nativer Server 3.9.0 und neuer). Bei jedem anderen
  Server wird ein POST mit `501 Not Implemented` abgelehnt und sendet nichts.
  `workflows.signal_urls_supported()` meldet, welcher Fall vorliegt.
- Ein bereits benutzter Link antwortet weiterhin mit `202 Accepted`, auch nachdem der Lauf
  geschlossen wurde, weil der Server die gespeicherte Empfangsbestätigung für seine Request-ID
  zurückgibt. Ein unbenutzter Link antwortet mit `410 Gone`, sobald der Lauf beendet ist oder als
  neuer Lauf fortgesetzt wurde.
- Jeder, der den Link hat, kann das Signal senden, bis er abläuft, und kann seine Argumente lesen.
  Wählen Sie eine kurze Ablaufzeit und legen Sie keine Geheimnisse in die Argumente, die auf
  2 KiB JSON begrenzt sind.
- Der Query-Parameter `signature` des Links ist die Zugangsberechtigung. Schwärzen Sie ihn in den
  Zugriffsprotokollen von Reverse-Proxys und Load-Balancern. Die Integration protokolliert ihn
  nie.
- Die Routen erlauben 30 Anfragen pro Minute und Client-IP-Adresse (pro Benutzer bei
  angemeldeten Benutzern). Hinter einem Load-Balancer oder Proxy konfigurieren Sie die
  vertrauenswürdigen Proxys von Laravel (`MiddlewareConfig::trust_proxies`), damit das Limit
  jeden Client zählt und nicht den Proxy.

## Was Sie gewinnen {#what-you-gain}

- **Child-Workflows** mit eigener Historie, eigenen Wiederholungen, Parent-Close-Richtlinien
  und Abbruch.
- **Signale, Abfragen und Updates**. Senden Sie Daten hinein, lesen Sie den aktuellen Zustand
  aus und ändern Sie den Zustand mit einem validierten, bestätigten Ergebnis.
- **Parallele Schritte** mit `ctx.parallel`, `join` und `select`, mit einer Fehlerrichtlinie
  pro Gruppe, sowie Sagas mit Kompensation.
- **Continue-as-new** für lang laufende und wiederholende Workflows, mit Budgets für die
  Historiengröße.
- **Heartbeats und bestätigte Checkpoints** für lange Aktivitäten.
- **Versionierung** mit `ctx.patched` und Replay-Tests (`durable_workflow::testing`), bevor
  Sie geänderten Workflow-Code ausliefern.
- **Inbox- und Outbox-Muster**. Nachrichtenströme übertragen eingehende Nachrichten in
  Reihenfolge, und Nebeneffekte werden einmal aufgezeichnet.
- **Polyglotte Worker**. Derselbe Workflow kann Aktivitäten in Go, PHP, Python, Rust oder TypeScript aufrufen,
  weil Nutzlasten ein gemeinsames Avro-Wertschema verwenden.
- **Eine eigene Laufzeitumgebung**. Der selbst gehostete [Server](./server.md) oder Durable
  seine Historie und seine Fehler.

## Installation {#install}

Füge Durable Workflow zu deiner Laravel-for-Rust-Anwendung hinzu.

```sh
cargo add durable-workflow-laravel
```

Die Integration exportiert das Kern-SDK als `durable_workflow_laravel::durable_workflow`. Eine mit `laravel new --rust` erstellte Anwendung enthält bereits Laravel for Rust und Serde mit `derive`. Integration 0.9.0 erfordert Laravel for Rust 0.4.0. Aktualisiere die Framework-Anforderung von `0.3` auf `=0.4.0` und behalte die aktivierten Features der Anwendung bei. Ergänze die Framework-Abhängigkeiten bei einer manuell erstellten Anwendung nach Bedarf.

```sh
cargo add laravel-rust@=0.4.0 --rename laravel
cargo add serde --features derive
```

Optionale Funktionen des Kern-SDK aktivierst du über die Integration. Wähle `payload-protection`, `telemetry` oder `metrics-prometheus`. Verwende zum Beispiel `cargo add durable-workflow-laravel --features payload-protection`.

## Den Provider registrieren {#register-the-provider}

Importiere die gängigen Typen für Workflows, Aktivitäten und Handler aus der Prelude der Integration. Registriere `DurableWorkflowServiceProvider` und füge Workflows und Aktivitäten im Callback `worker` hinzu.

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

`register_typed_laravel_activity` führt jeden Versuch im Anwendungskontext von Laravel aus. Die Aktivität kann `laravel::resolve`, die Datenbank und die Konfiguration verwenden. Für dynamische JSON-Handler gibt es `register_laravel_activity`. Ein `laravel::Error` wird zu einem wiederholbaren `LaravelActivityError` mit der festen Meldung `Laravel activity failed`. Gib einen `ActivityError` zurück, um den öffentlichen Typ, die Meldung und das Wiederholungsmerkmal festzulegen. Bei einem SDK-Fehler wegen einer verlorenen Aktivitätszuweisung bleibt die Behandlung durch das SDK erhalten.

Konfigurieren Sie die Verbindung mit den [Umgebungsvariablen, die alle SDKs gemeinsam verwenden](./sdk-environment.md):
`DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_NAMESPACE`, `DURABLE_WORKFLOW_TASK_QUEUE` und
den Zugangsdaten-Variablen `DURABLE_WORKFLOW_AUTH_TOKEN`, `DURABLE_WORKFLOW_CLIENT_TOKEN` und
`DURABLE_WORKFLOW_WORKER_TOKEN`. Die Integration liest diese Namen ab Version 0.7.0.
Ab Version 0.8.0 liest die Integration außerdem `DURABLE_WORKFLOW_AVRO_JSON`. Damit verwenden beide Clients
und der Worker Avro-JSON-Payloads, wo der Server sie anbietet.
Die Einstellungen bilden den Abschnitt `DurableWorkflowConfig`. Der Client der Anwendung erhält
nie das Worker-Token, daher kann ein Webprozess ohne die Worker-Zugangsdaten laufen. Die
[README der Crate](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
listet jede Einstellung und ihren Standardwert auf.

## Lokale Entwicklung {#local-development}

Starte den Entwicklungsserver in einem Terminal.

```sh
dw server:start-dev
```

Starte deine Laravel-Anwendung und führe ihren Worker in einem separaten Terminal aus.

```sh
laravel durable-workflow:work
```

Mit `APP_ENV=local` und einer Loopback-Adresse verwendet die Integration den
Entwicklungszugang des Servers, wenn keine der drei Durable-Workflow-Zugangsdaten
konfiguriert ist. Setze für einen entfernten Server `DURABLE_WORKFLOW_SERVER_URL` und
die Zugangsdaten für jeden Prozess. Ein Authentifizierungsfehler nennt den Server,
den Namespace und die zu prüfende Einstellung.

## Einen Worker ausführen {#run-a-worker}

Führen Sie den Worker während der Entwicklung mit der `laravel`-CLI aus:

```sh
laravel durable-workflow:work
laravel durable-workflow:work --queue orders --poll-timeout 10 --worker-id web-1
```

Ohne die `laravel`-CLI führen Sie ihn über Cargo mit `cargo run -- durable-workflow:work`
aus. In der Produktion übergeben Sie den Befehl an das Release-Binary, das den Namen Ihres
Projekts trägt: `./example-app durable-workflow:work`.

Der Befehl erstellt einen Worker mit den Worker-Zugangsdaten, führt die `worker`-Callbacks aus
und fragt den Server ab. Strg+C oder SIGTERM beendet den Worker nach seinen laufenden Tasks.
Der Befehl startet nicht ohne registrierte Workflows oder Aktivitäten und nicht, wenn ein
Handler-Name doppelt registriert ist.

Der Service-Provider registriert `durable-workflow:work` selbst, daher steht der Befehl
unabhängig vom Namen Ihrer Crate bereit. Für Ihre eigenen `#[command]`-Funktionen, etwa einen
Befehl, der Workflows startet, gilt das nicht: Laravel for Rust findet sie nur in der
Bibliotheks-Crate der Anwendung mit dem Namen `app`. Eine mit `laravel new` erstellte Anwendung
verwendet diesen Namen bereits. Hat Ihre Bibliothek einen anderen Namen, setzen Sie in
`Cargo.toml` unter `[lib]` den Eintrag `name = "app"`, oder schreiben Sie diese Befehle als
Command-Structs und registrieren Sie sie mit `commands.add`.

## Workflows starten und mit ihnen arbeiten {#start-and-interact}

Handler erhalten `Inject<DurableWorkflow>`:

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

`start` verwendet die konfigurierte Task Queue und eine generierte Workflow-ID wie
`orders-checkout-<uuid>`. `start_with` nimmt `StartOptions` für ID, Task Queue und Timeouts
entgegen. Beide liefern eine `WorkflowInstance`, die signalisiert, abfragt, aktualisiert,
abbricht und mit `result::<T>()` auf das typisierte Ergebnis wartet.
`DurableWorkflow::workflow(id)` liefert eine `WorkflowInstance` für eine bestehende
Workflow-ID. Das Warten auf ein Ergebnis funktioniert sowohl mit der Instanz aus `start` als
auch mit einer aus `workflow(id)`. `DurableWorkflow::client()` liefert den SDK-Client für alles
andere.

Außerhalb eines Handlers, etwa in einem Job oder einer geplanten Aufgabe, lösen Sie denselben
Einstiegspunkt mit `durable_workflow_laravel::workflows()` auf:

```rust
durable_workflow_laravel::workflows()
    .await?
    .signal("order-42", "approve", ())
    .await?;
```

## Mit dem Fake testen {#test-with-the-fake}

`DurableWorkflow::fake(&app)` tauscht ein Fake in den Container ein und gibt es zurück. Setzen
Sie das Fake vor den Requests oder Befehlen ein, die den Dienst verwenden:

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

Das Fake zeichnet Starts, Signale, Abfragen, Updates, Ergebnisabfragen und Abbrüche auf. Es
beantwortet Abfragen, Updates und Ergebnisse mit Werten, die `set_query_result`,
`set_update_result` und `set_workflow_result` festlegen. Seine Assertions sind
`assert_workflow_started`, `assert_workflow_started_with`, `assert_workflow_started_where`,
`assert_workflow_started_times`, `assert_workflow_not_started`, `assert_nothing_started`,
`assert_signal_sent`, `assert_signal_sent_with`, `assert_signal_not_sent`,
`assert_query_requested`, `assert_query_requested_with`, `assert_update_requested`,
`assert_update_requested_with`, `assert_result_requested` und `assert_cancel_requested`. Jede
Assertion gibt das Fake zurück, daher lassen sich Assertions verketten.

Testen Sie den Workflow-Code selbst mit `durable_workflow_laravel::durable_workflow::testing::WorkflowEnvironment`. Es
führt Workflows und Aktivitäten ohne Server aus und spielt aufgezeichnete Historien erneut ab.
Siehe [Offline-Tests und Replay](./rust.md#offline-testing-and-replay).

## Einen Workflow umstellen {#move-a-workflow-over}

1. Registrieren Sie die Durable-Workflow-Version unter einem neuen Workflow-Typ und leiten Sie
   neue Starts dorthin.
2. Lassen Sie laufende Laravel-Läufe zu Ende laufen. Beide Arten laufen nebeneinander.
3. Ersetzen Sie `run.step`-Closures durch Aktivitäten, `run.sleep` durch `ctx.sleep` sowie
   Tokens und Fortsetzungs-URLs durch Signale und eigene Routen.
4. Stellen Sie die Tests von `workflow::fake()` auf `DurableWorkflow::fake(&app)` um.

## Referenz {#reference}

- [Leitfaden zum Rust SDK](./rust.md)
- [Aktivitätsoptionen in den SDKs](./activity-options.md)
- [Rust-API-Referenz](https://rust.durable-workflow.com/)
- [Quellcode und README von `durable-workflow-laravel`](https://github.com/durable-workflow/sdk-rust/tree/main/integrations/laravel)
