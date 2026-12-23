---
sidebar_position: 6
title: Go SDK
description: Das Go SDK für Durable Workflow verwenden, mit seiner typisierten API für Workflows, Aktivitäten, Signale, Abfragen und Updates und seinem heutigen Funktionsumfang.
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

# Go SDK {#go-sdk}

Das Go SDK `%%artifact.goModuleVersion%%` ist das aktuelle stabile Release
([Release Notes](%%artifact.goReleaseUrl%%)). Sie aktualisieren von v0? [Upgrade auf
v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
listet die Änderungen seit v0.33 auf.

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

Einen Vergleich der SDKs finden Sie unter [Was jedes SDK unterstützt](/docs/capabilities/). Diese Seite beschreibt nur, was das Go SDK
heute unterstützt.

## Pakete {#packages}

| Importpfad | Inhalt |
| --- | --- |
| `go.durable-workflow.com/sdk` | Typisierte Referenzen (`Workflow`, `Activity`, `Signal`, `Query`, `Update`), `Unit`, die übertragbaren Fehler (`ApplicationError`, `ActivityError`, `ChildWorkflowError`) und die typisierten Zeichenketten `RunStatus`, `ClosedReason` und `TimeoutKind`. Der Paketname ist `durableworkflow`; die Beispiele importieren es als `dw`. |
| `go.durable-workflow.com/sdk/workflow` | Replay-sichere Workflow-Operationen, Futures, parallele Gruppen, Auswahl und `workflow.Context`. |
| `go.durable-workflow.com/sdk/worker` | Die Registry, der verwaltete `Worker`, Hilfsfunktionen für Aktivitäten, der Offline-Replayer und der In-Process-Testrunner. |
| `go.durable-workflow.com/sdk/worker/interop` | Experimentelle Adapter, die von einem anderen SDK aufgezeichnete Historien wiedergeben. |
| `go.durable-workflow.com/sdk/client` | Ausführungen starten und auswählen, sie beschreiben und ihren Verlauf lesen, Signale, Abfragen, Updates, Abbruch und Terminierung senden, Workflow-Streams lesen und schreiben, Server-Ermittlung sowie die Verwaltung von Zeitplänen und Namespaces. Der Client importiert keinen Worker-Code. |
| `go.durable-workflow.com/sdk/payload` | `Codec` und das Interface `Protector` für den Nutzlastschutz. |
| `go.durable-workflow.com/sdk/avro` | Der gemeinsame Avro-`Value`-Codec und seine Zuordnung zu Go-Werten. |
| `go.durable-workflow.com/sdk/metrics` | Das Interface `Recorder`, `NoopRecorder` und die gemeinsamen Metriknamen. |
| `go.durable-workflow.com/sdk/tracecontext` | Einen W3C-Trace-Parent an eine Client-Anfrage anhängen. |

Das Kernmodul hängt nur von der Go-Standardbibliothek ab. Diese separaten
Module haben eigene Versionen:

| Modul | Neueste Version | Inhalt |
| --- | --- | --- |
| `go.durable-workflow.com/sdk/workflowtest` | `v1.19.16` | Startet für Tests einen isolierten Entwicklungsserver. |
| `go.durable-workflow.com/sdk/payloadcrypto` | `v0.3.0` | Ein XChaCha20-Poly1305-Schlüsselring für `payload.Codec`. |
| `go.durable-workflow.com/sdk/otel` | `v0.4.0` | Passt einen OpenTelemetry-Meter an `metrics.Recorder` an und erzeugt Spans für Tasks und Versuche. |
| `go.durable-workflow.com/sdk/analyzer` | `v0.2.0` | Der Vet-Analyzer `workflowcheck` für nicht Replay-sicheren Workflow-Code. |
| `go.durable-workflow.com/sdk/integrations/laravel` | `v0.13.0` | Die [Laravel-Go-Integration](#laravel-go). |

Nutzlasten verwenden das gemeinsame Avro-Format `Value`, sodass ein Go-Worker
Eingaben und Ergebnisse mit PHP-, Python-, Rust- und TypeScript-Workern austauscht. Structs
werden als Maps kodiert, deren Schlüssel aus ihren `json`-Struct-Tags stammen,
mit denselben Feldregeln wie `encoding/json`. `avro.Marshal`, `avro.Unmarshal`
und `avro.ValueOf` stellen dieselbe Zuordnung bereit.

Ab v1.16.0 setzt der binäre Avro-Decoder die Grenzen durch, die alle
Durable-Workflow-SDKs teilen. Eine Nutzlast dekodiert zu höchstens 1.048.576
Werten, wobei jeder Wert und jeder Map-Schlüssel einmal zählt; andernfalls wird
sie mit `avro_value_limit_exceeded` abgelehnt. Ein Array- oder Map-Block, der
mehr Elemente angibt, als Bytes im Frame übrig sind, wird mit
`avro_block_count_exceeds_input` abgelehnt, bevor etwas allokiert wird, und die
Verschachtelung bleibt auf 1.024 Ebenen begrenzt.
`avro.DecodeOptions{MaxValues, MaxDepth}` legt die Grenzen für einen einzelnen
Dekodiervorgang fest, `payload.Codec.DecodeOptions` für einen Client, einen
Worker oder ein Offline-Replay. `MaxDepth` kann die Verschachtelungsgrenze nur
senken, und eine niedrigere Grenze lehnt auch Nutzlasten ab, die bereits in
Historien aufgezeichnet sind.

## Installation {#install}

Installieren Sie das veröffentlichte Release in Ihrem Go-Modul:

```sh
%%artifact.goGetCommand%%
```

## Den ersten Workflow ausführen {#run-from-source}

Neu bei Durable Workflow? Beginnen Sie mit dem
[Schnellstart](/docs/quickstart/#choose-one-language). Er startet einen Server
und führt in wenigen Minuten ein vollständiges Go-Programm aus. Danach ergänzt
[Ihr zweiter Workflow](/docs/second-workflow/) Wiederholungen, ein Signal, einen
Worker-Neustart und eine Codeänderung.

Ein Go-Worker braucht eine `WorkerID`. Geben Sie jedem Prozess eine eigene und
behalten Sie sie bei, wenn der Prozess neu startet. Zwei Prozesse mit derselben
ID gleichzeitig laufen zu lassen, funktioniert nicht.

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
| `workflow.CallActivityWithOptions(ctx, ref, input, options)` | Legt die Aktivitätswarteschlange, Fristen, Wiederholungsrichtlinie und Abbruchrichtlinie für diesen Aufruf fest. |
| `workflow.CallChildWorkflow(ctx, ref, input)` | Startet einen Kind-Workflow in der Queue des Eltern-Workflows und wartet auf sein typisiertes Ergebnis. |
| `workflow.CallChildWorkflowWithOptions(ctx, ref, input, options)` | Startet einen Kind-Workflow mit Workflow-ID, Task-Queue, Wiederholungsrichtlinie, Timeouts sowie Abbruch- und Parent-Close-Richtlinie. Siehe [Optionen für Kind-Workflows](#child-options) und [Abbruch](#cancellation). |
| `workflow.CallServiceOperation(ctx, ref, input, options)` | Ruft eine Service-Operation auf, meist in einem anderen Namespace, und wartet auf ihr typisiertes Ergebnis. Siehe [Service-Operationen](#service-operations). |
| `workflow.Sleep(ctx, duration)` | Wartet auf einen dauerhaften Timer. Die Dauer ist eine positive ganze Zahl von Sekunden. |
| `workflow.AwaitSignal(ctx, ref)` | Wartet auf die nächste Eingabe eines Signals. |
| `workflow.AwaitCondition(ctx, options, predicate)` | Wartet, bis ein Prädikat über den Workflow-Zustand wahr ist, optional mit Timeout. |
| `workflow.SideEffect(ctx, callback)` | Zeichnet einen nichtdeterministischen Wert einmal auf und verwendet ihn beim Replay wieder. |
| `workflow.RandomInt64(ctx)`, `workflow.RandomUUID(ctx)` | Zeichnet einen zufälligen `int64` oder eine UUID der Version 4 in Kleinbuchstaben als Seiteneffekt auf. |
| `workflow.Patched(ctx, changeID)` | Verwendet beim Replay die aufgezeichnete Patch-Entscheidung. Die gestufte Aktivierung erfordert einen Native Server, der Protokoll 1.24 aushandelt. |
| `workflow.DeprecatePatch(ctx, changeID)` | Behält den Versionsmarker an einer Patch-Stelle, nachdem der alte Zweig entfernt wurde. |
| `workflow.GetVersion(ctx, changeID, minSupported, maxSupported)` | Gibt die Version einer Änderungsstelle zurück: `maxSupported`, wenn eine Ausführung sie zum ersten Mal erreicht, beim Replay die aufgezeichnete Version und `workflow.DefaultVersion` für eine Ausführung, die sie passiert hat, bevor es den Marker gab. Siehe [Versionsbereiche](../features/versioning.md#get-version). |
| `workflow.ContinueAsNew(ctx, input)` | Schließt die Ausführung und startet eine neue Ausführung desselben Workflows in derselben Queue. |
| `workflow.ContinueAsNewWithOptions(ctx, options, input)` | Setzt als anderer Workflow-Typ, in einer anderen Task-Queue oder auf dem promoteten Build der Queue fort. Siehe [Als neuer Lauf fortsetzen](../features/continue-as-new.md). |
| `workflow.GetHistoryBudget(ctx)` | Zeichnet das Historienbudget des Servers für die Ausführung als Seiteneffekt auf, sodass eine Schleife als neue Ausführung fortsetzen kann, wenn der Server es empfiehlt. Siehe [Historienbudget](../features/continue-as-new.md#history-budget). |
| `workflow.UpsertMemo(ctx, entries)`, `workflow.UpsertSearchAttributes(ctx, updates...)` | Führen Einträge in das Memo oder die Suchattribute der Ausführung zusammen. Siehe [Memo und Suchattribute](#memo-and-search-attributes). |
| `workflow.ReceiveMessages(ctx, ref, maxItems)`, `workflow.ReceiveMessage(ctx, ref)` | Warten auf die nächsten Nachrichten in einem eingehenden Nachrichtenstrom. Siehe [Nachrichtenströme](#message-streams). |
| `workflow.Parallel`, `workflow.All`, `workflow.Select` | Führen eine Gruppe dauerhafter Wartestellen gemeinsam aus. Siehe [Parallele Gruppen und Futures](#parallel-groups) und [Auswahl des ersten Abschlusses](#selection). |
| `workflow.AppendStream`, `workflow.CloseStream`, `workflow.FailStream` | Geben Ausgaben in die benannten Ausgabestreams der Ausführung aus. Siehe [Workflow-Streams](#workflow-streams). |
| `ctx.Now()` | Gibt die beim Replay reproduzierte Workflow-Zeit zurück. |
| `ctx.Logger()` | Gibt den `*slog.Logger` des Workers mit der Identität von Ausführung und Task zurück. Er verwirft Einträge, während die Historie wiedergegeben wird. |
| `ctx.WorkflowID()` | Gibt die ID der Workflow-Instanz zurück. Jede Ausführung der Instanz, einschließlich jeder Nachfolgerin per Continue-as-new, hat dieselbe Workflow-ID. |
| `ctx.RunID()` | Gibt die ID der laufenden Ausführung zurück. Eine Nachfolgerin per Continue-as-new erhält eine neue Lauf-ID. |
| `workflow.WithValue(ctx, key, value)` | Hängt einen workflowbezogenen Wert an, den Signal-, Update- und Abfrage-Handler lesen können. |
| `ctx.ReadOnly()` | Gibt einen `workflow.ReadOnlyContext` mit derselben Uhr, denselben Werten, derselben Workflow-ID und derselben Lauf-ID zurück. |

`ctx.WorkflowID()` und `ctx.RunID()` stammen aus dem Task des Servers für die
Ausführung, sodass jedes Replay der Ausführung dieselben Werte sieht. Abfrage-
und Update-Handler lesen sie über dieselben Methoden an
`workflow.ReadOnlyContext`. Außerhalb einer Workflow-Ausführung sind beide
leer, etwa in einem Kontext, den ein Unit-Test erstellt.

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
	return workflow.CallActivityWithOptions(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID},
		workflow.ActivityOptions{
			StartToCloseTimeout: 30 * time.Second,
			RetryPolicy: &workflow.ActivityRetryPolicy{
				MaxAttempts: 5,
				Backoff:     []time.Duration{2 * time.Second},
			},
		})
}
```

Geben Sie jeder Aktivität wie oben ein Zeitlimit und eine
Wiederholungsrichtlinie. Ohne Richtlinie gibt es nur einen Versuch, und ein
einziger Fehler oder ein verlorener Worker beendet den Workflow. Siehe
[Aktivitätsoptionen](../defining-workflows/activities.md#options).

Geben Sie den Fehler jeder dauerhaften Operation sofort zurück. Das SDK nutzt
ihn, um den Workflow an dieser Operation anzuhalten und beim nächsten Task
fortzusetzen.

Workflow-Code muss deterministisch sein. Lesen Sie die Zeit mit `ctx.Now()`,
erzeugen Sie Zufallswerte mit `workflow.RandomInt64`, `workflow.RandomUUID` oder
`workflow.SideEffect` und führen Sie I/O in Aktivitäten aus. Das Replay liefert
den aufgezeichneten Wert, aber ein Workflow-Task, der vor seinem Commit
wiederholt wird, kann einen neuen erzeugen. Starten Sie keine Goroutinen,
verwenden Sie über dauerhafte Operationen hinweg weder Channels noch `select`,
und lesen Sie nicht die Systemuhr. Der Worker verwaltet die Goroutinen jedes
Workflow-Tasks und gibt den Task ohne zwischengespeicherten Zustand aus der
Historie wieder. Der [Analyzer `workflowcheck`](#workflowcheck) findet häufige
Verstöße.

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

### Optionen für Kind-Workflows {#child-options}

`workflow.ChildWorkflowOptions` legt Workflow-ID, Task-Queue, Wiederholungen
und Timeouts des Kind-Workflows sowie seine Abbruch- und
Parent-Close-Richtlinie fest:

```go
receipt, err := workflow.CallChildWorkflowWithOptions(ctx, ChargeOrder, order,
	workflow.ChildWorkflowOptions{
		WorkflowID:       "charge-" + order.ID,
		TaskQueue:        "payments",
		RetryPolicy:      &workflow.ChildWorkflowRetryPolicy{MaxAttempts: 3, Backoff: []time.Duration{10 * time.Second}},
		ExecutionTimeout: time.Hour,
		RunTimeout:       10 * time.Minute,
		TimeoutCleanup:   time.Minute,
	})
```

- `WorkflowID` ersetzt die vom Server vergebene ID. Sie benötigt einen Server,
  der `child_workflow_explicit_id` ankündigt; andernfalls schlägt der
  Workflow-Task mit `child_workflow_explicit_id_unavailable` fehl, bevor etwas
  gesendet wird. Eine ID, die ein anderer Workflow im Namespace hält, offen
  oder beendet, lässt den Server den Abschluss mit
  `child_workflow_id_unavailable` ablehnen, und der wiederholte Task trifft auf
  denselben Konflikt. Verwenden Sie daher IDs, die für den Aufruf eindeutig
  sind.
- `TaskQueue` führt das Kind in einer anderen Queue aus. Leer verwendet die
  Queue des Eltern-Workflows.
- `RetryPolicy` startet nach einer fehlgeschlagenen Ausführung eine neue
  Ausführung des Kindes, bis zu `MaxAttempts` Ausführungen, und wartet dazwischen
  die `Backoff`-Dauern ab. Der Eltern-Workflow sieht nur das Ergebnis der
  letzten Ausführung.
- `ExecutionTimeout` begrenzt das Kind über Wiederholungen und
  Continue-as-new-Ausführungen hinweg, und `RunTimeout` begrenzt jede
  Ausführung. Ein Kind, das in ein Timeout läuft, lässt den Aufruf des
  Eltern-Workflows mit einem `*dw.ChildWorkflowError` fehlschlagen.
- `TimeoutCleanup` reserviert Aufräumzeit vor dem harten Timeout des Kindes,
  wie es `client.StartOptions.TimeoutCleanup` für einen Start tut. Es benötigt
  ein Timeout und einen Server, der `timeout_cleanup` ankündigt; andernfalls
  schlägt der Workflow-Task mit `timeout_cleanup_unavailable` fehl.

Die Optionen gelten auch für `workflow.PrepareChildWorkflowWithOptions` und
damit für Kinder in `workflow.Parallel`, `workflow.All` und `workflow.Select`.
Siehe [Kind-Workflows](../features/child-workflows.md#child-options).

### Memo und Suchattribute {#memo-and-search-attributes}

Workflow-Code ändert das Memo seiner Ausführung mit `workflow.UpsertMemo` und
ihre Suchattribute mit `workflow.UpsertSearchAttributes`:

```go
if err := workflow.UpsertMemo(ctx, map[string]any{"stage": "shipped", "draft": nil}); err != nil {
	return "", err
}
if err := workflow.UpsertSearchAttributes(ctx,
	workflow.SearchAttributeKeyword("Stage", "shipped"),
	workflow.SearchAttributeDatetime("ShippedAt", ctx.Now()),
	workflow.RemoveSearchAttribute("Attempts"),
); err != nil {
	return "", err
}
```

Jeder Upsert wird mit dem zusammengeführt, was die Ausführung bereits hat. Ein
`nil`-Memo-Wert und `workflow.RemoveSearchAttribute` entfernen einen Schlüssel.
Jedes Suchattribut nennt seinen Typ über seinen Konstruktor:
`SearchAttributeString`, `SearchAttributeKeyword`,
`SearchAttributeKeywordList`, `SearchAttributeInt`, `SearchAttributeFloat`,
`SearchAttributeBool` oder `SearchAttributeDatetime`. Ein Upsert wartet nicht:
Er wird Teil des Abschlusses des Workflow-Tasks und als `MemoUpserted` oder
`SearchAttributesUpserted` aufgezeichnet. Das Replay vergleicht jeden Upsert
mit dem aufgezeichneten und schlägt mit `memo_update_mismatch`,
`search_attribute_value_mismatch` oder `search_attribute_type_mismatch` fehl,
wenn sie sich unterscheiden. Der Worker registriert `memo_upserts` und
`typed_search_attributes`, wo der Server sie ankündigt (Native 3.71.0); ohne
sie lässt ein Upsert den Workflow-Task fehlschlagen. Releases vor v1.20.0
können eine Historie mit diesen Ereignissen nicht abspielen. Siehe
[Memo](../features/memo.md) und
[Suchattribute](../features/search-attributes.md).

## Parallele Gruppen und Futures {#parallel-groups}

`workflow.Parallel` führt Zweige in der geschriebenen Reihenfolge bis zu ihren
dauerhaften Wartestellen aus, wartet, bis jede Wartestelle abgeschlossen ist,
setzt dann die Zweige fort und gibt ihre Ergebnisse in derselben Reihenfolge
zurück. Verwenden Sie den Zweigkontext, der an jeden Callback übergeben wird.

```go
results, err := workflow.Parallel(ctx,
	func(ctx workflow.Context) (string, error) {
		return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: "1042"})
	},
	func(ctx workflow.Context) (string, error) {
		return workflow.CallActivity(ctx, ChargeCard, ChargeInput{OrderID: "1043"})
	},
)
```

Jeder Zweig darf eine Aktivität aufrufen, einen Kind-Workflow aufrufen, einmal
schlafen, auf eine Bedingung warten, `workflow.Parallel` einmal aufrufen, um
eine Gruppe zu verschachteln, oder sofort zurückkehren. Eine Gruppe darf
Aktivitäten, Kind-Workflows und Timer mischen, aber Bedingungswartestellen
können nicht mit ihnen in einer Gruppe stehen. Die Wartestellen einer
verschachtelten Gruppe schließen sich der umgebenden Gruppe an, und ihre
Ergebnisse gehen an den Zweig zurück, der sie aufgerufen hat. Wiederholungen
von Aktivitäten bleiben innerhalb der Gruppe. Der erste aufgezeichnete
endgültige Aktivitäts- oder Kind-Fehler, ein `*dw.ActivityError` oder ein
`*dw.ChildWorkflowError`, wird sofort zurückgegeben, ohne die anderen Zweige
fortzusetzen, sofern die Gruppe keine andere
[Fehlschlagrichtlinie](#parallel-failure-policies) nennt.

Ein `*workflow.Future[T]` ist eine dauerhafte Operation, die in der aktuellen
Workflow-Ausführung vorbereitet wird:

- `workflow.PrepareActivity(ref, input)` und
  `workflow.PrepareActivityWithOptions(ref, input, options)` halten einen
  Aktivitätsaufruf als Momentaufnahme fest.
- `workflow.PrepareChildWorkflow(ref, input)` und
  `workflow.PrepareChildWorkflowWithOptions(ref, input, options)` halten einen
  Kind-Workflow-Aufruf als Momentaufnahme fest. Das erste `Get`, `All` oder
  `Select` startet das Kind.
- `workflow.PrepareTimer(duration)` bereitet einen dauerhaften Timer nach
  denselben Regeln wie `Sleep` vor.
- `workflow.PrepareSignal(ref)` bereitet für `Select` das Warten auf die
  nächste Eingabe eines Signals vor. Sein `Get` wartet wie `AwaitSignal`.
- `future.Get(ctx)` startet die Operation und wartet auf sie. Spätere Aufrufe
  geben dasselbe Ergebnis oder denselben Fehler zurück.
- `workflow.All(ctx, futures...)` startet die ausstehenden Futures als eine
  Gruppe und gibt ihre Ergebnisse in Eingabereihenfolge zurück. Die Futures
  dürfen Aktivitäten, Kind-Workflows und Timer mischen, mit denselben Regeln
  wie bei `workflow.Parallel`. Ein endgültiger Fehler beendet die Gruppe und
  bleibt an jedem Future erhalten.

```go
first, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: "1042"})
if err != nil {
	return "", err
}
second, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: "1043"})
if err != nil {
	return "", err
}
charges, err := workflow.All(ctx, first, second)
```

Ab Version 1.11.0 können Gruppen Kind-Workflows enthalten, Aktivitäten,
Kind-Workflows und Timer mischen und verschachtelt werden. Ein gruppiertes Kind
nimmt keine explizite Abbruchrichtlinie entgegen. Ab Version 1.6.0 kann ein
Workflow mit [Update-Handlern](#updates) Gruppen von Aktivitäten, Kind-Workflows
oder Timern verwenden; ein Update läuft an der Gruppe, bevor die Zweige
fortgesetzt werden. Eine Gruppe von Bedingungswartestellen kann weiterhin nicht
in einem Workflow mit Update-Handlern verwendet werden. Empfängt eine Gruppe von
Aktivitäten oder Timern einen [kooperativen Abbruch](#cancellation), gibt sie
den `*workflow.CancellationError` zurück. Eine Gruppe von
Bedingungswartestellen oder eine Gruppe mit einem Kind-Workflow kann keinen
Abbruch empfangen.

### Fehlschlagrichtlinien {#parallel-failure-policies}

`workflow.ParallelWithOptions` und `workflow.AllWithOptions` nehmen eine
`workflow.ParallelOptions` mit einer `FailurePolicy`, und
`workflow.ParallelSettled` und `workflow.AllSettled` warten auf jedes Mitglied:

```go
_, err := workflow.ParallelWithOptions(ctx,
	workflow.ParallelOptions{FailurePolicy: workflow.ParallelCancelRemaining},
	reserveStock, chargeCard, holdTimer)

outcomes, err := workflow.ParallelSettled(ctx, quoteUPS, quoteDHL, quoteFedEx)
for _, outcome := range outcomes {
	if outcome.Err == nil {
		best = min(best, outcome.Value)
	}
}
```

| Richtlinie | Wenn ein Mitglied fehlschlägt |
| --- | --- |
| Keine oder `workflow.ParallelPropagate` | Die Gruppe gibt sofort den ersten aufgezeichneten Fehlschlag zurück. Die anderen Mitglieder laufen weiter. |
| `workflow.ParallelCancelRemaining` | Der Server bricht die offenen Aktivitäten und Timer der Gruppe ab, dann gibt die Gruppe den ersten Fehlschlag zurück. Gruppierte Kinder nehmen keine Abbruchrichtlinie entgegen und laufen daher weiter. |
| `workflow.ParallelSettle` | Die Gruppe wartet, bis jedes Mitglied ein Ergebnis hat, und gibt das Ergebnis oder den Fehler jedes Mitglieds als `workflow.ParallelOutcome` zurück. |

Eine explizite Richtlinie wird mit der Gruppe aufgezeichnet, und das Replay
prüft sie; daher wird `ParallelPropagate` aufgezeichnet, eine Gruppe ohne
Richtlinie dagegen nicht. Der Worker registriert jede Richtlinie, die der
Server in `parallel_group_policies` ankündigt; eine Richtlinie, die der Worker
nicht registriert hat, lässt den Workflow-Task mit
`parallel_group_policy_unavailable` fehlschlagen, bevor etwas gesendet wird.
Ein verschachtelter `workflow.Parallel`-Aufruf übernimmt die Richtlinie der
äußersten Gruppe und kann keine eigene nennen, und Gruppen von
Bedingungswartestellen nehmen keine. Siehe
[Eine Fehlschlagrichtlinie wählen](../features/concurrency.md#failure-policy).

## Auswahl des ersten Abschlusses {#selection}

`workflow.Select(ctx, futures...)` startet seine Futures gemeinsam und gibt
eine `workflow.Selection` zurück, sobald der Server das erste abgeschlossene
Future aufzeichnet. Eine Aktivitätswiederholung hält die Auswahl offen, und das
Replay verwendet den aufgezeichneten Gewinner.

```go
charge, err := workflow.PrepareActivity(ChargeCard, ChargeInput{OrderID: input.OrderID})
if err != nil {
	return "", err
}
deadline := workflow.PrepareTimer(30 * time.Second)
selection, err := workflow.Select(ctx, charge, deadline)
if err != nil {
	return "", err
}
if selection.Index() == 1 { // the timer won
	if err := selection.CancelLosers(); err != nil {
		return "", err
	}
	return "timed out", nil
}
return charge.Get(ctx)
```

`Index()` ist die Position des Gewinners im Aufruf. Lesen Sie Ergebnis oder
Fehler des Gewinners mit dessen eigenem `Get`. `Get` auf einem verlierenden
Future gibt `workflow.ErrSelectionLost` zurück, das als `Experimental:`
markiert ist, weil ein späteres Release es auf das Ergebnis des Verlierers
warten lassen könnte. `CancelLosers()` bricht die Verlierer ab, die noch offen
sind; ein bereits abgeschlossener Verlierer behält sein Ergebnis. `Select`
nimmt `workflow.Awaitable`-Werte entgegen, die nur `*workflow.Future`
implementiert, sodass ein Aufruf verschiedene Ergebnistypen mischen kann.

`Select` nimmt zwei Futures in beliebiger Reihenfolge aus diesen Paaren
entgegen:

- eine Aktivität und ein Timer, was Native Server 3.49.0 oder neuer erfordert
  (`activity_timer_selection`);
- ein Kind-Workflow und ein Signal, ab Version 1.11.0;
- zwei Signale mit unterschiedlichen Namen, ab Version 1.11.0;
- ein Kind-Workflow oder eine Kind-Gruppe und eine Bedingung, ab Version 1.12.0;
- eine Kind-Gruppe und ein Signal, ab Version 1.12.0;
- ein Kind-Workflow oder eine Kind-Gruppe und ein Timer sowie ein Timer und
  eine Bedingung, ab Version 1.17.0. Diese erfordern Native Server 3.67.0 oder
  neuer, der sie in `selection_member_pairs` aufführt. Mit einem älteren Server
  gibt `Select` über eines dieser Paare einen Fehler zurück, bevor etwas
  startet.

`workflow.PrepareCondition(options, predicate)` gibt ein Bedingungs-Future
zurück. Sein `Get` verhält sich wie `AwaitCondition`: wahr, wenn das Prädikat
gilt, falsch, wenn zuerst das Zeitlimit abläuft. In einer Auswahl öffnet ein
Signal, das das Prädikat falsch lässt, dieselbe Wartestelle mit dem Rest ihres
Zeitlimits erneut, und ein Prädikat, das bereits wahr ist, gewinnt sofort.
`workflow.PrepareChildGroup(futures...)` fasst Futures von Kind-Workflows zu
einem Mitglied zusammen. Es gewinnt, wenn sein letztes Kind abgeschlossen ist,
oder beim ersten Fehlschlag eines Kindes, und sein `Get` gibt die Ergebnisse in
der Reihenfolge zurück.

```go
approval, err := workflow.PrepareCondition(workflow.ConditionOptions{Timeout: time.Hour}, func() bool { return state.approved })
if err != nil {
	return "", err
}
first, err := workflow.PrepareChildWorkflow(Review, ReviewInput{Reviewer: "a"})
if err != nil {
	return "", err
}
second, err := workflow.PrepareChildWorkflow(Review, ReviewInput{Reviewer: "b"})
if err != nil {
	return "", err
}
reviews, err := workflow.PrepareChildGroup(first, second)
if err != nil {
	return "", err
}
selection, err := workflow.Select(ctx, approval, reviews)
```

Andere Kombinationen geben einen Fehler zurück, bevor etwas startet. Ein
unterlegenes Kind oder die Kinder einer unterlegenen Gruppe laufen unter ihrer
Parent-Close-Richtlinie weiter. Eine unterlegene Signal-Wartestelle bleibt
offen: Das nächste `AwaitSignal` dieses Namens erhält die nächste Eingabe des
Signals. Eine unterlegene Bedingung wird nicht erneut ausgewertet. Ein Timer,
der einem Kind, einer Gruppe oder einer Bedingung unterliegt, läuft weiter, bis
`CancelLosers` ihn abbricht. `CancelLosers` bricht nur unterlegene Aktivitäten
und Timer ab und gibt einen Fehler zurück, wenn der Verlierer ein Kind, eine
Gruppe, ein Signal oder eine Bedingung ist. Ab
Version 1.6.0 darf der Workflow Update-Handler haben, außer bei einer Auswahl
mit einem Bedingungs-Mitglied. Eine Auswahl aus Aktivität und Timer, die noch
wartet, wenn die Ausführung einen [kooperativen Abbruch](#cancellation)
empfängt, gibt den `*workflow.CancellationError` zurück. Eine Auswahl mit einem
Kind-, Gruppen-, Signal- oder Bedingungs-Mitglied kann keinen Abbruch
empfangen.

## Aktivitäten {#activities}

Seit Native Server 3.35.0 gilt für neu geplante Remote-Aktivitäten ohne Start-to-close-, Schedule-to-close- oder Heartbeat-Zeitlimit eine Stunde pro Versuch. Siehe [Namespace-Einstellung und Zeitlimitregeln](../defining-workflows/activities.md#options). Ohne Wiederholungsrichtlinie bekommt eine Aktivität [einen Versuch](../defining-workflows/activities.md#options).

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
- **Ab dem letzten Heartbeat fortsetzen.** `worker.LastActivityHeartbeat(ctx)`
  gibt einen `*worker.ActivityHeartbeatCheckpoint` mit `Details` und
  `RecordedAt` des letzten Heartbeats mit Details zurück, den ein früherer
  Versuch aufgezeichnet hat, oder nil beim ersten Versuch. Der Worker deklariert
  `activity_heartbeat_resume`, wo der Server es ankündigt. Anderswo, etwa in
  einer lokalen Aktivität, gibt der Aufruf
  `worker.ErrActivityHeartbeatResumeUnavailable` zurück. Siehe
  [Ab dem letzten Heartbeat fortsetzen](../features/heartbeats.md#acknowledged-checkpoint).
- **Abbruch und Fristen.** Der Aktivitätskontext endet, wenn der Versuch
  endet. `context.Cause(ctx)` nennt den Grund: `worker.ErrActivityCancelled`,
  wenn der Server den Versuch abbricht, `worker.ErrActivityWorkerLost`, wenn
  der Server den Anspruch des Workers zurückweist, `worker.ErrWorkerShutdown`,
  wenn der Worker stoppt, oder einen `*worker.ActivityTimeoutError` mit der
  Timeout-Art in `Kind`.
- **Versuchsidentität.** `worker.ActivityInfoFromContext(ctx)` gibt `TaskID`,
  `ExecutionID` (über Wiederholungen hinweg gleich), `AttemptID`,
  `AttemptNumber`, `WorkflowID`, `RunID` und `WorkerID` des aktuellen Versuchs
  zurück, für entfernte und lokale Aktivitäten. `WorkflowID` und `RunID` nennen
  den Workflow und die Ausführung, die die Aktivität eingeplant haben;
  `WorkflowID` ist leer, wenn der Server sie weglässt. So ist etwa
  `info.WorkflowID + "/" + info.ExecutionID` ein Schlüssel für ein externes
  System, der bei jeder Wiederholung gleich bleibt.
  `worker.ActivityLogger(ctx)` gibt einen Logger mit dieser Identität zurück.
- **Fortschritt.** `worker.ActivityProgress` hat die optionalen Felder
  `Message`, `Current`, `Total`, `Unit` und ein JSON-Objekt oder -Array
  `Details`. Ein Nullwert zeichnet einen Heartbeat ohne Fortschritt auf.

Legen Sie Routing, Fristen und Wiederholungen für einen einzelnen Aufruf mit
`workflow.CallActivityWithOptions` oder `workflow.PrepareActivityWithOptions`
fest:

```go
receipt, err := workflow.CallActivityWithOptions(ctx, ChargeCard, ChargeInput{OrderID: input.OrderID},
	workflow.ActivityOptions{
		TaskQueue:              "payments",
		StartToCloseTimeout:    30 * time.Second,
		ScheduleToCloseTimeout: 10 * time.Minute,
		RetryPolicy: &workflow.ActivityRetryPolicy{
			MaxAttempts:            5,
			Backoff:                []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second},
			NonRetryableErrorTypes: []string{"CardDeclined"},
		},
	})
```

`ActivityOptions` hat außerdem `ScheduleToStartTimeout`, `HeartbeatTimeout`
und `CancellationPolicy`. Eine leere `TaskQueue` verwendet die Queue des
Workflows, ein Timeout von null überlässt diese Frist dem Server, und Timeouts
und Backoff-Einträge ungleich null müssen ganze Sekunden sein. `MaxAttempts`
zählt jeden Versuch, und null bedeutet einen Versuch.
[Aktivitätsoptionen in den SDKs](../defining-workflows/activities.md#options) ordnet jedes Feld den
anderen SDKs zu.

## Lokale Aktivitäten {#local-activities}

Eine lokale Aktivität läuft innerhalb der Workflow-Aufgabe auf dem Worker, der
sie hält, statt über eine Aktivitäts-Queue. Verwenden Sie sie für kurze Arbeit,
die keine eigene Queue und keinen eigenen Worker braucht, etwa einen
Cache-Lesezugriff oder eine schnelle Validierung. Der Worker muss sie
aktivieren, und die Aktivität muss auf demselben Worker registriert sein:

```go
running := worker.New(&registry, worker.Config{TaskQueue: "orders", LocalActivities: true})

// In the workflow:
reserved, err := workflow.CallLocalActivityWithOptions(ctx, reserve, order, workflow.LocalActivityOptions{
	StartToCloseTimeout: 10 * time.Second,
	RetryPolicy:         &workflow.ActivityRetryPolicy{MaxAttempts: 3},
})
```

Der Worker führt jeden Versuch inline aus und erneuert währenddessen das Lease
der Workflow-Aufgabe. Er sendet das Ergebnis und jeden Versuch mit dem Abschluss
der Aufgabe. Der Server speichert dieselben Aktivitätsereignisse wie für eine
entfernte Aktivität, als lokal markiert, und eine spätere Aufgabe spielt das
Ergebnis wieder ab, ohne die Aktivität erneut auszuführen. Das Ergebnis steht
in derselben Aufgabe fest, daher rückt eine lokale Aktivität `ctx.Now()` nicht
vor.

- Ohne Timeout erhält ein Versuch einen Start-to-Close-Timeout von einer Stunde.
  `ScheduleToCloseTimeout` begrenzt alle Versuche samt Backoff. Eine Richtlinie
  erlaubt höchstens 100 Versuche.
- Ein Fehlschlag erreicht den Workflow wie bei einer entfernten Aktivität als
  `*dw.ActivityError`.
- Endet der Claim, während eine Aktivität läuft, meldet der Worker nichts, und
  der Server gibt die Aufgabe einem Worker, der sie erneut ausführt. Machen Sie
  lokale Aktivitäten wiederholbar.
- Die Registrierung schlägt mit `local_activities_unavailable` fehl, wenn ein
  Server keine lokalen Aktivitäten ankündigt.
- Ein Worker mit einem Payload-`Protector` lehnt lokale Aktivitäten ab, und ein
  `workflow.Select` kann keine enthalten.

Ab Version 1.13.0 kann eine lokale Aktivität auch in einem
[Abbruchbereich](#cancellation-scopes) oder in einem `workflow.Parallel`-Zweig
laufen. Sie nutzen dann den vorbereiteten Pfad von Native. Das erfordert einen
Worker mit kooperativem Abbruch und einen Server, der
`prepared_local_activities` ankündigt, für `Parallel` zusätzlich
`prepared_local_activity_groups`.

- **Versuche.** Der Server lässt jeden Versuch zu, bevor sein Callback läuft,
  und zeichnet Heartbeats und Ergebnis auf, sobald sie auftreten. Eine
  Wiederholung beendet die Workflow-Aufgabe, und die nächste Aufgabe führt den
  nächsten Versuch nach seiner Wartezeit aus. Ein Versuch, den ein gestoppter
  oder verlorener Worker laufen ließ, wird nach Ablauf seines Leases als
  unterbrochen aufgezeichnet und wiederholt, solange Versuche übrig sind.
- **Abbruch.** `LocalActivityOptions.CancellationPolicy` legt fest, was der
  Abbruch eines Bereichs mit einer laufenden lokalen Aktivität bewirkt.
  `workflow.ActivityCancellationTryCancel`, der Standard, bricht den Kontext des
  Callbacks ab, ohne zu warten. `workflow.ActivityCancellationWaitForStop`
  stellt den Abbruch zu, nachdem der Callback zurückgekehrt ist.
- **Reihenfolge.** Ein Bereich oder eine `Parallel`-Gruppe kann in derselben
  Workflow-Aufgabe nicht auf eine lokale Wurzelaktivität folgen. Setzen Sie eine
  dauerhafte Wartestelle dazwischen oder legen Sie die frühere Aktivität in
  einen Bereich.

## Worker-Sitzungen {#worker-sessions}

Ab Version 1.14.0 führt eine Worker-Sitzung eine Reihe von Aktivitäten auf einem
Worker aus. Verwenden Sie eine Sitzung für Arbeit, die etwas gemeinsam nutzt,
das ein einzelner Prozess hält, etwa Dateien auf seiner Festplatte oder ein
Modell in seinem Arbeitsspeicher. Worker aktivieren sie ausdrücklich und listen
auf, was sie anbieten:

```go
running := worker.New(&registry, worker.Config{
	TaskQueue:           "documents",
	WorkerSessions:      true,
	SessionCapabilities: []string{"fs:documents"},
})
```

Der Workflow benennt die Sitzung bei jeder Aktivität, die dort laufen muss:

```go
session := &workflow.WorkerSessionOptions{
	ID:           "documents:" + job.ID, // one session per run
	Requirements: []string{"fs:documents"},
}
options := workflow.ActivityOptions{
	StartToCloseTimeout:    time.Minute,
	ScheduleToStartTimeout: 5 * time.Minute,
	WorkerSession:          session,
}
path, err := workflow.CallActivityWithOptions(ctx, download, job, options)
if err != nil {
	return "", err
}
// Runs on the worker that downloaded the file.
return workflow.CallActivityWithOptions(ctx, convert, path, options)
```

Worker-Sitzungen benötigen Native 3.62.0 oder neuer. Die Registrierung schlägt
fehl, wenn `WorkerSessions` gesetzt ist und der Server sie nicht meldet. Setzen
Sie es auch beim Workflow-Worker.

- **Eine Sitzung halten.** Die erste Aktivität, die der Server zulässt, erzeugt
  die Sitzung für den Worker, der sie abholt. Dieser Worker hält die Sitzung und
  erneuert ihr Lease auch zwischen Aktivitäten, bis die Sitzung geschlossen wird
  oder ihre TTL abläuft. Das Lease beträgt standardmäßig zwei Minuten, die TTL
  30 Minuten. Der Server gibt spätere Aktivitäten der Sitzung nur an ihren
  Inhaber. `MaxConcurrentWorkerSessions` begrenzt die Sitzungen, die ein Worker
  hält, standardmäßig auf 10.
- **Eine Sitzung schließen.** Eine Aktivität schließt ihre Sitzung mit
  `worker.CloseWorkerSession(ctx)`. Der Worker schließt sie, wenn die Aktivität
  zurückkehrt, bevor er das Ergebnis meldet. Ein Worker, der anhält, schließt
  die Sitzungen, die er hält, bevor er sich abmeldet.
- **Den Inhaber verlieren.** Das Lease der Sitzung läuft ab, oder Native
  markiert sie als verwaist, sobald die Registrierung des Workers veraltet ist.
  Der nächste Worker, der die nächste Aktivität der Sitzung abholt, übernimmt
  sie und muss neu aufbauen, was der verlorene Worker hielt, es sei denn,
  `NoReacquire` ist gesetzt. Eine laufende Aktivität, deren Sitzung verloren
  geht, endet mit einer Ursache, die sowohl auf `worker.ErrActivityWorkerLost`
  als auch auf `worker.ErrWorkerSessionLost` passt.
- **Aktivitäten, die nie starten.** Eine Aktivität in einer geschlossenen
  Sitzung, eine nach Ablauf ihrer TTL oder eine, deren Inhaber mit gesetztem
  `NoReacquire` verloren ging, startet nie. Sie endet mit ihrem
  Schedule-to-start- oder Schedule-to-close-Zeitlimit; geben Sie
  Sitzungsaktivitäten daher eines davon.
- **Replay.** Native zeichnet die Sitzung jeder Aktivität auf, und das Replay
  lehnt eine geänderte oder entfernte Sitzung mit `activity_identity_mismatch`
  ab.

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

`Config` akzeptiert außerdem:

| Feld | Zweck |
| --- | --- |
| `Namespace` | Der Namespace, `default`, wenn leer. |
| `BuildID` | Registriert den Worker mit einer Build-ID von bis zu 255 Bytes. Melden die aktiven Worker eines Workflow-Typs in der Queue genau eine Build-ID, bindet der Server jede neue Ausführung dieses Typs an sie, und nur Worker mit dieser Build-ID übernehmen die Ausführung. Leer registriert einen unversionierten Worker. Siehe [Alte Läufe auf alten Workern halten](./worker-build-id-rollout.md#build-ids). |
| `HTTPClient` | Ersetzt den HTTP-Transport und die Behandlung von Weiterleitungen. |
| `PollTimeout` | Wie lange der Server einen Poll offen halten darf. Null verwendet eine Sekunde, ein negativer Wert fordert einen sofortigen Poll an, und andere Werte sind ganze Sekunden bis zu einer Minute. |
| `Logger`, `Metrics` | Ein `*slog.Logger` und ein [`metrics.Recorder`](#metrics). |
| `WorkflowWarningAfter` | Protokolliert eine Warnung, wenn Workflow-Code länger als diese Dauer läuft, ohne eine dauerhafte Operation zu erreichen. Der Standardwert ist fünf Sekunden. |
| `WorkflowDebugger` | Unterdrückt diese Warnungen, während Sie Workflow-Code schrittweise durchlaufen. Lease-Fristen gelten weiterhin. |
| `SupportedPatchIDs` | Die gestuften Änderungen, die dieser Worker wiedergeben kann. Bei nil bleibt die Aushandlung gestufter Patches ausgeschaltet. |
| `OnRegistered` | Wird mit den registrierten Workflow- und Aktivitätsnamen aufgerufen, nachdem der Server die Registrierung bestätigt hat. |
| `PayloadCodec` | Öffnet geschützte Eingaben und versiegelt neue Nutzlasten. Siehe [Nutzlastschutz](#payload-protection). |
| `Interceptors` | Umschließen jeden Workflow-Task und jeden Aktivitätsversuch, der äußerste zuerst. Ein Interceptor kann weder ändern, was ein Workflow aufzeichnet, noch einen fehlgeschlagenen Versuch verbergen. Siehe [Tracing](#tracing). |
| `StartWorkflowTrace` | Erhält den Trace-Kontext jedes Workflow-Claims. Siehe [Tracing](#tracing). |
| `WorkerSessions`, `MaxConcurrentWorkerSessions`, `SessionCapabilities` | Halten Worker-Sitzungen, ab Version 1.14.0. Siehe [Worker-Sitzungen](#worker-sessions). |
| `StickyExecution`, `StickyCacheSize` | Behalten die Historie jedes Runs zwischen Workflow-Aufgaben, ab Version 1.13.0. Siehe [Sticky-Ausführung](#sticky-execution). |

Die Registrierung meldet außerdem die SDK-Version, etwa
`durable-workflow-go/1.1.0`, die aus den Modulinformationen der Binärdatei
gelesen wird. Der Server zeigt sie in Worker-Listen und in der
Build-ID-Ansicht der Task-Queue an.

`WorkerID` ist erforderlich und gehört zu genau einem laufenden Prozess. Wenn Sie
mehrere Worker betreiben, geben Sie jedem eine eigene ID, sonst stören sie
gegenseitig ihre Aktivitäten.

Wird eine `WorkerID` wiederverwendet, löst sie den Fence der vorherigen
Inkarnation im selben Namespace ab. Für Skripte und Tests gibt
`worker.Register` eine `Registration` zurück, deren Methoden `RunOneWorkflow`,
`RunOneActivity`, `RunOneQuery` und `RunOneUpdateValidation` jeweils einen Task
bearbeiten; `Deregister` gibt sie wieder frei. `Registry.HandlerTypes` und
`Registry.ActivityTypes` listen die Namen auf, die eine Registry anbietet,
einschließlich Aliasen.

Verwenden Sie `worker.RegisterWorkflowWithOptions` mit
`WorkflowRegistrationOptions{Revision: ...}`, um einem Workflow eine selbst
festgelegte Replay-Revision zu geben. Dieselben Optionen enthalten auch
`Aliases`, und `worker.RegisterActivityWithOptions` nimmt
`ActivityRegistrationOptions{Aliases: ...}` entgegen. Behalten Sie die Revision bei,
wenn ein gleichwertiger Build den Workflow verschiebt oder neu kompiliert, und
ändern Sie sie nach einer beabsichtigten Änderung seines Replay-Verhaltens.

### Sticky-Ausführung {#sticky-execution}

Setzen Sie ab Version 1.13.0 `StickyExecution`, damit der Worker die Historie
jedes Runs zwischen Workflow-Aufgaben behält. Das erfordert einen Server, der
`sticky_execution` und `sticky_history_suffix` ankündigt. Der Worker meldet mit
jedem Abschluss das letzte Ereignis, das er abgespielt hat. Die nächste Aufgabe
des Runs auf demselben Worker enthält dann nur die neueren Ereignisse.

Der Worker spielt die gesamte Historie weiterhin von Anfang an ab, sodass sich
Workflow-Ergebnisse nicht ändern. Er liest die gesamte Historie in drei Fällen
erneut:
- die gecachten Ereignisse enden nicht dort, wo die neuen beginnen;
- der Server spielt den Run kalt ab, weil ein anderer Worker ihn übernommen hat
  oder seine Affinität abgelaufen ist;
- der Eintrag des Runs wurde verdrängt.

Auf einem Server ohne diese Fähigkeiten protokolliert der Worker das und läuft
ohne den Cache.

`StickyCacheSize` begrenzt den Cache nach Runs. Der Standard ist 100, und der
am längsten nicht verwendete Run wird zuerst verdrängt. Der Cache hält
insgesamt höchstens 16 MiB Historie, und ein Eintrag läuft nach 300 Sekunden
ab. Der Eintrag eines Runs wird verworfen, wenn der Run endet, wenn eine
Aufgabe nicht abgeschlossen wird und wenn der Worker stoppt.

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

### Startoptionen {#start-options}

`client.StartOptions` setzt außerdem die Duplikatrichtlinie, die
Workflow-Timeouts, ein Memo und Suchattribute für die Ausführung, die es
startet. Jedes Feld wird nur gesendet, wenn es gesetzt ist, sodass für die
übrigen die Standardwerte des Servers gelten:

```go
handle, err := client.Start(ctx, sdk, ProcessOrder, client.StartOptions{
	WorkflowID:       "order-1042",
	TaskQueue:        "orders",
	DuplicatePolicy:  client.DuplicatePolicyUseExisting,
	ExecutionTimeout: 24 * time.Hour,
	RunTimeout:       time.Hour,
	Memo:             map[string]any{"source": "checkout"},
	SearchAttributes: map[string]any{"Region": "eu"},
}, OrderInput{OrderID: "1042"})
if err != nil {
	return err
}
if handle.StartOutcome == client.StartOutcomeReturnedExistingActive {
	// order-1042 already had an open run, and the handle selects it.
}
```

- `DuplicatePolicy` legt fest, was geschieht, wenn die Workflow-ID bereits
  eine Ausführung hat. `client.DuplicatePolicyFail` (`fail`), der Standard des
  Servers, wenn das Feld nicht gesetzt ist, lehnt den Start mit einem
  `*client.Error` ab, dessen `Code` `instance_already_started` ist (HTTP 409).
  `client.DuplicatePolicyUseExisting` (`use-existing`) gibt stattdessen die
  offene Ausführung zurück, die ihre Eingabe, Timeouts, ihr Memo und ihre
  Suchattribute behält. Eine Workflow-ID, deren Ausführung beendet ist, wird
  unter beiden Richtlinien abgelehnt. Siehe
  [Duplikatrichtlinie](../defining-workflows/starting-workflows.md#duplicate-policy).
- `ExecutionTimeout` begrenzt die gesamte Workflow-Ausführung über alle
  Ausführungen hinweg, einschließlich der Nachfolgerinnen per Continue-as-new.
  `RunTimeout` begrenzt die Ausführung. Jeder Wert ist eine `time.Duration` in
  ganzen Sekunden, von 1 bis 3.153.600.000 Sekunden. Siehe
  [Timeouts](../features/timeouts.md#workflow-timeouts).
- `Memo` ist eine `map[string]any`, die mit der Ausführung aufgezeichnet, aber
  nicht indiziert wird. Der Server lehnt ein ungültiges Memo mit
  `workflow_memo_validation_failed` ab. Siehe [Memo](../features/memo.md).
- `SearchAttributes` ist eine `map[string]any`, die mit der Ausführung
  indiziert wird, sodass ein [Listenfilter](#list-workflows) sie finden kann.
  Der Server lehnt ungültige Werte mit `validation_failed` ab. Siehe
  [Suchattribute](../features/search-attributes.md).
- `TimeoutCleanup` reserviert den letzten Teil eines Timeouts, damit der
  Workflow aufräumen kann, in ganzen Sekunden von 1 bis 86.400 und kürzer als
  jedes gesetzte Timeout. Der Server benötigt ein Ausführungs- oder
  Lauf-Timeout, von dem er es reservieren kann. Ohne einen Server, der
  `timeout_cleanup` ankündigt, gibt der Start einen `*client.Error` zurück,
  dessen `Code` `timeout_cleanup_unavailable` lautet. Siehe
  [Fristgesteuertes Cleanup](../features/timeouts.md#timeout-cleanup).

`Handle.StartOutcome` ist `client.StartOutcomeStartedNew` für eine neue
Ausführung oder `client.StartOutcomeReturnedExistingActive` für eine offene
Ausführung, die `use-existing` zurückgegeben hat. Bei einem Handle aus
`SelectRun` oder `SelectWorkflow` ist es leer.

Wenn Native Server einen doppelten Start ablehnt, zeichnet er an der offenen
Ausführung ein `StartRejected`-Ereignis auf. Ab v1.19.0 überspringt das Replay
dieses Ereignis, sodass die Ausführung weiterläuft.

### Eine Ausführung auswählen {#select-a-run}

Um eine Ausführung anzusprechen, die Sie nicht in diesem Prozess gestartet
haben, wählen Sie sie aus:

```go
handle, err := client.SelectWorkflow[string](ctx, sdk, "order-1042")
if err != nil {
	return err
}
description, err := handle.Describe(ctx)
if err != nil {
	return err
}
if description.Status == dw.RunStatusWaiting {
	// the run is open and waiting
}
```

`client.SelectWorkflow` ermittelt die aktuelle Ausführung des Workflows mit
einer einzigen Anfrage. Ein unbekannter Workflow gibt einen `*client.Error` mit
dem `Code` `instance_not_found` zurück. Das Handle behält diese Ausführung bei;
rufen Sie `SelectWorkflow` daher erneut auf, um einem Continue-as-new zu
folgen. `client.SelectRun(sdk, workflowID, runID)` bindet bereits bekannte IDs
ohne Anfrage.

`Handle.Describe` liest den Status einer Ausführung, ohne auf ihren Abschluss
zu warten. Die `client.Description` enthält `WorkflowID`, `RunID`,
`WorkflowType`, `TaskQueue`, `Status`, `ClosedReason`, `Closed` und
`CurrentRun`. `Status` ist ein `dw.RunStatus` (`RunStatusPending`,
`RunStatusRunning`, `RunStatusWaiting`, `RunStatusCompleted`,
`RunStatusFailed`, `RunStatusCancelled`, `RunStatusTerminated`), und
`ClosedReason` ist ein `dw.ClosedReason` (`ClosedReasonCompleted`,
`ClosedReasonContinued`, `ClosedReasonFailed`, `ClosedReasonTimedOut`,
`ClosedReasonCancelled`, `ClosedReasonTerminated`). Ein neuerer Server kann
einen Wert melden, den dieses Release nicht benennt.
`description.Memo()` und `description.SearchAttributes()` geben das aktuelle
Memo und die aktuellen Suchattribute der Ausführung zurück, einschließlich der
Upserts aus Workflow-Code.

### Workflows auflisten {#list-workflows}

`sdk.ListWorkflows(ctx, options)` liest eine Seite der Ausführungen des
Namespace, die neueste zuerst. Filtern Sie nach `WorkflowType`, nach `Status`
(`client.StatusBucketRunning`, `client.StatusBucketCompleted` oder
`client.StatusBucketFailed`) oder mit einer Sichtbarkeitsabfrage `Query`, und
wählen Sie eine `PageSize` von 1 bis 200 (Standard 50). Übergeben Sie das
`NextPageToken` der Seite in `client.ListOptions` für die nächste Seite, oder
iterieren Sie mit `range` über `sdk.Workflows`, um allen Seiten zu folgen:

```go
for summary, err := range sdk.Workflows(ctx, client.ListOptions{Status: client.StatusBucketRunning}) {
	if err != nil {
		return err
	}
	handle, err := client.SelectRun[string](sdk, summary.WorkflowID, summary.RunID)
	if err != nil {
		return err
	}
	// use handle
}
```

Eine `client.WorkflowSummary` enthält `WorkflowID`, `RunID`, `WorkflowType`,
`BusinessKey`, `TaskQueue`, `Status`, `StatusBucket`, `Closed`, `BuildID`,
`StartedAt` und `ClosedAt`. `sdk.ListRuns(ctx, workflowID, options)` und
`sdk.Runs` listen die Ausführungen eines Workflows auf, einschließlich der mit
Continue-as-new fortgesetzten, die älteste zuerst oder mit `NewestFirst`.
Native Server 3.61.0 lehnt eine ganze Listenseite, die eine an einen
Worker-Build gebundene Ausführung enthalten würde, mit einem `*client.Error`
ab, dessen `Code` `unqualified_build_visibility` lautet
([server#1791](https://github.com/durable-workflow/server/issues/1791));
`ListRuns` listet solche Ausführungen weiterhin auf.

### Eine fehlgeschlagene Ausführung per Redrive fortsetzen {#redrive}

`handle.Redrive` setzt eine fehlgeschlagene Ausführung in einer neuen
Ausführung desselben Workflows fort. Die neue Ausführung verwendet die
Ergebnisse abgeschlossener Aktivitäten, die Timer, Seiteneffekte und
Versionsmarker der fehlgeschlagenen Ausführung wieder und führt dann die
fehlgeschlagene Aktivität erneut aus:

```go
next, receipt, err := handle.Redrive(ctx, client.RedriveOptions{RequestID: "after-fix-42"})
if err != nil {
	return err
}
result, err := next.Result(ctx) // receipt.ResumeStepSequence is the step that runs again
```

Redrive erfordert SDK-Version 1.5.0 oder neuer sowohl im Client als auch in
den Workern. Der Server setzt eine Ausführung per Redrive fort, die
fehlgeschlagen ist, weil der Workflow einen Aktivitätsfehler zurückgegeben hat,
direkt oder umschlossen. Er vergleicht Workflow-Definitionen anhand ihrer
Revision. Registrieren Sie den Workflow daher mit
`worker.WorkflowRegistrationOptions.Revision` und behalten Sie diese Revision
auf den Workern der Queue bei; andernfalls lautet der `Code` der Ablehnung
`workflow_definition_unavailable_or_changed`. Die optionale `RequestID` mit bis
zu 191 Zeichen macht eine Wiederholung sicher: Ein Redrive derselben
Ausführung mit derselben Anfrage-ID gibt deren bestehende Nachfolgerin zurück.
Andere Ablehnungen sind ein `*client.Error`, dessen `Code` den Grund nennt:

| `Code` | Bedeutung |
| --- | --- |
| `run_not_failed` | Die Ausführung ist nicht fehlgeschlagen. |
| `service_redrive_history_not_qualified` | Die Ausführung hat vor ihrem Fehlschlag ein Update angewendet. |
| `unrecorded_failure_boundary` | Die Ausführung ist auf einem Worker älter als 1.5.0 fehlgeschlagen, der keinen fehlgeschlagenen Schritt aufgezeichnet hat. |

### Eine Ausführung reparieren {#repair}

`handle.Repair` fordert den Server auf, die ausgewählte offene Ausführung
wiederherzustellen, wenn ihr Fortschritt von einem Task abhängt, der fehlt,
überfällig ist, von einer abgelaufenen Lease gehalten wird oder beim Replay
blockiert. Verwenden Sie es, nachdem Sie einen korrigierten Worker für eine
Ausführung bereitgestellt haben, deren Workflow-Task beim Replay
fehlgeschlagen ist:

```go
receipt, err := handle.Repair(ctx)
if err != nil {
	return err
}
if receipt.Outcome == client.RepairNotNeeded {
	// The run already had the task it needed.
}
```

Die Quittung enthält die `CommandID` und ein `Outcome` von
`client.RepairDispatched` oder `client.RepairNotNeeded`. Eine bereits beendete
Ausführung wird mit einem `*client.Error` abgelehnt, dessen `Code`
`run_not_active` lautet, eine nicht mehr aktuelle Ausführung mit
`historical_run_command_rejected`. Siehe
[Repair](../failures-and-recovery.md#repair).

### Laufverlauf lesen {#run-history}

Ab Version 1.21.0 liefert `handle.HistoryEvents` jedes aufgezeichnete Ereignis
der ausgewählten Ausführung und liest dabei die Seiten nach und nach:

```go
for event, err := range handle.HistoryEvents(ctx, client.HistoryOptions{PageSize: 200}) {
	if err != nil {
		return err
	}
	fmt.Println(event.Sequence, event.EventType, event.FailureType)
}
```

`handle.History(ctx, options)` liest eine Seite. Übergeben Sie deren
`NextPageToken` in `client.HistoryOptions`, um die nächste Seite zu erhalten.
`PageSize` liegt zwischen 1 und 1.000, Standard ist 100. Ein
`client.HistoryEvent` enthält `Sequence`, `EventType`, `Timestamp`, den
`Principal`, der es verursacht hat, und die rohe JSON-`Payload`, deren
Workflow- und Aktivitätswerte kodiert bleiben. Bei einem fehlgeschlagenen,
wiederholten oder abgelaufenen Aktivitätsversuch benennt `FailureType` den
Fehler und `TimeoutKind` das Timeout.

Die Iteration endet beim letzten bisher aufgezeichneten Ereignis, auch solange
die Ausführung noch läuft. Eine Ausführung, deren Historie die Aufbewahrung
bereinigt hat, hat keine Ereignisse, und `History` meldet für sie `Complete`
als false. Um eine Ausführung wiederzugeben, exportieren Sie sie stattdessen;
siehe [Replay](#replay).

### Den Server ermitteln {#discover-the-server}

Ab Version 1.21.0 liest `sdk.ClusterInfo` die Version des Servers, die
Protokollversionen und Fähigkeiten und ob der Namespace des Clients existiert:

```go
info, err := sdk.ClusterInfo(ctx)
if err != nil {
	return err
}
if !info.Namespace.Exists {
	return fmt.Errorf("Server %s has no namespace %s", info.Version, info.Namespace.Name)
}
if info.HasCapability("message_streams") {
	// This Server accepts message stream appends.
}
```

Einige Fähigkeiten sind boolesche Werte, andere sind Objekte oder Listen.
Deshalb enthält `info.Capabilities` jede einzelne als rohes JSON.
`HasCapability` meldet true für `true` und für ein Objekt mit
`"supported": true`. `info.Raw` enthält die gesamte Antwort.

### Namespaces verwalten {#namespaces}

Ab Version 1.21.0 erstellt, ändert und löscht ein Client mit
`admin`-Berechtigungsnachweis Namespaces, unabhängig davon, welchen Namespace
seine eigene `Config` nennt:

```go
_, err := sdk.CreateNamespace(ctx, "billing", client.CreateNamespaceOptions{
	Description:           "Invoices and refunds",
	RetentionDays:         14,
	MaxWorkflowRunTimeout: 24 * time.Hour,
})
if err != nil {
	return err
}

noMaximum := time.Duration(0)
namespace, err := sdk.UpdateNamespace(ctx, "billing", client.NamespaceUpdate{
	RetentionDays:         30,
	MaxWorkflowRunTimeout: &noMaximum,
})
```

| Methode | Funktion |
| --- | --- |
| `ListNamespaces`, `DescribeNamespace` | Lesen die Konfiguration. Ein `operator`-Berechtigungsnachweis genügt. |
| `CreateNamespace` | Erstellt einen Namespace. `RetentionDays` ist bei null gleich 30. |
| `UpdateNamespace` | Ändert die Einstellungen, die Sie setzen, und lässt die übrigen unverändert. Ein Zeiger auf eine Dauer von null stellt das Standard-Aktivitäts-Timeout des Servers wieder her oder entfernt ein Höchstmaß für ein Workflow-Timeout. |
| `SetNamespaceExternalStorage` | Ersetzt die Richtlinie für den [externen Nutzlastspeicher](../features/external-payload-storage.md). Native Server akzeptiert den Treiber `local`. |
| `DeleteNamespace` | Löscht den Namespace mit seinen Workflows, Historien, Zeitplänen und gespeicherten Nutzlasten und gibt die Anzahlen zurück. Dies lässt sich nicht rückgängig machen. |

Eine Ablehnung ist ein `*client.Error`, dessen `Code` zum Beispiel
`namespace_already_exists`, `namespace_not_found` oder
`invalid_namespace_definition` lautet. Die Methoden wiederholen nicht. Siehe
[Namespace-Vertrag](./namespace-auth-workers.md#namespace-contract).

### Zeitpläne {#schedules}

`sdk.CreateSchedule` erstellt einen Zeitplan, der einen Workflow zu jedem Cron-
oder Intervallzeitpunkt in `Spec` startet. Eine `ScheduleAction` nennt den
Workflow, seine Task-Queue und seine Eingabe. Erstellen Sie sie mit
`client.ScheduleWorkflow` für eine typisierte Referenz oder mit
`client.ScheduleNamedWorkflow` für einen anderswo definierten Workflow:

```go
action, err := client.ScheduleWorkflow(nightlyReport, "reports", ReportInput{Region: "eu"})
if err != nil {
	return err
}
schedule, err := sdk.CreateSchedule(ctx, client.ScheduleOptions{
	ID:            "nightly-report",
	Spec:          client.ScheduleSpec{CronExpressions: []string{"0 3 * * *"}, Timezone: "Europe/Budapest"},
	Action:        action,
	OverlapPolicy: client.ScheduleOverlapSkip,
})
```

`sdk.Schedule(id)` bindet einen bestehenden Zeitplan ohne Anfrage. Ein Handle
kann Folgendes:

- den Zeitplan mit `Describe` beschreiben, mit `Update` ändern und mit `Delete`
  löschen;
- ihn mit `Pause` anhalten und mit `Resume` fortsetzen;
- mit `Trigger` sofort auslösen oder mit `Backfill` die Auslösungen eines
  vergangenen Zeitraums nachholen;
- seine Audit-Historie `History` seitenweise lesen, die den Zeitplan überdauert.

`sdk.ListSchedules` liest die Zeitpläne des Namespace seitenweise, gefiltert
nach Status, Workflow-Typ oder einer Sichtbarkeitsabfrage. Intervalle, Jitter
und Timeouts sind ganze Sekunden. In einem Run, den ein Zeitplan gestartet hat,
gibt `workflow.ScheduleOriginOf(ctx)` die Zeitplan-ID, den Auslösezeitpunkt und
die Auslösenummer zurück. Zeitpläne erfordern SDK-Version 1.10.0 oder neuer;
frühere Worker konnten einen von einem Zeitplan gestarteten Run nicht
wiedergeben.

### Versionsnutzung {#version-usage}

`sdk.WorkflowVersionUsage` meldet, welche Ausführungen eines Workflow-Typs an
einer Änderungsstelle eine Version unterhalb eines vorgeschlagenen Minimums
aufgezeichnet haben. Damit entscheiden Sie, wann Sie den alten Zweig einer
Änderungsstelle entfernen können, etwa einer `workflow.Patched`-Prüfung:

```go
page, err := sdk.WorkflowVersionUsage(ctx, client.VersionUsageOptions{
	WorkflowType: "orders.approval",
	ChangeID:     "pricing",
	MinVersion:   1,
})
if err != nil {
	return err
}
// page.Counts.Legacy and page.Counts.Unknown runs may still need the old branch.
```

Jeder `client.VersionUsageRun` ist `legacy` (unterhalb des Minimums), `current`
oder `unknown` mit einem `UnknownReason` (`marker_absent`,
`history_unavailable` oder `history_invalid`). Behandeln Sie eine unbekannte
Ausführung so, als könnte sie den alten Zweig noch benötigen. Filtern Sie mit
`State`, wählen Sie eine `PageSize` von 1 bis 200 (Standard 50) und übergeben
Sie `NextPageToken` für die nächste Seite zurück. Der Bericht ist ein
Live-Lesevorgang. Er erfordert einen Server, der `workflow_version_usage`
anbietet (Native 3.12.0 und neuer), und ein Operator- oder Admin-Token;
andernfalls gibt der Aufruf einen `*client.Error` zurück, dessen `Code`
`workflow_version_usage_unavailable` lautet.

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

Damit ein Signal nach einem unsicheren Ergebnis gefahrlos wiederholt werden
kann, geben Sie ihm einen Anfrageschlüssel.
`client.SignalWithRequestID(ctx, handle, ref, input, requestID)` gibt einen
`client.SignalReceipt` mit der `CommandID` zurück, und `Retained` ist true,
wenn der Server den Beleg einer früheren Übermittlung mit demselben Schlüssel
zurückgegeben hat. Der Server muss Anfrageschlüssel von Befehlen aufbewahren;
`sdk.SupportsCommandRequestKeys(ctx)` prüft das, und ohne diese Unterstützung
gibt der Aufruf einen `*client.Error` mit dem `Code`
`command_request_keys_unavailable` zurück.

Wenn die Wiederholung in einem anderen Prozess stattfinden kann, bereiten Sie
das Signal einmal vor und speichern es:

```go
prepared, err := client.PrepareSignal(handle, Approve, Approval{Approved: true}, "approve-1042")
if err != nil {
	return err
}
saved, err := json.Marshal(prepared) // store this before the first Submit
if err != nil {
	return err
}

var restored client.PreparedSignal
if err := json.Unmarshal(saved, &restored); err != nil {
	return err
}
receipt, err := restored.Submit(ctx, sdk)
```

Der gespeicherte Wert enthält das Ziel, den Anfrageschlüssel und die kodierte
Eingabe, aber nicht die Anmeldedaten. `Submit` sendet ihn mit dem aktuellen
Token des Clients an den ursprünglichen Server und Namespace. Mit
[Nutzlastschutz](#payload-protection) muss ein Signal mit Anfrageschlüssel
vorbereitet werden: `SignalWithRequestID` gibt
`client.ErrPreparedCommandRequired` zurück, damit jede Wiederholung den
ursprünglichen Chiffretext sendet.

Ein Signal kann eintreffen, bevor der Workflow darauf wartet, etwa direkt nach
`Start` oder während der Workflow in einem Timer oder einer Aktivität ist. Der
Server bewahrt es auf, und die nächste Wartestelle `AwaitSignal` oder
`AwaitCondition` für diesen Namen erhält es.

### Signal-with-Start {#signal-with-start}

`client.SignalWithStart` startet den Workflow oder verwendet seine offene
Ausführung wieder und zeichnet in einer Server-Transaktion ein Signal in dieser
Ausführung auf:

```go
handle, receipt, err := client.SignalWithStart(ctx, sdk, ProcessOrder,
	client.SignalWithStartOptions{
		StartOptions: client.StartOptions{WorkflowID: "order-1042", TaskQueue: "orders"},
	},
	OrderInput{OrderID: "1042"}, Approve, Approval{Approved: true})
```

`receipt.StartOutcome` ist `client.StartOutcomeStartedNew` oder
`client.StartOutcomeReturnedExistingActive`, und das Handle wählt die
Ausführung aus, die das Signal empfangen hat. Die eingebetteten `StartOptions`
nehmen dieselben [Startoptionen](#start-options) wie `client.Start` entgegen.
Die Timeouts, das Memo und die Suchattribute gelten nur für eine Ausführung, die
dieser Aufruf startet; eine wiederverwendete Ausführung behält ihre eigenen.
Eine gesetzte `StartOptions.DuplicatePolicy` füllt eine leere `OpenRunPolicy`,
und beide müssen übereinstimmen, wenn beide gesetzt sind.
`OpenRunPolicy: client.OpenRunFail` lehnt eine offene Ausführung mit
`instance_already_started` ab. Eine beendete Ausführung wird mit
`run_not_active` abgelehnt, es sei denn, `ClosedRunPolicy` ist
`client.ClosedRunStartNew`. Dann startet eine neue Ausführung, und
`receipt.ClosedRunID` nennt die beendete. Setzen Sie `RequestID`, damit
Wiederholungen sicher sind: Eine Wiederholung mit demselben Schlüssel gibt den
ursprünglichen Beleg mit gesetztem `Retained` zurück. Erfordert einen Server,
der `signal_with_start` anbietet. Siehe [Mit einem Aufruf starten und
signalisieren](../features/signals.md#signal-with-start).

### Einen anderen Workflow signalisieren {#signal-another-workflow}

`workflow.SignalExternalWorkflow` signalisiert aus Workflow-Code einen anderen
Workflow im Namespace. Der Server zeichnet die Anfrage und ihr Ergebnis in der
Historie des Absenders auf, und Replay gibt das aufgezeichnete Ergebnis zurück,
ohne erneut zu senden:

```go
err := workflow.SignalExternalWorkflow(ctx, "order-1042", "", Approve, Approval{Approved: true})
var failed *workflow.ExternalSignalError
if errors.As(err, &failed) {
	// failed.Outcome is target_not_found, target_closed or rejected,
	// and failed.Reason says why, for example run_not_active.
}
```

Eine leere Lauf-ID signalisiert die aktuelle Ausführung des Ziels. Ein
geändertes Ziel, eine geänderte Ausführung, ein geänderter Signalname oder eine
geänderte Eingabe lassen das Replay mit `recorded_command_detail_mismatch`
fehlschlagen. Der Worker sendet den Befehl nur, wenn der Server
`signal_external_workflow` anbietet, und lehnt ihn mit Nutzlastschutz ab. Er
kann nicht aus einem parallelen Zweig, einem Handler oder einem
Bedingungsprädikat aufgerufen werden.

## Service-Operationen {#service-operations}

Ab Version 1.15.0 ruft `workflow.CallServiceOperation` eine Operation im
Service-Katalog (Nexus) auf: einen Endpunkt, einen Service und eine Operation,
die ein Namespace veröffentlicht. Wie Sie eine veröffentlichen, beschreibt
[Namespace-übergreifende Service-Aufrufe](./service-operations.md). Der Aufruf
ist ein dauerhafter Workflow-Befehl. Der Server führt den Handler der Operation
im Ziel-Namespace aus, der dort einen Workflow startet, signalisiert,
aktualisiert oder abfragt oder eine Aktivität einplant. Die Historie des
Aufrufers zeichnet `ServiceCallStarted` und danach `ServiceCallCompleted`,
`ServiceCallFailed` oder `ServiceCallCancelled` auf. Replay gibt das
aufgezeichnete Ergebnis zurück, ohne erneut aufzurufen, auch auf einem Worker,
der einen mitten im Aufruf gestoppten Worker ersetzt hat:

```go
CreateInvoice := dw.ServiceOperation[Order, Invoice]("pay", "invoices", "create")

result, err := workflow.CallServiceOperation(ctx, CreateInvoice, Order{ID: "o-1"},
	workflow.ServiceOperationOptions{Namespace: "billing"})
var failed *workflow.ServiceOperationError
if errors.As(err, &failed) {
	// failed.Type is the stable failure type, such as unknown_target,
	// invocable_carrier_unavailable, ServiceCallTimedOut or the target's
	// own exception type. failed.Cancelled reports ServiceCallCancelled.
}
// result.Value is the invoice, and result.ServiceCallID the durable call ID.
```

Die Anfrage ist eine einzelne Eingabe-Struct. Ein leerer `Namespace` ruft den
eigenen Namespace des Workflows auf. Der Aufruf wartet standardmäßig auf das
Ergebnis. `WaitFor: workflow.ServiceOperationWaitAccepted` kehrt zurück, sobald
der Aufruf angenommen ist, mit `Completed` auf false und ohne Wert, und der
spätere Ausgang des Aufrufs erreicht den Workflow nicht. `TargetWorkflowID`
nennt den Workflow, an den sich eine Signal-, Update- oder Abfrageoperation
richtet, wenn ihre Bindung keinen nennt. `IdempotencyKey`, `TaskQueue`, die
Startoptionen einer `start_workflow`-Operation und die `Metadata` des Aufrufs
sind optional. Die Frist des Aufrufs ist die `deadline_policy` der Operation im
Katalog. Eine Signaloperation wird ohne Wert abgeschlossen, den `dw.Unit`
aufnimmt.

`workflow.PrepareServiceOperation` gibt ein Future zurück, dessen `Get` den
Aufruf ausführt. `workflow.All` und `workflow.Select` nehmen es nicht an. Der
Aufruf ist nicht in einem Abbruchbereich, einem parallelen Zweig, einem Handler
oder einem Bedingungsprädikat möglich, weil der Server einen Service-Aufruf nur
als sequenzielle Wurzeloperation ausführt.

Wird der Abbruch des Workflows angefordert, während er auf einen Aufruf wartet,
fordert der Server den vom Aufruf gestarteten Workflow zum Abbruch auf. Sobald
dieser Workflow geschlossen ist, gibt der Aufruf einen
`*workflow.CancellationError` zurück. Dafür ist eine `start_workflow`-Operation
nötig, deren `cancellation_policy` den Abbruch erlaubt und weitergibt.

Der Aufruf erfordert Native Server 3.64.0 oder neuer, der
`start_service_operation` in seinen unterstützten Workflow-Task-Befehlen
aufführt. Auf einem älteren Server gibt der Aufruf einen
`*workflow.ServiceOperationsUnavailableError` zurück, und der Worker lässt den
Task fehlschlagen, ohne etwas zu senden. Ein Worker mit
[Nutzlastschutz](#payload-protection) lehnt den Aufruf ab, weil die Anfrage
Namespaces als ungeschütztes Avro überquert. Ein geänderter Endpunkt, Service,
eine geänderte Operation, Anfrage, ein geänderter Ziel-Namespace oder ein
geändertes `WaitFor` lassen das Replay mit `recorded_command_detail_mismatch`
fehlschlagen.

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

`client.PrepareUpdate(handle, ref, input, options)` gibt ein
`client.PreparedUpdate[Out]` zurück, das Sie wie ein vorbereitetes Signal als
JSON speichern und später mit `Submit` senden können. Mit Nutzlastschutz müssen
Updates vorbereitet werden, und `StartUpdate` gibt
`client.ErrPreparedCommandRequired` zurück.

Schlägt eine Anfrage fehl, behält `*client.UpdateRequestError` die
`RequestID`, damit Sie dieselbe Übermittlung wiederholen können. Ein
fehlgeschlagenes Update gibt `*client.UpdateFailedError` mit `FailureID` und
`FailureMessage` zurück. Ein Update, das dem Workflow nie zugestellt wurde,
gibt `*client.UpdateRejectedError` mit der in der Historie aufgezeichneten
`UpdateID`, einem `Reason` (etwa `update_validator_rejected`, `unknown_update`
oder `run_not_active`), der `Message` des Validators und etwaigen
`ValidationErrors` zurück. Er steckt in `*client.UpdateRequestError` und
umschließt den `*client.Error`, sodass Code, der auf diese prüft, weiter
funktioniert. Kann der Worker die Eingabe eines neuen Updates nicht
dekodieren, lässt er dieses Update vor dem Aufruf des Handlers mit
`update_argument_decode_failed` fehlschlagen, und die Ausführung läuft weiter.

Um ein Update vor seiner Zulassung abzulehnen, registrieren Sie neben seinem
Handler einen Validator dafür:

```go
err := worker.RegisterUpdateValidator(&registry, ProcessOrder, SetNote,
	func(ctx workflow.ReadOnlyContext, input Note) error {
		if input.Text == "" {
			return errors.New("note text is required")
		}
		return nil
	})
```

Der Validator erhält einen `workflow.ReadOnlyContext` mit der beim Replay
reproduzierten Uhr und den Werten des Workflows. Der Server lässt das Update
erst zu, nachdem der Validator nil zurückgegeben hat; ein Fehler lehnt es ab,
und der Handler läuft nicht. Ein Worker mit Validatoren verweigert die
Registrierung mit `update_validation_tasks_unavailable`, wenn der Server keine
Update-Validierungs-Tasks anbietet. Er führt jeweils eine Validierung aus.

Ab Version 1.6.0 kann ein Update eintreffen, während eine Gruppe von
Aktivitäten oder Timern aus `workflow.Parallel`, `workflow.All` oder
`workflow.Select` wartet. Der Handler läuft an der Gruppe und sieht den
Workflow-Zustand von vor der Rückkehr der Gruppe. Das Replay wendet jedes
solche Update an der Gruppe in aufgezeichneter Reihenfolge an, sodass ein
späteres Update die früheren sieht.

## Abbruch {#cancellation}

Fordern Sie vom Client aus den kooperativen Abbruch einer ausgewählten
Ausführung an:

```go
receipt, err := handle.RequestCancellation(ctx, client.CancellationOptions{
	Reason:         "customer cancelled",
	CleanupTimeout: 5 * time.Minute,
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
Sie diesen Fehler zurück. Der `CancellationError` enthält `RequestID`,
`Reason`, `RequestedAt` und `CleanupDeadline`. Aktivitäten beobachten den
Abbruch über `worker.ErrActivityCancelled`.

Ab Version 1.5.0 empfangen auch `workflow.Parallel`, `workflow.All` und
`workflow.Select` den Abbruch. Trifft die Anforderung ein, während eine Gruppe
von Aktivitäten oder Timern wartet, bricht der Server jedes offene Mitglied
unter dieser Anforderung ab, und die Gruppe gibt den
`*workflow.CancellationError` zurück:

```go
_, err := workflow.Parallel(ctx, reserveStock, chargeCard)
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) {
	if _, cleanupErr := workflow.CallActivity(ctx, ReleaseHold, input); cleanupErr != nil {
		return "", cleanupErr
	}
	return "", err
}
```

Eine Gruppe, die vor der Anforderung abgeschlossen war, gibt ihre Ergebnisse
zurück, und der Abbruch erreicht die nächste Wartestelle. Eine Gruppe von
Bedingungswartestellen kann keinen Abbruch empfangen, und der Server lehnt es
ab, ihn dort zuzustellen.

Wählen Sie, was mit einer Aktivität oder einem Kind-Workflow geschieht, auf
die bzw. den der Workflow wartet, wenn er abgebrochen wird:

| Richtlinie | Aktivität (`ActivityOptions.CancellationPolicy`) | Kind-Workflow (`ChildWorkflowOptions.CancellationPolicy`) |
| --- | --- | --- |
| Zum Stoppen auffordern und sofort fortfahren | `workflow.ActivityCancellationTryCancel` | `workflow.ChildCancellationTryCancel` |
| Auf das Stoppen warten | `workflow.ActivityCancellationWaitForStop` | `workflow.ChildCancellationWaitForCompletion` |
| Weiterlaufen lassen | `workflow.ActivityCancellationAbandon`, das ein endliches `ScheduleToCloseTimeout` benötigt | `workflow.ChildCancellationAbandon` |

Eine leere Aktivitätsrichtlinie verwendet den Standard des Servers. Eine leere
Kind-Richtlinie lässt den Kind-Workflow weiterlaufen, wie es
`CallChildWorkflow` tut.

`ChildWorkflowOptions.ParentClosePolicy` legt fest, was mit einem Kind-Workflow
geschieht, der noch offen ist, wenn die Ausführung seines Eltern-Workflows
endet, gleich auf welche Weise. `workflow.ParentCloseAbandon`, der Standard,
lässt ihn weiterlaufen. `workflow.ParentCloseRequestCancellation` fordert ihn
zum kooperativen Abbruch auf, unter der Abbruchanforderung und der
Aufräumfrist des Eltern-Workflows. `workflow.ParentCloseRequestCancel` bricht
ihn sofort ab, und `workflow.ParentCloseTerminate` terminiert ihn. Der Server
zeichnet `ParentClosePolicyApplied` nach dessen Ergebnis in der Historie des
Eltern-Workflows auf.

```go
result, err := workflow.CallChildWorkflowWithOptions(ctx, ProcessOrder, OrderInput{OrderID: "1042"},
	workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationWaitForCompletion})
```

### Abbruchbereiche {#cancellation-scopes}

`workflow.WithCancellationScope` führt einen Teil eines Workflows in einem
Bereich aus, der sich abbrechen lässt, ohne die Ausführung abzubrechen.
Aktivitäten, Timer und Kind-Workflows, die im Body gestartet werden, sind
Mitglieder des Bereichs. Wird der Bereich abgebrochen, stoppt der Server seine
offenen Mitglieder, und die Wartestelle des Bodys gibt einen
`*workflow.CancellationError` mit gesetzter `ScopeID` zurück. Der Workflow
fährt nach dem Bereich fort:

```go
err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, scope *workflow.CancellationScope) error {
	_, err := workflow.CallChildWorkflowWithOptions(ctx, review, doc,
		workflow.ChildWorkflowOptions{CancellationPolicy: workflow.ChildCancellationTryCancel})
	return err
})
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) && cancelled.ScopeID != "" {
	return workflow.CallActivity(ctx, publishDraft, doc) // the run goes on
}
```

- `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: "..."})` fordert den
  Abbruch aus dem Body heraus an. Ein Update-Handler kann den Bereich, in dem
  der Workflow wartet, mit `workflow.CurrentCancellationScope(ctx).Cancel`
  abbrechen. Der Abbruch erreicht die nächste Wartestelle des Bereichs: eine
  offene Aktivität, einen Timer oder Kind-Workflow oder die nächste, die der
  Body startet. `CleanupTimeout` legt das Aufräumbudget in ganzen Sekunden
  fest, von 1 Sekunde bis 1 Stunde, standardmäßig 30 Sekunden.
- Bereiche lassen sich verschachteln. Der Abbruch eines Bereichs bricht seine
  ungeschützten inneren Bereiche ab. Ein Bereich, der mit
  `CancellationScopeOptions{Shielded: true}` geöffnet wurde, wird weder mit
  seinem Elternbereich noch mit der Ausführung abgebrochen, sodass seine
  Mitglieder bis zum Abschluss laufen.
- Der Abbruch der Ausführung erreicht ungeschützte Bereiche als
  Bereichsabbruch. Der eigene `*workflow.CancellationError` der Ausführung,
  mit leerer `ScopeID`, erreicht danach die nächste Wartestelle außerhalb aller
  Bereiche. Geben Sie diesen Fehler zurück, um die Ausführung als abgebrochen
  zu schließen. Auf Server 3.75.0 kann sich nach der Anfrage noch ein Bereich
  öffnen, bis der Abbruch der Ausführung ankommt. Dafür brauchen Sie Go 1.21.3
  oder eine spätere Version. Danach, und auf früheren Servern sofort nach der
  Anfrage, öffnet sich kein neuer Bereich, und `WithCancellationScope` gibt den
  Grund `cancellation_scope_run_not_active` zurück.
- Die Mitglieder eines Bereichs laufen nacheinander. `workflow.Parallel`,
  `workflow.All` und `workflow.Select` werden innerhalb eines Bereichs
  abgelehnt. Kind-Workflows
  akzeptieren jede Abbruchrichtlinie.
- Ab Version 1.17.0 kann eine Aktivität in einem Bereich
  `ActivityCancellationAbandon` verwenden, wenn der Server `abandon` in
  `cancellation_scopes.activity_cancellation_policies` aufführt (Native 3.67.0
  und neuer). Der Abbruch des Bereichs lässt die Aktivität bis zu ihrem
  `ScheduleToCloseTimeout` weiterlaufen. Das Warten auf sie gibt ihr Ergebnis
  zurück, wenn die Historie das Ergebnis aufgezeichnet hat, bevor der Abbruch
  an dieser Wartestelle zugestellt wurde, und andernfalls den
  `*workflow.CancellationError` des Bereichs. Ein späteres Ergebnis wird
  aufgezeichnet, ändert aber nicht, was die Wartestelle zurückgegeben hat. Wenn
  die Ausführung abschließt, während die Aktivität noch läuft, bricht der
  Server sie zusammen mit der übrigen offenen Arbeit der Ausführung ab. Mit
  einem älteren Server wird die Aktivität mit dem Grund
  `cancellation_scope_activity_abandon_not_supported` abgelehnt.
- Ab Version 1.14.0 treten `workflow.AwaitSignal`, `workflow.AwaitCondition`
  sowie vorbereitete Signal- und Bedingungs-Futures dem Bereich bei, wenn der
  Server `signal_wait` und `condition_wait` als Bereichsmitglieder aufführt
  (Native 3.63.0 und neuer). Der Abbruch des Bereichs bricht eine offene
  Wartestelle und deren Timeout ab, und die Wartestelle gibt den
  `*workflow.CancellationError` des Bereichs zurück. Eine Wartestelle, die zuvor
  zurückkehrte, behält ihr Ergebnis, und ein Signal, das nach dem Abbruch
  eintrifft, wird für das nächste `AwaitSignal` mit seinem Namen gepuffert. Bei
  einem älteren Server wird eine Wartestelle, die sich in einem Bereich öffnen
  würde, abgelehnt.
- Nachdem der Abbruch des Bereichs zugestellt wurde, beginnt in diesem Bereich
  kein neuer Schritt mehr. Ab Version 1.22.0 gibt jeder weitere Schritt dort
  sofort denselben `*workflow.CancellationError` zurück. Räumen Sie nach dem
  Bereich auf oder in einem Bereich, in dem `Shielded` gesetzt ist.
- Ab Version 1.22.0 ist ein abgelehnter Schritt kein Fehler in Ihrem Workflow. Der
  Workflow-Task schlägt mit einem `*workflow.CancellationScopeError` fehl, der
  Worker protokolliert ihn, und der Server wiederholt den Task. Ein Worker, der
  den Schritt ausführen kann, setzt den Lauf dann fort. In früheren Versionen
  erhielt der Workflow den Fehler, und eine Saga führte ihre Kompensation aus.

Bereiche benötigen einen Server, der `cancellation_scopes` in Version 1 meldet
(Native 3.58.0 und neuer), und einen Worker, der den kooperativen
Workflow-Abbruch ausgehandelt hat. Mit einem älteren Server wird das Öffnen
eines Bereichs mit dem Grund `cancellation_scope_execution_not_supported`
abgelehnt. Aufgezeichnete
Bereichshistorien lassen sich mit `worker.ReplayExport` wiedergeben.
`workflowtest` ab v1.6.0 führt Native 3.58.0 aus und damit auch Bereiche. Das für alle SDKs gemeinsame
Verhalten beschreibt [Abbruchbereiche](/docs/features/cancel-and-terminate#cancellation-scopes).

Um eine Ausführung sofort und ohne Aufräumen zu stoppen, brechen Sie sie ab
oder terminieren Sie sie:

```go
receipt, err := handle.Cancel(ctx, client.CancelOptions{Reason: "customer withdrew the order"})
// or: receipt, err := handle.Terminate(ctx, client.TerminationOptions{Reason: "duplicate order"})
```

`Cancel` beendet die Ausführung mit dem Status `cancelled` und `Terminate`
mit dem Status `terminated`. Keiner der beiden führt Aufräumcode des Workflows
aus. `receipt.CommandID` identifiziert den Befehl des Servers. Der Grund ist
optional und darf bis zu 1000 Zeichen lang sein. Eine bereits beendete
Ausführung wird mit einem `*client.Error` abgelehnt, dessen `Code`
`run_not_active` lautet, eine nicht mehr aktuelle Ausführung mit
`historical_run_command_rejected`. Siehe
[Abbrechen und Beenden](../features/cancel-and-terminate.md).

Wenn eine mit `client.StartOptions.TimeoutCleanup` gestartete Ausführung ihre
Arbeitsfrist erreicht, gibt ihr Warten einen `*workflow.CancellationError`
zurück, dessen `Cause` `workflow.CancellationTimeout` ist; andere Abbrüche
melden `workflow.CancellationRequested`. Siehe
[Fristgesteuertes Cleanup](../features/timeouts.md#timeout-cleanup).

## Workflow-Streams {#workflow-streams}

Ein Workflow-Stream ist ein benanntes, laufgebundenes Ausgabeprotokoll, das der
Server führt. Ab Version 1.11.0 gibt Workflow-Code Elemente an einen Stream
aus, und Clients lesen ihn. [Workflow-Streams](/docs/polyglot/workflow-streams/)
beschreibt das Modell für jedes SDK.

```go
// In the workflow:
if err := workflow.AppendStream(ctx, "progress", workflow.StreamItem{Payload: map[string]any{"percent": int64(50)}}); err != nil {
	return "", err
}
if err := workflow.CloseStream(ctx, "progress", 0); err != nil {
	return "", err
}
```

Das erste Anhängen öffnet den Stream. Jede Ausgabe wird wie bei `SideEffect`
mit der Workflow-Aufgabe aufgezeichnet, und das Replay gibt sie nicht erneut
aus. Idempotenzschlüssel von Elementen leiten sich aus der Befehlsidentität
der Aufgabe und der Position der Ausgabe ab, sodass eine wiederholte Aufgabe
ihre Offsets behält. Eine Ausgabe wartet nicht und lässt `ctx.Now()` nicht
voranschreiten. `workflow.AppendStreamWithOptions` setzt eine Rückstaugrenze,
und `workflow.FailStream` beendet den Stream mit einem Grund, den Leser sehen.
Ein geschlossener Stream bleibt für seine Aufbewahrungsdauer erhalten: Null
behält den Standard des Servers von einer Stunde, und der Höchstwert beträgt
30 Tage.

Die Ausgabe erfordert einen Server, der `workflow_stream_directives` ankündigt,
also Native Server 3.62.0 oder neuer. Frühere Server verwarfen die Ausgabe,
daher lässt der Worker auf ihnen die Workflow-Aufgabe mit
`workflow_stream_directives_unavailable` fehlschlagen.

Auf der Client-Seite gibt `sdk.WorkflowStream(workflowID, runID, name)` ein
Handle zurück, ohne eine Anfrage zu stellen, und `sdk.ListWorkflowStreams`
listet die Streams einer Ausführung auf:

```go
progress, err := sdk.WorkflowStream(handle.WorkflowID, handle.RunID, "progress")
if err != nil {
	return err
}
page, err := progress.Read(ctx, offset, client.WorkflowStreamReadOptions{Wait: 30 * time.Second})
if err != nil {
	return err
}
for _, item := range page.Items {
	var update map[string]any
	if err := item.Decode(&update); err != nil {
		return err
	}
	// apply the update
}
offset = page.NextOffset // store it once the page's effects are durable
```

`Read` gibt Elemente ab einem inklusiven Offset zurück und fragt mit `Wait`
bis zu 60 Sekunden lang per Long-Polling nach neuen. Das Abbrechen von `ctx`
bricht die Abfrage ab. `page.Terminal` meldet, dass der Stream beendet wurde
und der Lesevorgang sein Ende erreicht hat. Ein Handle kann den Stream auch mit
`Describe`, `Append`, `Close` und `Fail` bearbeiten. Ein Client-Anhängen ist
ein externer Erzeuger: Geben Sie seinen Elementen stabile Idempotenzschlüssel,
damit ein wiederholtes Anhängen ihre ersten Offsets behält. Die
`PayloadReference` eines Elements ist eine externe Referenz, die das SDK
durchreicht, ohne sie zu öffnen.

## Nachrichtenströme {#message-streams}

Ein Nachrichtenstrom ist ein geordneter Posteingang an einer Workflow-Instanz.
Erzeuger hängen mit `client.AppendMessage` an, und Workflow-Code empfängt mit
`workflow.ReceiveMessages` oder `workflow.ReceiveMessage`. Eine typisierte
`dw.MessageStream`-Referenz benennt den Strom und seinen Eingabetyp für beide
Seiten:

```go
var OrderEvents = dw.MessageStream[OrderEvent]("order-events")

// Producer: the message ID is the producer's key for the message.
appended, err := client.AppendMessage(ctx, handle, OrderEvents, "order-event:77", OrderEvent{SKU: "sku-1"})

// Workflow code: wait for the first message, then take up to 10.
messages, err := workflow.ReceiveMessages(ctx, OrderEvents, 10)
```

Jede `workflow.Message` enthält `StreamName`, `MessageID`, `Position` und den
typisierten `Input`. Ein Empfang wartet, bis der Strom eine Nachricht hat, die
der Workflow noch nicht empfangen hat, und gibt dann bis zur Stapelgröße, von 1
bis 100, Nachrichten in Positionsreihenfolge zurück. `client.MessageAppend`
enthält `RunID`, `Position`, `CursorPosition` und ein `Duplicate`-Flag für eine
wiederholte Nachrichten-ID mit derselben Eingabe. Continue-as-new behält die
Position jedes Stroms und die Nachrichten, die die Ausführung nicht empfangen
hat. Der Empfang benötigt einen Server, der `message_streams` ankündigt
(Native 3.71.0 und neuer); ohne ihn oder auf einem Worker mit einem
Payload-`Protector` lässt ein Empfang den Workflow-Task mit
`message_streams_unavailable` fehlschlagen. Ein Client mit einem `Protector`
lehnt Anhängevorgänge ab, weil der Server die Nachrichteneingabe ungeschützt an
den Workflow-Code ausliefert. Siehe
[Nachrichtenströme](../features/message-streams.md).

## Saga-Kompensation {#saga-compensation}

`workflow.Saga` macht abgeschlossene Schritte rückgängig, wenn ein späterer
Schritt fehlschlägt. Registrieren Sie eine Kompensation, nachdem ihr
Vorwärtsschritt erfolgreich war. `Compensate` führt die Kompensationen in
umgekehrter Registrierungsreihenfolge aus und gibt den Fehler zurück, den der
Workflow zurückgeben soll:

```go
saga := workflow.NewSaga(workflow.SagaOptions{})
if _, err := workflow.CallActivity(ctx, BookFlight, trip); err != nil {
	return "", saga.Compensate(ctx, err)
}
saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
	_, err := workflow.CallActivity(ctx, CancelFlight, trip)
	return err
})
if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
	return "", saga.Compensate(ctx, err)
}
```

Eine Kompensation ist gewöhnlicher Workflow-Code. Die Saga zeichnet daher
keine eigene Historie auf und wird wie handgeschriebene Aufräumlogik
wiedergegeben. Sind alle Kompensationen erfolgreich, gibt `Compensate` den
auslösenden Fehler unverändert zurück. Schlägt eine fehl, stoppt es und gibt
einen `*workflow.SagaCompensationError` zurück;
`SagaOptions.ContinueOnError` führt die übrigen Kompensationen aus und meldet
jeden Fehler. Die `Failures` des Fehlers nennen für jede Kompensation `Name`,
`RegistrationOrder` (ab 1) und `Err`. Er entpackt sich zum auslösenden Fehler,
sodass die Ausführung mit dem Typ und der Meldung von dessen
`*dw.ApplicationError` fehlschlägt. Kompensationen laufen nacheinander.

Kompensation läuft auch nach einem kooperativen Abbruch: Übergeben Sie den
`*workflow.CancellationError` an `Compensate`. Spätere Wartestellen laufen
normal, sodass Kompensationen Aktivitäten aufrufen können, und die Rückgabe des
Ergebnisses beendet die Ausführung als abgebrochen.

## Fehler {#errors}

- **Aktivitätsfehler.** Geben Sie einen `*dw.ApplicationError` zurück, um zu
  steuern, wie ein Fehler Prozessgrenzen überquert. `Type`, `Message`, das
  Flag `NonRetryable` und `Details` werden an den Server gemeldet, und `Cause`
  bleibt im Prozess für `errors.Is` und `errors.As` verfügbar. `NonRetryable`
  wird an jeder Stelle einer Wrap-Kette berücksichtigt. Andere Fehler werden
  mit dem Typ `GoActivityFailure` gemeldet.
- **Aktivitätsergebnisse.** Verwenden Sie im Workflow-Code `errors.As`, um einen gespeicherten endgültigen Fehler oder Timeout als `*dw.ActivityError` auszulesen. Bei Anwendungsfehlern enthält `Cause` den übertragbaren Typ, die Meldung, das Wiederholungsflag und die decodierten Details, und `Causes` listet die aufgezeichneten übertragbaren Ursachen (`Type` und `Message`) auf, beginnend mit der unmittelbaren Ursache. Ein Timeout hat einen `TimeoutKind` und eine `TimeoutMessage`, und `Cause` ist `nil`. `TimeoutKind` ist ein `dw.TimeoutKind`, etwa `dw.TimeoutStartToClose`, `dw.TimeoutScheduleToStart`, `dw.TimeoutScheduleToClose` oder `dw.TimeoutHeartbeat`. Verwenden Sie `errors.As` mit dem Zieltyp `*dw.ApplicationError` für einen Anwendungsfehler oder `dw.IsApplicationErrorType(err, "CardDeclined")`, um seinen Typ abzugleichen.
- **Ergebnisse von Kind-Workflows.** Ein Kind-Workflow, der ohne erfolgreichen
  Abschluss beendet wurde, gibt `*dw.ChildWorkflowError` mit `WorkflowType`,
  `InstanceID` und `RunID` des Kind-Workflows, einem `dw.ClosedReason` und dem
  Anwendungsfehler in `Cause` zurück, wenn der Kind-Workflow einen
  aufgezeichnet hat.
- **Workflow-Fehler.** Ein von einem Workflow zurückgegebener Fehler lässt die
  Ausführung fehlschlagen. Der innerste `*dw.ApplicationError` in der
  Wrap-Kette liefert Typ, Meldung und Details des Fehlschlags, und eine
  `NonRetryable`-Entscheidung an beliebiger Stelle der Kette bleibt erhalten.
  Jeder andere Fehler lässt die Ausführung mit dem Typ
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

## Ursachen von Aktivitätsfehlern {#activity-failure-causes}

Ab v1.0.0 kann eine Aktivität mit einer Kette portabler Ursachen melden, warum sie fehlgeschlagen ist. Setzen Sie ein `*dw.FailureCause` als `Cause` des `ApplicationError`, den die Aktivität zurückgibt, und verketten Sie weitere Ursachen über dessen eigenes `Cause`, die unmittelbare Ursache zuerst:

```go
return dw.Unit{}, &dw.ApplicationError{
	Type:    "ledger.limit_exceeded",
	Message: "The ledger limit was exceeded",
	Cause: &dw.FailureCause{
		Type:    "ledger.storage_busy",
		Message: "Storage busy",
		Cause:   &dw.FailureCause{Type: "ledger.connection_reset", Message: "Connection reset"},
	},
}
```

Workflow-Code liest sie aus `ActivityError.Causes`:

```go
var activityErr *dw.ActivityError
if errors.As(err, &activityErr) {
	for _, cause := range activityErr.Causes {
		ctx.Logger().Info("activity failure cause", "type", cause.Type, "message", cause.Message)
	}
}
```

Der Worker sendet Ursachen nur, wenn seine Registrierungsantwort die Fähigkeit `activity_failure_cause_chain` ankündigt. Dafür ist der native Server 3.54.0 oder neuer mit `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` nötig. Ein Worker mit Payload-Protector sendet keine. Die Liste endet am ersten Glied, das kein `*dw.FailureCause` ist, auch an einem `fmt.Errorf`-Wrapper oder einem `errors.Join`, und an der ersten Ursache, die nicht in die angekündigten Grenzen passt. Zeichenketten werden nie gekürzt oder abgeschnitten. Lehnt der Server die Liste ab, protokolliert der Worker die Ablehnung ohne den Ursachentext und meldet denselben Fehler noch einmal ohne Ursachen. Ursachen ändern nie den gemeldeten Typ, die Details oder die Wiederholungsentscheidung.

Workflow-Worker registrieren `activity_failure_cause_chain_reader`. Aktualisieren Sie sie, bevor Sie die Server-Einstellung einschalten. Ein Lauf mit gespeicherten Ursachen wird nur als portabler Umschlag exportiert: `handle.ExportPortableHistory(ctx, client.PortableHistoryOptions{})` fordert ihn an und prüft ihn, und `worker.ReplayExport` spielt ihn ab. Die Einführungsreihenfolge beschreibt [Ursachenketten von Aktivitätsfehlern](../failures-and-recovery.md#activity-failure-cause-chains).

## Nutzlastschutz {#payload-protection}

Der Nutzlastschutz versiegelt Geschäftswerte mit Schlüsseln, die Ihre
Anwendung hält, sodass der Server und seine Betreiber nur Chiffretext
speichern. Setzen Sie denselben `payload.Codec` in
`client.Config.PayloadCodec` und `worker.Config.PayloadCodec`, mit dem
Namespace genau so geschrieben, wie er auf dem Server registriert ist:

```go
keyring, err := payloadcrypto.NewKeyring("2026-12", []payloadcrypto.Key{
	{ID: "2026-06", Bytes: previousKey},
	{ID: "2026-12", Bytes: currentKey},
})
if err != nil {
	return err
}
codec := payload.Codec{Protector: keyring}

sdk, err := client.New(client.Config{
	Endpoint:     os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:        os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	Namespace:    "payments",
	PayloadCodec: codec,
})
if err != nil {
	return err
}
w := worker.New(&registry, worker.Config{
	Endpoint:     os.Getenv("DURABLE_WORKFLOW_SERVER_URL"),
	Token:        os.Getenv("DURABLE_WORKFLOW_AUTH_TOKEN"),
	Namespace:    "payments",
	TaskQueue:    "payments",
	WorkerID:     "payments-worker-1",
	PayloadCodec: codec,
})
```

- **Schlüssel.** Das Modul `payloadcrypto` (`v0.3.0`) stellt einen
  XChaCha20-Poly1305-`Keyring` bereit. Jeder `payloadcrypto.Key` hat eine
  stabile `ID` (1 bis 128 Buchstaben, Ziffern, `.`, `_`, `:` oder `-`) und 32
  Schlüssel-`Bytes` aus Ihrem Geheimnisspeicher. `NewKeyring(writerID, keys)`
  versiegelt neue Werte mit dem Schreibschlüssel und öffnet Werte, die mit
  einem beliebigen Schlüssel des Rings versiegelt wurden. Eine leere
  Schreibschlüssel-ID ergibt einen Schlüsselring, der nur lesen kann.
- **Rotation.** Bauen Sie einen neuen Schlüsselring mit den alten Schlüsseln
  und einer neuen Schreibschlüssel-ID, und behalten Sie alte Schlüssel, solange
  eine aufbewahrte Historie sie noch verwendet.
- **Migration.** `Codec.AllowPlainRead` liest zusätzlich gewöhnliche
  Avro-Frames, während bestehende Ausführungen auf Schutz umgestellt werden.
  Schreibvorgänge mit einem `Protector` sind immer geschützt.
- **Eigener Protector.** `payload.Protector` hat die Methoden `Seal` und `Open`
  für `avro.ProtectedValue`-Frames. `payload.Context` bindet jede Nutzlast an
  ihren Namespace und eine `payload.Boundary`, etwa `payload.ActivityInput`, und
  `Context.AssociatedData(keyID)` gibt die authentifizierten Bytes zurück.
  Fehler entsprechen `payload.ErrKeyUnavailable`, `ErrAuthenticationFailed`,
  `ErrProtectionRequired` und den anderen `payload`-Fehlern.
- **Befehle.** Signale mit Anfrageschlüssel und alle Updates müssen
  vorbereitet werden, wie unter [Signale](#signals) und [Updates](#updates)
  beschrieben, damit eine Wiederholung den ursprünglichen Chiffretext sendet.
  Ein Worker mit Signal-, Update- oder Abfrage-Handlern prüft vor seiner
  Registrierung, ob der Server geschützte Signale, Updates und Abfragen
  unterstützt.

Der Protector läuft nebenläufig auf Worker-Slots und muss daher für die
nebenläufige Verwendung sicher sein. Unter [Nutzdaten
schützen](./payload-protection.md) erfahren Sie, was der Schutz abdeckt und wie
Sie Schlüssel SDK-übergreifend rotieren.

## Externer Nutzlastspeicher {#external-payload-storage}

Hat ein Namespace einen externen Nutzlastspeicher, legt der Server große
Nutzlasten in seinem Objektspeicher ab, und die Historie enthält eine
Referenz. Go-Worker und `Handle.Result` lösen Referenzen auf und prüfen deren
Größe und Digest vor dem Dekodieren. Mit einem `Protector` legen Worker
geschützte Aktivitäts- und Workflow-Ergebnisse oberhalb des
Namespace-Schwellenwerts im externen Speicher ab.

Ab Version 1.6.0 können Client und Worker große Nutzlasten automatisch
speichern. Aktivieren Sie dies in jeder Konfiguration:

```go
sdk, err := client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
w := worker.New(&registry, worker.Config{Endpoint: endpoint, Token: token, TaskQueue: "orders", OffloadLargePayloads: true})
```

Mit `client.Config.OffloadLargePayloads` folgen die Eingaben von `Start`,
`StartNamed`, `Signal`, `SignalWithRequestID`, `SignalWithStart`, `Query`
und Updates der Namespace-Richtlinie aus `GET /api/cluster/info`, mit
denselben Regeln wie bei den PHP-, Python- und Rust-Clients:

- Eine kodierte Eingabe, die größer als `threshold_bytes` ist, wird
  hochgeladen und als Referenz gesendet. Die Größe wird nach einem etwaigen
  `Protector` gemessen. Eine Eingabe genau am Schwellenwert bleibt inline.
- Solange die Anfrage noch größer als das Nutzlastlimit des Servers ist, wird
  auch die größte verbleibende Eingabe hochgeladen.
- Der Aufruf gibt einen `*client.Error` zurück und sendet nichts, wenn eine
  Eingabe größer als das Speichermaximum ist (`external_payload_oversized`),
  wenn die Anfrage nicht passt (`payload_too_large`) oder wenn eine Eingabe
  gespeichert werden muss, der Speicher des Namespace aber nicht verfügbar ist
  (`external_payload_unavailable`). Es gibt keinen Inline-Fallback.

Der Client liest die Richtlinie höchstens einmal pro Minute. `Query` liest
auch ein Ergebnis, das ein Worker als Referenz gespeichert hat.

Mit `worker.Config.OffloadLargePayloads` werden ungeschützte Aktivitäts- und
Workflow-Ergebnisse oberhalb des Schwellenwerts auf dieselbe Weise
gespeichert. Ab Go SDK v1.8.0 werden auch große Update- und
Side-Effect-Ergebnisse auf dieselbe Weise gespeichert, wenn der Server Native
Server 3.58.0 oder neuer meldet
([server#1805](https://github.com/durable-workflow/server/pull/1805)). Mit einem älteren SDK
oder einem älteren Server bleiben sie ungeschützt inline, weil Native Server
3.57.0 dort nur für eine geschützte Nutzlast eine Referenz akzeptiert
([server#1802](https://github.com/durable-workflow/server/issues/1802)).

Ohne die Option speichert ein Client eine Eingabe nur, wenn Sie ihn dazu
auffordern. Rufen Sie `Offload` auf einem vorbereiteten Signal oder Update vor
dem ersten `Submit` auf, und speichern Sie den zurückgegebenen Wert für jede
Wiederholung:

```go
prepared, err := client.PrepareSignal(handle, Approve, Approval{Approved: true}, "approve-1042")
if err != nil {
	return err
}
prepared, err = prepared.Offload(ctx, sdk)
if err != nil {
	return err
}
receipt, err := prepared.Submit(ctx, sdk)
```

Übergeben Sie für ein Offline-Replay die gespeicherten Bytes in
`ReplayOptions.ExternalPayloads`, nach Referenz-ID geordnet; das Replay stellt
keine Netzwerkanfragen.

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

`worker.ReplayExport` gibt einen einzelnen Native-Historienexport wieder, und
`worker.ReplayContinuation` gibt eine fortgesetzte Ausführung gegen die
aufgezeichnete Eingabe ihrer Nachfolgerin wieder. Der Offline-Replayer
verwendet denselben Befehlsabgleich und dieselbe Registry wie der laufende
Worker und läuft mit einer Frist von 30 Sekunden, wenn `ctx` keine hat.

`ReplayExportWithOptions`, `ReplayDirectoryWithOptions` und
`ReplayContinuationWithOptions` nehmen `worker.ReplayOptions` entgegen:

| Feld | Zweck |
| --- | --- |
| `MaxBundleBytes` | Der größte akzeptierte Export, 64 MiB bei null. Ein größerer Export gibt `*worker.ExportTooLarge` zurück. |
| `SigningKey` | Verlangt eine gültige Signatur für portable Exporte. |
| `PayloadCodec`, `PayloadNamespace` | Öffnen geschützte Nutzlasten. Geben Sie den Namespace aus vertrauenswürdiger Konfiguration an, zum Beispiel mit einem `payloadcrypto`-Schlüsselring, der nur lesen kann. |
| `ExternalPayloads` | Die gespeicherten Bytes referenzierter Nutzlasten, nach Referenz-ID geordnet. |
| `ConditionBindings` | Ordnen eine von einem anderen SDK aufgezeichnete Bedingung einem Go-Prädikat zu. |

Das experimentelle Paket `worker/interop` gibt von einem anderen SDK
aufgezeichnete Historien wieder, während ein Workflow nach Go portiert wird:
`interop.ReplayActivity` und `interop.ReplayChildWorkflow` gleichen
positionsbezogene Avro-Argumente ab, `interop.RecordedVersion` liest einen
aufgezeichneten Versionsmarker, und `interop.ConditionBinding` füllt
`ReplayOptions.ConditionBindings`. Verwenden Sie sie nur in Workflows, die für
das Offline-Replay registriert sind.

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
- `durable_workflow_worker_sticky_cache` mit den Labels `task_queue` und
  `outcome` (`hit`, `miss`, `eviction` oder `forced_cold_replay`), ab
  Version 1.13.0 mit [Sticky-Ausführung](#sticky-execution)

Routen sind begrenzte Vorlagen, etwa
`/workflows/{workflow_id}/runs/{run_id}`. Halten Sie die Zahl der
Task-Queue-Namen begrenzt, um die Label-Kardinalität im Griff zu behalten.
Lassen Sie `Metrics` auf nil, um die Aufzeichnung zu deaktivieren. Das Paket
`metrics` exportiert die Namen als Konstanten, etwa `metrics.WorkerTasks`.
Betten Sie `metrics.NoopRecorder` ein, um nur die benötigten Methoden zu
implementieren. Ein Recorder muss für die nebenläufige Verwendung sicher sein.

Das Modul `otel` (`v0.4.0`) meldet dieselben Instrumente an einen
OpenTelemetry-Meter:

```go
recorder, err := dwotel.NewRecorder(provider.Meter("durable-workflow"))
if err != nil {
	return err
}
clientConfig.Metrics = recorder
workerConfig.Metrics = recorder
```

Das Beispiel importiert `go.durable-workflow.com/sdk/otel` als `dwotel`.

Client und Worker akzeptieren einen `*slog.Logger`. Logeinträge des Workers zu
fehlgeschlagenen Tasks enthalten die Task-Identität und einen typisierten
Fehlercode, nicht den Fehlertext, der Nutzlastwerte enthalten könnte.
Verwenden Sie `ctx.Logger()` in Workflow- und Handler-Code und
`worker.ActivityLogger(ctx)` in Aktivitäten.

## Tracing {#tracing}

Um eine Client-Anfrage mit dem Trace Ihrer Anwendung zu verknüpfen, hängen Sie
einen W3C-Trace-Parent an ihren Kontext an:

```go
ctx = tracecontext.WithTraceParent(ctx, "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
handle, err := client.Start(ctx, sdk, ProcessOrder, options, input)
```

Der Client sendet einen Trace-Parent der Version 00 mit Starts, Signalen,
Updates und Abbruchanforderungen, wenn auf dem Native Server der Trace-Kontext
aktiviert ist (`DW_OBSERVABILITY_CONTEXT_ENABLED=true`). Native 3.40.0 hat
Starts, Signale und Updates hinzugefügt, 3.41.0 den Abbruch. Ein ungültiger
Wert entfernt den Parent. `tracecontext.TraceParent(ctx)` liest ihn wieder aus,
und `tracecontext.ValidTraceParent` prüft einen Wert.

Wenn der Server einen Trace-Kontext liefert, ergänzt
`worker.ActivityLogger(ctx)` `trace_id` und `trace_parent_span_id` aus dem
Startkontext der Ausführung, und Logs laufender Workflows tragen dieselben
Kennungen.

Das Modul `otel` (`v0.4.0`) erzeugt für jeden Workflow-Task und jeden Aktivitätsversuch einen Span. Setzen Sie seinen Interceptor an die erste Stelle von `worker.Config.Interceptors`:

```go
tracing, err := dwotel.NewTracingInterceptor(provider.Tracer("durable-workflow"))
if err != nil {
	return err
}
workerConfig.Interceptors = []worker.Interceptor{tracing}
```

Die Spans heißen `durable.workflow.task` und `durable.activity.attempt` und tragen dieselben Kennungsattribute wie in den SDKs für PHP, Python und Rust, nie Payloads oder Fehlertexte. Parent eines Spans ist der Trace-Parent der Ausführung, wenn der Server einen geliefert hat; andernfalls beginnt der Span einen neuen Trace. Der Kontext des Aktivitäts-Callbacks trägt den Versuchs-Span.

Um Workflow-Task-Spans stattdessen mit Ihrem eigenen Tracer zu erzeugen, setzen
Sie `worker.Config.StartWorkflowTrace`. Der Hook erhält ein
`worker.WorkflowTrace` mit dem `TraceParent` der Ausführung und dem
`CommandTraceParent` des Signals, Updates oder Abbruchs, der den Task geweckt
hat, und kann eine Funktion zurückgeben, die den Span beendet. Der Hook ist als
`Experimental:` markiert, weil eingebaute Task-Spans ihn ersetzen könnten.

## Workflows im Prozess testen {#in-process-tests}

`worker.RunWorkflowInProcess` führt einen Workflow mit der Replay-Engine des
Workers, einer virtuellen Uhr und den Aktivitäts-Fakes Ihrer Registry aus.
Timer springen zu ihrem geplanten Zeitpunkt, und die Ausführung gibt eine
Historie zurück, die Sie wiedergeben können:

```go
var registry worker.Registry
if err := worker.RegisterWorkflow(&registry, ProcessOrder, processOrder); err != nil {
	t.Fatal(err)
}
if err := worker.RegisterActivity(&registry, ChargeCard, fakeCharge); err != nil {
	t.Fatal(err)
}
start := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
run, err := worker.RunWorkflowInProcess(t.Context(), &registry, ProcessOrder, OrderInput{OrderID: "1042"}, start)
if err != nil {
	t.Fatal(err)
}
if err := worker.ReplayExport(t.Context(), &registry, run.History); err != nil {
	t.Fatal(err)
}
```

`run.Result` ist das typisierte Ergebnis. Gibt der Workflow einen Fehler
zurück, gibt der Aufruf ihn zusammen mit der Historie der fehlgeschlagenen
Ausführung zurück. Unterstützt werden erfolgreiche Aktivitäten mit
Standardoptionen, erfolgreiche lokale Aktivitäten und aufeinanderfolgende
Timer. Das Fake einer lokalen Aktivität läuft einmal, und die Historie zeichnet
sie so auf, wie Native es tut. Ein fehlendes Fake, ein fehlschlagendes Fake
oder ein anderer Befehl gibt einen Fehler mit der bis dahin aufgezeichneten
Historie zurück. Geben Sie jedem parallelen Test eine eigene `Registry`.

## Mit einem Entwicklungsserver testen {#testing}

Das Modul `workflowtest` (`v1.19.16`) startet für jeden Test einen isolierten
`dw`-Entwicklungsserver mit einem freien Loopback-Port, eigenen SQLite-Daten
und einem neuen Token. Beim ersten Einsatz lädt es die fest vorgegebene
CLI 2.39.0 herunter und prüft sie; deren Server enthält Native Server 3.74.0:

```go
server := workflowtest.StartDevServer(t)
cfg := client.Config{Endpoint: server.Endpoint(), Token: server.Token()}
```

`server.ExportHistory(ctx, workflowID, runID)` erfasst eine Ausführung als
Historienexport für `worker.ReplayExport`. `server.Restart(t)` stoppt den
Server und startet ihn an Ort und Stelle neu, mit derselben Adresse und
denselben Daten, sodass ein Test prüfen kann, ob eine Ausführung einen
Neustart des Servers übersteht.

## Workflow-Code mit workflowcheck prüfen {#workflowcheck}

Das Modul `analyzer` (`v0.2.0`) stellt `workflowcheck` bereit, einen
`go vet`-Analyzer für nicht Replay-sicheren Workflow-Code. Bauen Sie ihn und
führen Sie ihn dann auf Ihren Workflow-Paketen aus:

```sh
go install go.durable-workflow.com/sdk/analyzer/cmd/workflowcheck@v0.2.0
go vet -vettool="$(go env GOPATH)/bin/workflowcheck" ./workflows/...
```

Er prüft Funktionen, deren erster Parameter ein `workflow.Context` oder
`workflow.ReadOnlyContext` ist, sowie die Aufrufe, die sie innerhalb des
Pakets ausführen, auf Systemuhrzeit, Zufallswerte, Map-Iteration, Goroutinen
und Channels sowie gängige Dateisystem-, HTTP- und Datenbank-I/O. Außerdem
prüft er auf dauerhafte Operationen in schreibgeschützten Handlern,
Bedingungsprädikaten und `SideEffect`-Callbacks. Ein Paket ohne
Workflow-Funktionen erzeugt eine Diagnose, sodass eine falsche Paketauswahl in
der CI sichtbar wird. Code, der über dynamischen Dispatch oder ein anderes
Paket erreicht wird, braucht weiterhin Review und Replay-Tests.
`analyzer.WorkflowCheck` ist der `*analysis.Analyzer` für Ihren eigenen
Treiber.

## API-Stabilität {#api-stability}

Das Go SDK folgt der semantischen Versionierung. In v1 behalten exportierte
Bezeichner ihre Bedeutung, mit Ausnahme derer, deren Dokumentation einen
Absatz `Experimental:` hat; diese können sich in einem Minor-Release ändern:

- das Paket `worker/interop`
- `workflow.ErrSelectionLost`
- `worker.Config.StartWorkflowTrace` und `worker.WorkflowTrace`
- `worker.ShapeMismatch.ConformanceReport` und `worker.ShapeMismatchReport`

Optionen sind eine einzige Struct, und Operationen, die üblicherweise keine
brauchen, haben eine Kurzform und eine `WithOptions`-Form. Dauern sind
`time.Duration`. Serverwerte aus einer abgeschlossenen Menge sind typisierte
Zeichenketten mit Konstanten: `dw.RunStatus`, `dw.ClosedReason` und
`dw.TimeoutKind`. `metrics.Recorder` und `payload.Protector` erhalten keine
neuen Methoden; spätere Fähigkeiten kommen als optionale Interfaces hinzu.
[Upgrade auf v1](https://github.com/durable-workflow/sdk-go/blob/v1.0.0/docs/upgrading-to-v1.md)
listet jede Änderung seit v0.33 auf.

## Noch nicht unterstützt {#not-yet-supported}

Version 1.21.0 bietet nicht:

- die Auswahl des ersten Abschlusses über mehr als zwei Futures oder über
  andere Paare, als `workflow.Select` aufführt
- Bedingungswartestellen in einer Gruppe mit anderen Arten oder Gruppen von
  Bedingungswartestellen in einem Workflow mit Update-Handlern
- Abbruchzustellung an eine Gruppe mit einem Kind-Workflow oder an eine
  Auswahl mit einem Kind- oder Signal-Mitglied
- das Registrieren von Suchattributen; siehe
  [Suchattribute](../features/search-attributes.md)

Jede dieser Funktionen wird in diesem Leitfaden beschrieben, sobald sie auf dem
Main-Branch des SDK verfügbar ist.

## Laravel-Go-Integration {#laravel-go}

Die [Laravel-Go-Integration](https://github.com/durable-workflow/sdk-go/releases/tag/integrations/laravel/v0.14.0) verbindet eine Laravel-Go-Anwendung mit Durable Workflow. Sie setzt Go 1.27 oder neuer voraus. Erstelle eine Anwendung, sieh dir die Änderungen des Installers an und wende sie anschließend an.

```sh
laravel new --go my-app
cd my-app
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0 --dry-run
go run go.durable-workflow.com/sdk/integrations/laravel/cmd/install@v0.14.0
```

Der Installer registriert das Paket und legt die Funktion `durable.Register` für deine Workflows und Aktivitäten an. Füge dort deine Handler hinzu und [konfiguriere die Datenbank der Laravel-Anwendung](https://laravel.com/go/docs/installation#databases-and-migrations). Starte den lokalen Durable Workflow Server in einem Terminal.

```sh
dw server:start-dev
```

Starte Laravel in einem zweiten Terminal aus dem Anwendungsverzeichnis.

```sh
laravel dev
```

Die Integration liest die [gemeinsamen SDK-Umgebungsvariablen](./sdk-environment.md). Laravel startet den Worker und lädt ihn bei Änderungen am Go-Quellcode neu. Beim Herunterfahren beendet der Worker das Polling und gibt laufenden Aufgaben Zeit zum Abschluss. Die Standard-Task-Queue heißt `default`. Hinweise zu lokalen Anmeldedaten, eigener Bootstrap-Konfiguration und Request-Handlern findest du in der [manuellen Einrichtung](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel#manual-setup) und im [Freigabebeispiel](https://github.com/durable-workflow/sdk-go/tree/integrations/laravel/v0.14.0/integrations/laravel/examples/approval).

Verwende für Freigabeanfragen per E-Mail einen signierten Signallink. Beim Öffnen erscheint ein Bestätigungsformular. Auch bei wiederholtem Absenden wird für den ausgewählten Lauf nur ein Signal gespeichert. [Signierte Signallinks](https://github.com/durable-workflow/sdk-go/blob/integrations/laravel/v0.14.0/integrations/laravel/README.md#signed-signal-links)

## Weitere Informationen {#further-reading}

- [Website des Go SDK](https://go.durable-workflow.com/)
- [Quellcode und README des Go SDK](https://github.com/durable-workflow/sdk-go)
- [Was jedes SDK unterstützt](/docs/capabilities/)
- [Worker-Protokoll](./worker-protocol.md)
- [Avro-Value-Protokoll](./avro-value-protocol.md)
- [SDK-Neutralität](/docs/sdk-neutrality/)
