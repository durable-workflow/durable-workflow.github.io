---
sidebar_position: 6
title: Go SDK (Vorschau)
description: Das Go SDK für Durable Workflow in der Vorschau kennenlernen, mit seiner typisierten API für Workflows, Aktivitäten, Signale, Abfragen und Updates und seinem heutigen Funktionsumfang.
tags:
  - Go
  - SDK
  - workers
  - polyglot
keywords:
  - Go SDK
  - Durable Workflow Go
  - go.durable-workflow.com/sdk
  - Go-Worker
  - Go-Workflow-Client
---

# Go SDK (Vorschau) {#go-sdk-preview}

:::caution Vorschau

Das Go SDK `v0.35.0` ist eine Vorschau für Entwicklung und Evaluierung. Ihre API ist für v1 eingefroren: Spätere Releases behalten diese Signaturen bei, mit Ausnahme von Bezeichnern, die als `Experimental:` dokumentiert sind. [Upgrade auf v1](https://github.com/durable-workflow/sdk-go/blob/v0.35.0/docs/upgrading-to-v1.md) listet die Änderungen seit v0.33 auf. Die Qualifizierungskriterien für das Ende der Vorschau sind erfüllt: releaseübergreifendes Replay, die vollständige Wiederherstellung nach Decodierfehlern und die Worker-Lebenszyklustests mit dem installierten SDK. [Qualifizierung der Vorschau](https://github.com/durable-workflow/sdk-go/issues/1#issuecomment-7640612456) · [Verbleibende Arbeit für v1](https://github.com/durable-workflow/sdk-go/issues/245).

:::

Mit dem Go SDK schreiben Sie Workflows, Aktivitäten und Worker in Go, auf Basis
desselben dauerhaften Ausführungsmodells und desselben öffentlichen Protokolls
wie die anderen SDKs. Workflow-Code ist schlichtes Go: eine Eingabe-Struct, ein
Ergebnis, ein `workflow.Context` und Fehler, die an den Aufrufer zurückgegeben
werden. Das SDK gibt jeden Workflow-Task aus der Historie wieder, gleicht ihn
mit den aufgezeichneten Befehlen ab und meldet Abweichungen als typisierten
Fehler.

- Modulpfad: `go.durable-workflow.com/sdk`
- Dokumentationsseite: [go.durable-workflow.com](https://go.durable-workflow.com/)
- Quellcode: [durable-workflow/sdk-go](https://github.com/durable-workflow/sdk-go)
- Go-Versionen: die beiden neuesten Hauptversionen, Go 1.26 und Go 1.27
- Laufzeitumgebung: ein selbst gehosteter nativer Server oder
  `dw server:start-dev`, der das Worker-Protokoll `1.20` anbietet

Verwenden Sie den [2.0-Fähigkeitsindex](/docs/capabilities/), um SDKs zu
vergleichen. Diese Seite beschreibt nur, was das Go SDK heute unterstützt.

## Pakete {#packages}

| Importpfad | Inhalt |
| --- | --- |
| `go.durable-workflow.com/sdk` | Typisierte Referenzen (`Workflow`, `Activity`, `Signal`, `Query`, `Update`), `Unit` und `ApplicationError`. Der Paketname ist `durableworkflow`; die Beispiele importieren es als `dw`. |
| `go.durable-workflow.com/sdk/workflow` | Replay-sichere Workflow-Operationen und `workflow.Context`. |
| `go.durable-workflow.com/sdk/worker` | Die Registry, der verwaltete `Worker`, Hilfsfunktionen für Aktivitäten und der Offline-Replayer. |
| `go.durable-workflow.com/sdk/client` | Ausführungen starten sowie Signale, Abfragen, Updates und Abbruchanforderungen senden. Der Client importiert keinen Worker-Code. |
| `go.durable-workflow.com/sdk/metrics` | Das Interface `Recorder` und die gemeinsamen Metriknamen. |
| `go.durable-workflow.com/sdk/payload` | `Codec` und das Interface `Protector` für den Nutzlastschutz. |
| `go.durable-workflow.com/sdk/payloadcrypto` | Ein separates Modul mit einem XChaCha20-Poly1305-Schlüsselring für `payload.Codec`. |
| `go.durable-workflow.com/sdk/otel` | Ein separates Modul, das einen OpenTelemetry-Meter an `metrics.Recorder` anpasst. |
| `go.durable-workflow.com/sdk/workflowtest` | Ein separates Modul, das für Tests einen isolierten Entwicklungsserver startet. |

Das Kernmodul hängt nur von der Go-Standardbibliothek ab. Nutzlasten verwenden
das gemeinsame Avro-Format `Value`, sodass ein Go-Worker Eingaben und
Ergebnisse mit PHP-, Python- und Rust-Workern austauscht.

## Installation {#install}

Installieren Sie die veröffentlichte Vorschau in Ihrem Go-Modul:

```sh
go get go.durable-workflow.com/sdk@v0.35.0
```

## Den ersten Workflow ausführen {#run-from-source}

Sie benötigen Go 1.26 oder 1.27, `curl` und die
[Durable Workflow CLI](./cli.mdx), die den Entwicklungsserver bereitstellt. Verwenden Sie für dieses Beispiel
CLI 2.17.0. Starten Sie den Server in einem Terminal mit einer privaten Token-Datei:

```sh
workdir=$(mktemp -d)
printf '%s\n' "$workdir"
(umask 077; openssl rand -hex 24 > "$workdir/token")
dw server:start-dev --host=127.0.0.1 --port=0 --db=sqlite \
  --data-dir="$workdir/data" --token-file="$workdir/token"
```

Öffnen Sie in einem zweiten Terminal ein leeres Verzeichnis. Ersetzen Sie `PORT` durch den vom Server ausgegebenen Port und `/path/to/workdir` durch das im ersten Terminal ausgegebene Verzeichnis:

```sh
curl -fsSLo main.go https://raw.githubusercontent.com/durable-workflow/sdk-go/v0.35.0/examples/firstworkflow/main.go
go mod init hello-workflow
go get go.durable-workflow.com/sdk@v0.35.0
DW_ENDPOINT="http://127.0.0.1:PORT" DW_AUTH_TOKEN="$(cat /path/to/workdir/token)" go run .
```

Das Beispiel registriert einen Go-Worker, startet eine Ausführung, schließt
deren Workflow-Task ab und gibt `Hello, Durable Workflow!` aus.

Die [Schnellstartanleitung im Repository](https://github.com/durable-workflow/sdk-go/tree/v0.35.0#run-your-first-workflow) zeigt auch, wie Sie das Beispiel aus einer lokalen Kopie des Repositorys ausführen.

## Workflows und Aktivitäten benennen {#typed-references}

Jeder Workflow, jede Aktivität, jedes Signal, jede Abfrage und jedes Update hat
einen expliziten Wire-Namen, der über eine typisierte Referenz an die
zugehörigen Go-Typen gebunden ist. Namen werden nie aus Go-Funktionssymbolen
abgeleitet, daher ändert das Umbenennen einer Funktion die Historie nicht. Ein
in einem anderen SDK geschriebener Workflow oder eine dort geschriebene
Aktivität wird unter demselben Namen aufgerufen.

Das SDK bereinigt Namen nach den Regeln des Servers, bevor es sie überträgt.

```go
package orders

import dw "go.durable-workflow.com/sdk"

type OrderInput struct {
	OrderID string
}

type ChargeInput struct {
	OrderID string
}

type Approval struct {
	Approved bool
}

var (
	ProcessOrder = dw.Workflow[OrderInput, string]("orders.process")
	ChargeCard   = dw.Activity[ChargeInput, string]("orders.charge")
	Approve      = dw.Signal[Approval]("orders.approve")
	Status       = dw.Query[dw.Unit, string]("orders.status")
	SetNote      = dw.Update[Note, string]("orders.set-note")
)

type Note struct {
	Text string
}
```

Jede Eingabe ist genau eine Struct. Verwenden Sie `dw.Unit`, wenn eine
Operation keine Eingabe annimmt oder kein Ergebnis zurückgibt.

## Workflows {#workflows}

Ein Workflow ist eine Funktion, die einen `workflow.Context` und die
Eingabe-Struct entgegennimmt. Dauerhafte Operationen sind Funktionen im Paket
`workflow`:

| Operation | Verhalten |
| --- | --- |
| `workflow.CallActivity(ctx, ref, input)` | Plant eine entfernte Aktivität ein und wartet auf ihr typisiertes Ergebnis. |
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | Legt die Aktivitätswarteschlange, Fristen und Wiederholungsrichtlinie für diesen Aufruf fest. |
| `workflow.CallChildWorkflow(ctx, ref, input)` | Startet einen Kind-Workflow in der Queue des Eltern-Workflows und wartet auf sein typisiertes Ergebnis. |
| `workflow.Sleep(ctx, duration)` | Wartet auf einen dauerhaften Timer. Die Dauer ist eine positive ganze Zahl von Sekunden. |
| `workflow.AwaitSignal(ctx, ref)` | Wartet auf die nächste Eingabe eines Signals. |
| `workflow.AwaitCondition(ctx, options, predicate)` | Wartet, bis ein Prädikat über den Workflow-Zustand wahr ist, optional mit Timeout. |
| `workflow.SideEffect(ctx, callback)` | Zeichnet einen nichtdeterministischen Wert einmal auf und verwendet ihn beim Replay wieder. |
| `workflow.Patched(ctx, changeID)` | Verwendet beim Replay die aufgezeichnete Patch-Entscheidung. Die gestufte Aktivierung erfordert einen Native Server, der Protokoll 1.24 aushandelt. |
| `workflow.ContinueAsNew(ctx, input)` | Schließt die Ausführung und startet eine neue Ausführung desselben Workflows in derselben Queue. |
| `ctx.Now()` | Gibt die beim Replay reproduzierte Workflow-Zeit zurück. |
| `workflow.WithValue(ctx, key, value)` | Hängt einen workflowbezogenen Wert an, den Signal- und Update-Handler lesen können. |

```go
package orders

import (
	"time"

	"go.durable-workflow.com/sdk/workflow"
)

func processOrder(ctx workflow.Context, input OrderInput) (string, error) {
	approval, err := workflow.AwaitSignal(ctx, Approve)
	if err != nil {
		return "", err
	}
	if !approval.Approved {
		return "rejected", nil
	}
	if err := workflow.Sleep(ctx, 30*time.Second); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID})
}
```

Geben Sie den Fehler jeder dauerhaften Operation sofort zurück. Das SDK nutzt
ihn, um den Workflow an dieser Operation anzuhalten und beim nächsten Task
fortzusetzen.

Workflow-Code muss deterministisch sein. Lesen Sie die Zeit mit `ctx.Now()`,
erzeugen Sie Zufallswerte innerhalb von `workflow.SideEffect` und führen Sie
I/O in Aktivitäten aus. Starten Sie keine Goroutinen, verwenden Sie über
dauerhafte Operationen hinweg weder Channels noch `select`, und lesen Sie nicht
die Systemuhr. Der Worker verwaltet die Goroutinen jedes Workflow-Tasks und
gibt den Task ohne zwischengespeicherten Zustand aus der Historie wieder.

`AwaitCondition` erwartet einen stabilen `Key`, eine `Revision`, die sich
ändert, wenn sich das Replay-Verhalten des Prädikats ändert, und optional ein
`Timeout` in ganzen Sekunden. Die Funktion gibt `false` zurück, wenn das
Timeout abläuft, bevor das Prädikat wahr wird. Mit `worker.RegisterSignal`
registrierte Signal-Handler laufen vor jeder erneuten Auswertung:

```go
type approvedKey struct{}

func waitForApproval(ctx workflow.Context, _ dw.Unit) (bool, error) {
	approved := false
	ctx = workflow.WithValue(ctx, approvedKey{}, &approved)
	return workflow.AwaitCondition(ctx, workflow.ConditionOptions{
		Key: "orders.approved", Revision: "r1", Timeout: time.Hour,
	}, func() bool { return approved })
}

func applyApproval(ctx workflow.Context, input Approval) error {
	*ctx.Value(approvedKey{}).(*bool) = input.Approved
	return nil
}
```

Parallele Gruppen und die Auswahl des ersten Abschlusses werden teilweise unterstützt. Weitere Einschränkungen stehen unter [Noch nicht unterstützt](#not-yet-supported).

## Aktivitäten {#activities}

Seit Native Server 3.35.0 gilt für neu geplante Remote-Aktivitäten ohne Start-to-close-, Schedule-to-close- oder Heartbeat-Zeitlimit eine Stunde pro Versuch. Siehe [Namespace-Einstellung und Zeitlimitregeln](./activity-options.md#default-remote-activity-deadline).

Eine Aktivität ist eine gewöhnliche Go-Funktion, die einen `context.Context`
und eine Eingabe-Struct entgegennimmt. Sie kann I/O ausführen, andere Dienste
aufrufen und blockieren.

```go
func chargeCard(ctx context.Context, input ChargeInput) (string, error) {
	worker.ActivityLogger(ctx).Info("charging card", "order", input.OrderID)
	if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{Message: "authorizing"}); err != nil {
		return "", err
	}
	return "charge-" + input.OrderID, nil
}
```

- **Heartbeats.** `worker.RecordActivityHeartbeat` meldet den Fortschritt und
  erneuert die Lease des Tasks, wenn der Server die Lease-Erneuerung anbietet.
  Die Ausführungsfrist des Versuchs bleibt unverändert. Die Funktion gibt
  `worker.ErrActivityHeartbeatUnavailable` zurück, wenn der Kontext keinen
  Heartbeat-Sender hat, etwa außerhalb eines Aktivitäts-Callbacks, und
  `worker.ErrActivityHeartbeatTooLarge`, wenn der Fortschritt das angekündigte
  Nutzlastlimit überschreitet.
- **Abbruch und Fristen.** Der Aktivitätskontext endet, wenn der Versuch
  endet. `context.Cause(ctx)` nennt den Grund: `worker.ErrActivityCancelled`,
  wenn der Server den Versuch abbricht, `worker.ErrActivityWorkerLost`, wenn
  der Server den Anspruch des Workers zurückweist, `worker.ErrWorkerShutdown`,
  wenn der Worker stoppt, oder einen `*worker.ActivityTimeoutError` mit der
  Timeout-Art in `Kind`.
- **Wiederholungen und Timeouts.** Mit `workflow.CallActivityWithOptions(ctx, ref, input, options)` legen Sie die Warteschlange, Fristen und Wiederholungsrichtlinie fest. Timeouts und Wartezeiten vor Wiederholungen werden in ganzen Sekunden angegeben.

## Einen Worker registrieren und ausführen {#worker}

Binden Sie jede Referenz in einer `worker.Registry` an ihren Handler und
führen Sie dann einen `worker.Worker` auf einer Task-Queue aus. Bevor der
Worker pollt, weist die Registrierung ungültige Wire-Namen, Eingaben, die keine
Structs sind, nil-Handler, doppelte Namen und Alias-Kollisionen zurück. Ein
Kollisionsfehler nennt beide Registrierungsstellen.

Das Go SDK liest keine Umgebungsvariablen. Die folgenden Beispiele lesen die
[Namen, die alle SDKs gemeinsam verwenden](./sdk-environment.md), und übergeben
die Werte selbst.

```go
package main

import (
	"context"
	"errors"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var registry worker.Registry
	if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterSignal(&registry, ProcessOrder, Approve, func(workflow.Context, Approval) error { return nil }); err != nil {
		log.Fatal(err)
	}
	if err := worker.RegisterActivity(&registry, ChargeCard, chargeCard); err != nil {
		log.Fatal(err)
	}

	w := worker.New(&registry, worker.Config{
		Endpoint:        os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
		Token:           os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
		TaskQueue:       "orders",
		WorkerID:        "orders-worker-1",
		ShutdownTimeout: 20 * time.Second,
	})
	if err := w.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatal(err)
	}
}
```

`Run` registriert den Worker, pollt Workflow-, Aktivitäts- und Abfrage-Tasks
und kehrt zurück, nachdem der Worker alle laufenden Arbeiten abgeschlossen und
sich abgemeldet hat. Er führt bis zu `MaxConcurrentWorkflowTasks` Workflow-Tasks
und `MaxConcurrentActivityTasks` Aktivitäts-Tasks gleichzeitig aus (standardmäßig
je 10; setzen Sie 1 für serielle Ausführung). Jede Art hält einen Long Poll
offen und beansprucht den nächsten Task, während frühere noch laufen, daher
müssen Aktivitäts-Handler für die nebenläufige Verwendung sicher sein. Wenn
`ctx` endet oder `Stop(ctx)` aufgerufen wird, beendet der Worker das Polling,
gewährt laufenden Tasks `ShutdownTimeout` (standardmäßig 20 Sekunden), bevor er
sie mit `worker.ErrWorkerShutdown` abbricht, wartet auf ihre Meldungen und
meldet sich ab. Ein Worker läuft nur einmal.

`Config` akzeptiert außerdem `Namespace` (Standard `default`),
einen `HTTPClient`, einen `Logger` (`*slog.Logger`), einen `Metrics`-Recorder
und `WorkflowWarningAfter`, das eine Warnung protokolliert, wenn Workflow-Code
länger als fünf Sekunden läuft, ohne eine dauerhafte Operation zu erreichen.

Wird eine `WorkerID` wiederverwendet, löst sie den Fence der vorherigen
Inkarnation im selben Namespace ab. Für Skripte und Tests gibt
`worker.Register` eine `Registration` zurück, deren Methoden `RunOneWorkflow`,
`RunOneActivity` und `RunOneQuery` jeweils einen Task bearbeiten; `Deregister`
gibt sie wieder frei.

Verwenden Sie `worker.RegisterWorkflowWithOptions` mit
`WorkflowRegistrationOptions{Revision: ...}`, um einem Workflow eine selbst
festgelegte Replay-Revision zu geben. Dieselben Optionen enthalten auch
`Aliases`. Behalten Sie die Revision bei,
wenn ein gleichwertiger Build den Workflow verschiebt oder neu kompiliert, und
ändern Sie sie nach einer beabsichtigten Änderung seines Replay-Verhaltens.

## Einen Workflow mit dem Client starten {#client}

```go
sdk, err := client.New(client.Config{
	Endpoint: os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:    os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
})
if err != nil {
	return err
}
handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
	WorkflowID: "order-1042",
	TaskQueue:  "orders",
}, OrderInput{OrderID: "1042"})
if err != nil {
	return err
}
result, err := handle.Result(ctx)
```

`client.Start` gibt ein `*client.Handle` für die ausgewählte Ausführung mit
deren `WorkflowID` und `RunID` zurück. `Result` wartet, bis die Ausführung
abgeschlossen ist, und dekodiert das typisierte Ergebnis. `client.Config`
akzeptiert außerdem `Namespace`, `HTTPClient`, `Logger` und `Metrics`. Ohne
`HTTPClient` lehnt der Client Weiterleitungen ab.

Um einen Workflow über seinen Namen zu starten, etwa einen von einem anderen
SDK registrierten, verwenden Sie
`sdk.StartNamed(ctx, name, options, arguments...)`. Die Methode gibt ein `*client.Handle[any]` zurück.

## Signale {#signals}

Deklarieren Sie ein Signal mit `worker.RegisterSignal` an seinem Workflow,
damit der Server es zulässt, und senden Sie es dann vom Client:

```go
err := client.Signal(ctx, handle, Approve, Approval{Approved: true})
```

Im Workflow-Code gibt `workflow.AwaitSignal` die nächste Eingabe direkt zurück.
Ein für eine `AwaitCondition`-Wartestelle registrierter Signal-Handler läuft
synchron mit den Werten des Workflows und kann keine dauerhaften Operationen
auslösen.

## Abfragen {#queries}

Go-Abfragen erfordern Native Server 3.30.0 oder höher. Der Worker benötigt
die Replay-Uhr, die mit Abfrageaufgaben gesendet wird. Der Entwicklungsserver
in CLI 2.16.0 und höher sendet sie. Der Entwicklungsserver in CLI 2.15.0 und
früher antwortet auf Go-Abfragen mit HTTP 409 (`query_rejected`).

Registrieren Sie einen Abfrage-Handler mit `worker.RegisterQuery` und rufen Sie
ihn mit `client.Query` auf:

```go
status, err := client.Query(ctx, handle, Status, dw.Unit{})
```

Der Worker gibt die Historie der Ausführung wieder, bevor er den Handler
aufruft, und der `workflow.ReadOnlyContext` des Handlers liefert über `Now()`
die Zeit dieser Historie. Er enthält außerdem die workflowbezogenen Werte, die
an diesem Punkt der Historie mit `workflow.WithValue` gesetzt waren, sodass
eine Abfrage den Zustand lesen kann, den der Workflow im Speicher hält.

## Updates {#updates}

Ein Update-Handler läuft an einer aufgezeichneten dauerhaften Wartestelle,
übernimmt Uhr und Werte des Workflows und gibt ein typisiertes Ergebnis zurück.
Er kann keine dauerhaften Operationen auslösen. Gibt er einen Fehler zurück,
wird nichts aufgezeichnet, und das nächste Replay verwirft seine Änderungen im
Speicher. In diesem Beispiel hat der Workflow mit `workflow.WithValue` einen
`*string` unter `noteKey{}` abgelegt.

```go
type noteKey struct{}

err := worker.RegisterUpdate(&registry, ProcessOrder, SetNote,
	func(ctx workflow.Context, input Note) (string, error) {
		*ctx.Value(noteKey{}).(*string) = input.Text
		return "saved", nil
	})
```

```go
update, err := client.StartUpdate(ctx, handle, SetNote, Note{Text: "gift wrap"}, client.UpdateOptions{})
if err != nil {
	return err
}
result, err := update.Result(ctx)
```

`StartUpdate` wartet auf die Zulassung und gibt ein `*client.UpdateHandle` mit
der `UpdateID` und der `RequestID` zurück, die die Übermittlung über
Wiederholungen hinweg identifiziert. Setzen Sie `UpdateOptions.RequestID`, um
sie selbst zu wählen. `Result` liest das Ergebnis, ohne das Update erneut zu
übermitteln, auch nachdem die Ausführung mit Continue-as-new fortgesetzt wurde.

Schlägt eine Anfrage fehl, behält `*client.UpdateRequestError` die
`RequestID`, damit Sie dieselbe Übermittlung wiederholen können. Ein
fehlgeschlagenes Update gibt `*client.UpdateFailedError` mit `FailureID` und
`FailureMessage` zurück. Kann der Worker die Eingabe eines neuen Updates nicht
dekodieren, lässt er dieses Update vor dem Aufruf des Handlers mit
`update_argument_decode_failed` fehlschlagen, und die Ausführung läuft weiter.

## Abbruch {#cancellation}

Fordern Sie vom Client aus den kooperativen Abbruch einer ausgewählten
Ausführung an:

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 30 * time.Second,
})
```

Der Beleg enthält `RequestID`, `RequestedAt`, `CleanupDeadline` und das Flag
`Duplicate` für eine wiederholte Anforderung. Ein Worker, der Workflows
ausführt, aktiviert den kooperativen Abbruch ab Native Server 3.42.0, der
`workflow_cancellation_turn_release` anbietet. Ein Worker, der zusätzlich
Aktivitäten ausführt, benötigt außerdem `activity_cancellation_acknowledgement`.
Im Workflow-Code gibt dann eine dauerhafte Wartestelle auf eine Aktivität, einen
Kind-Workflow, eine Bedingung, einen Timer oder ein Signal einen
`*workflow.CancellationError` zurück. Führen Sie Aufräumarbeiten aus und geben
Sie diesen Fehler zurück. Setzen Sie `CancellationPolicy` in
`workflow.ActivityOptions` oder `workflow.ChildWorkflowOptions`, um zu wählen,
ob der Workflow darauf wartet, dass die Aktivität oder der Kind-Workflow
stoppt. Aktivitäten beobachten den Abbruch über `worker.ErrActivityCancelled`.

Um eine Ausführung sofort und ohne Aufräumen zu stoppen, terminieren Sie sie:

```go
receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

Die Ausführung endet mit dem Status `terminated`, und `receipt.CommandID`
identifiziert den Befehl des Servers. Der Grund ist optional und darf bis zu
1000 Zeichen lang sein. Eine bereits beendete Ausführung wird mit einem
`*client.Error` abgelehnt, dessen `Code` `run_not_active` lautet, eine nicht
mehr aktuelle Ausführung mit `historical_run_command_rejected`.

## Fehler {#errors}

- **Aktivitätsfehler.** Geben Sie einen `*dw.ApplicationError` zurück, um zu
  steuern, wie ein Fehler Prozessgrenzen überquert. `Type`, `Message`, das
  Flag `NonRetryable` und `Details` werden an den Server gemeldet, und `Cause`
  bleibt im Prozess für `errors.Is` und `errors.As` verfügbar. `NonRetryable`
  wird an jeder Stelle einer Wrap-Kette berücksichtigt. Andere Fehler werden
  mit dem Typ `GoActivityFailure` gemeldet.
- **Aktivitätsergebnisse.** Verwenden Sie im Workflow-Code `errors.As`, um einen gespeicherten endgültigen Fehler oder Timeout als `*dw.ActivityError` auszulesen. Bei Anwendungsfehlern enthält `Cause` den übertragbaren Typ, die Meldung, das Wiederholungsflag und die decodierten Details. Ein Timeout hat einen `TimeoutKind` und `Cause` ist `nil`. Verwenden Sie `errors.As` mit dem Zieltyp `*dw.ApplicationError` für einen Anwendungsfehler.
- **Workflow-Fehler.** Ein von einem Workflow zurückgegebener Fehler lässt die
  Ausführung fehlschlagen. Ein `*dw.ApplicationError` an beliebiger Stelle der
  Wrap-Kette liefert Typ, Meldung, Wiederholungsentscheidung und Details des
  Fehlschlags. Jeder andere Fehler lässt die Ausführung mit dem Typ
  `GoWorkflowFailure` und dem Fehlertext fehlschlagen. Ein Panic oder eine
  Replay-Abweichung lässt den Workflow-Task fehlschlagen, nicht die Ausführung:
  Die Ausführung bleibt offen, und ein korrigierter Worker kann sie fortsetzen.
  Vor v0.34.0 ließ ein zurückgegebener Fehler, der kein `ApplicationError` war,
  nur den Task fehlschlagen.
- **Replay-Abweichungen.** `*worker.ShapeMismatch` meldet den im Code
  geschriebenen und den aufgezeichneten Befehl, die Historiensequenz, die
  Quellzeile und einen stabilen `Reason`, etwa `recorded_command_mismatch`,
  `recorded_command_detail_mismatch`, `timer_delay_mismatch` oder
  `activity_identity_mismatch`. Nutzlasten, die beim Replay nicht dekodiert
  werden können, erzeugen `payload_type_mismatch` mit der aufgezeichneten
  Historiensequenz.
- **Client-Fehler.** Fehlgeschlagene Anfragen geben `*client.Error` mit
  `Operation`, `Endpoint`, `Code`, `StatusCode` und gegebenenfalls
  `RetryAfterSeconds` zurück. `Result` gibt einen `*client.Error` zurück,
  dessen `Code` `failed`, `cancelled` oder `terminated` lautet, wenn die
  Ausführung nicht erfolgreich abgeschlossen wurde.
- **Registrierungsfehler.** `*worker.RegistrationError` nennt die
  kollidierenden Registrierungsstellen.

## Replay {#replay}

Geben Sie exportierte Historie mit dem aktuellen Code wieder, bevor Sie eine
Workflow-Änderung ausrollen. Exportieren Sie eine Ausführung mit
`dw workflow:history-export` oder `workflowtest` und geben Sie dann ein
Verzeichnis mit Exporten wieder:

```go
var registry worker.Registry
if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
	return err
}
root, err := os.OpenRoot("testdata/histories")
if err != nil {
	return err
}
defer root.Close()
if err := worker.ReplayDirectory(ctx, &registry, root.FS()); err != nil {
	return err
}
```

`worker.ReplayExport` gibt einen einzelnen Native-Historienexport wieder. Der
Offline-Replayer verwendet denselben Befehlsabgleich und dieselbe Registry wie
der laufende Worker, und `ReplayOptions.MaxBundleBytes` begrenzt die Größe des
Exports.

## Metriken und Logging {#metrics}

Setzen Sie `client.Config.Metrics` und `worker.Config.Metrics` auf
einen `metrics.Recorder`. Er erhält die gemeinsamen Zähler und
Sekunden-Histogramme für Client und Worker:

- `durable_workflow_client_requests` und
  `durable_workflow_client_request_duration_seconds` mit den Labels `method`,
  `route`, `plane`, `status_code` und `outcome`
- `durable_workflow_worker_polls`,
  `durable_workflow_worker_poll_duration_seconds`,
  `durable_workflow_worker_tasks` und
  `durable_workflow_worker_task_duration_seconds` mit den Labels
  `task_kind`, `task_queue` und `outcome`
- `durable_workflow_worker_task_schedule_to_start_seconds` mit den Labels
  `task_kind` und `task_queue`

Routen sind begrenzte Vorlagen, etwa
`/workflows/{workflow_id}/runs/{run_id}`. Halten Sie die Zahl der
Task-Queue-Namen begrenzt, um die Label-Kardinalität im Griff zu behalten.
Lassen Sie `Metrics` auf nil, um die Aufzeichnung zu deaktivieren. Das Modul
`otel` stellt `NewRecorder` für einen OpenTelemetry-Meter bereit.

Client und Worker akzeptieren einen `*slog.Logger`. Logeinträge des Workers zu
fehlgeschlagenen Tasks enthalten die Task-Identität und einen typisierten
Fehlercode, nicht den Fehlertext, der Nutzlastwerte enthalten könnte.

## Mit einem Entwicklungsserver testen {#testing}

Das Modul `workflowtest` startet für jeden Test einen isolierten
`dw`-Entwicklungsserver in fest vorgegebener Version, mit einem freien
Loopback-Port, eigenen SQLite-Daten und einem neuen Token:

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` erfasst eine Ausführung als
Historienexport für `worker.ReplayExport`.

## Noch nicht unterstützt {#not-yet-supported}

Die Vorschau bietet noch nicht:

- parallele Gruppen von Kind-Workflows sowie gemischte oder verschachtelte
  Gruppen. `workflow.Parallel` gruppiert Aktivitäten, Timer oder
  Bedingungswartestellen jeweils einer Art, und `workflow.All` gruppiert
  vorbereitete Aktivitäten.
- die Auswahl des ersten Abschlusses, außer für ein Aktivitäts-Future gegen
  ein Timer-Future in `workflow.Select`
- parallele Gruppen oder Auswahl in einem Workflow mit Update-Handlern oder
  einem eingehenden Abbruch
- lokale Aktivitäten
- einen Helfer für Saga-Kompensation. Fangen Sie den Fehler der Aktivität oder
  des Kind-Workflows ab und führen Sie die Kompensationen selbst aus.
- Signal-with-Start und das Signalisieren eines anderen Workflows aus
  Workflow-Code
- Service-Operationen über Namespaces hinweg
- List-, Redrive- und Versionsnutzungs-Operationen im Client
- automatische Auslagerung in externen Payload-Speicher. Rufen Sie `Offload`
  auf einem vorbereiteten Signal oder Update auf, um dessen Eingabe zu
  speichern.
- integrierte Tracing-Spans für Tasks und Versuche.
  `Config.StartWorkflowTrace` übergibt den Trace-Kontext eines
  Workflow-Claims an Ihren eigenen Tracer.
- Workflow-Streams, Zeitpläne, Worker-Sitzungen und Sticky-Ausführung

Jede dieser Funktionen wird in diesem Leitfaden beschrieben, sobald sie auf dem
Main-Branch des SDK verfügbar ist.

## Laravel-Go-Integration {#laravel-go}

Die [Vorschau der Laravel-Go-Integration](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.10.0) verbindet eine Laravel-Go-Anwendung mit Durable Workflow. Sie setzt Go 1.27 oder neuer voraus. Erstelle eine Anwendung, sieh dir die Änderungen des Installers an und wende sie anschließend an.

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.10.0
```

Der Installer registriert das Paket und legt die Funktion `durable.Register` für deine Workflows und Aktivitäten an. Füge dort deine Handler hinzu und [konfiguriere die Datenbank der Laravel-Anwendung](https://laravel.com/go/docs/installation#databases-and-migrations). Starte den lokalen Durable Workflow Server in einem Terminal.

```sh
dw server:start-dev
```

Starte Laravel in einem zweiten Terminal aus dem Anwendungsverzeichnis.

```sh
laravel dev
```

Die Integration liest die [gemeinsamen SDK-Umgebungsvariablen](./sdk-environment.md). Laravel startet den Worker und lädt ihn bei Änderungen am Go-Quellcode neu. Beim Herunterfahren beendet der Worker das Polling und gibt laufenden Aufgaben Zeit zum Abschluss. Die Standard-Task-Queue heißt `default`. Hinweise zu lokalen Anmeldedaten, eigener Bootstrap-Konfiguration und Request-Handlern findest du in der [manuellen Einrichtung](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel#manual-setup) und im [Freigabebeispiel](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.10.0/integrations/laravel/examples/approval).

Verwende für Freigabeanfragen per E-Mail einen signierten Signallink. Beim Öffnen erscheint ein Bestätigungsformular. Auch bei wiederholtem Absenden wird für den ausgewählten Lauf nur ein Signal gespeichert. [Signierte Signallinks](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.10.0/integrations/laravel/README.md#signed-signal-links)

## Weitere Informationen {#further-reading}

- [Website des Go SDK](https://go.durable-workflow.com/)
- [Quellcode und README des Go SDK](https://github.com/durable-workflow/sdk-go)
- [2.0-Fähigkeitsindex](/docs/capabilities/)
- [Worker-Protokoll](./worker-protocol.md)
- [Avro-Value-Protokoll](./avro-value-protocol.md)
- [SDK-Neutralität](/docs/sdk-neutrality/)
