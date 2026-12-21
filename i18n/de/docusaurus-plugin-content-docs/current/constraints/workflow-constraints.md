---
sidebar_position: 2
description: Die Determinismusregeln für Workflow-Code in den SDKs für Go, PHP, Python, Rust und TypeScript, die Replay-sicheren Hilfsfunktionen, die Uhren, Zufall und Ein-/Ausgabe ersetzen, und Replay-bewusstes Logging.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Workflow-Einschränkungen {#workflow-constraints}

Jeder Workflow-Task übergibt einem Worker die Historie des Laufs, und das SDK
führt die Workflow-Funktion von Anfang an erneut aus und gleicht jeden
dauerhaften Aufruf, den sie macht, mit den aufgezeichneten Ereignissen ab. Die
Workflow-Funktion muss bei derselben Historie jedes Mal dieselben dauerhaften
Aufrufe in derselben Reihenfolge ausführen. Tut sie das nicht, kann das SDK die
Historie nicht abgleichen, der Workflow-Task schlägt fehl, und der Server
zeichnet den Fehlschlag auf und wiederholt den Task, statt neue Befehle
aufzuzeichnen.

Workflow-Code darf daher von nichts abhängen, was sich zwischen Durchläufen
derselben Historie ändern kann:

- **Die Uhr.** Verwenden Sie die Replay-sichere Uhr des SDK, sofern es eine
  hat, übergeben Sie die Zeit als Argument oder zeichnen Sie sie mit einem
  [Seiteneffekt](../features/side-effects.md) auf. Warten Sie mit dauerhaften
  Timern, niemals durch Schlafenlegen des Threads.
- **Zufall und neue IDs.** Verwenden Sie die Replay-sicheren Hilfsfunktionen
  des SDK oder einen Seiteneffekt.
- **Ein-/Ausgabe und Live-Zustand.** Netzwerkaufrufe, Dateien, Datenbanken,
  Caches, Umgebungsvariablen, der aktuelle Benutzer und veränderlicher globaler
  Zustand gehören in Aktivitäten. Übergeben Sie die Werte, die der Workflow
  benötigt, als Argumente oder lesen Sie sie in einer Aktivität.
- **Nebenläufigkeit.** Führen Sie dauerhafte Aufrufe nur über die Parallel- und
  Auswahl-Hilfsfunktionen des SDK nebenläufig aus. Threads, Goroutinen und
  gewöhnliche Promise-Wettläufe enden in einer Reihenfolge, die vom Timing
  abhängt.
- **Ungeordnete Iteration.** Sortieren Sie die Schlüssel einer Map, bevor Sie
  daraus Arbeit planen.
- **Codeänderungen.** Wer die dauerhaften Aufrufe eines laufenden Workflows
  ändert, benötigt einen [Versionsmarker](../features/versioning.md).

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| Statt | Verwenden Sie |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`, `time.After` | `workflow.Sleep` |
| `math/rand`, eine neue UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| Goroutinen, Channels, `select` | `workflow.Parallel`, `workflow.All`, `workflow.Select` |
| Iteration über eine Map, um Arbeit zu planen | Sortierte Schlüssel |

Der [Analyzer `workflowcheck`](../polyglot/go.md#workflowcheck) findet
Uhrzeitabfragen, Zufallswerte, Map-Iteration, Goroutinen, Channels und übliche
Ein-/Ausgabe in Workflow-Funktionen.

</TabItem>
<TabItem value="php" label="PHP">

| Statt | Verwenden Sie |
| --- | --- |
| `time()`, `new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`, `usleep()` | `$context->sleep()` |
| `random_int()`, `uniqid()` | `$context->sideEffect()` |
| Direkte HTTP-, Datenbank- oder Cache-Aufrufe | `$context->activity()` |
| Nebenläufige dauerhafte Aufrufe | `$context->all()`, `$context->select()` |

`replayNow()` wirft `ReplayClockUnavailable`, wo das SDK die Zeit nicht
nachweisen kann; siehe [Replay-sichere Workflow-Zeit](../polyglot/php.md#replay-safe-workflow-time).

</TabItem>
<TabItem value="python" label="Python">

| Statt | Verwenden Sie |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()`; `ctx.now()` ist die feste Startzeit des Laufs |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| Direkte HTTP-, Datei- oder Datenbankaufrufe | `yield ctx.schedule_activity()` |
| Threads oder Tasks | `ctx.parallel()`, `ctx.select()` oder das Ausgeben einer Liste von Befehlen per `yield` |

Siehe [Determinismusregeln](../polyglot/python.md#determinism-rules).

</TabItem>
<TabItem value="rust" label="Rust">

| Statt | Verwenden Sie |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`, `ctx.start_timer()` |
| `thread_rng`, eine neue UUID | `ctx.uuid_v4()`, `ctx.side_effect()` |
| `tokio::select!`, `tokio::spawn` | `ctx.select()`, `ctx.parallel()` |
| Iteration über eine `HashMap`, um Arbeit zu planen | Eine `BTreeMap` oder sortierte Schlüssel |

Siehe [Determinismusregeln für Rust](../polyglot/rust.md#rust-determinism-rules).

</TabItem>
<TabItem value="typescript" label="TypeScript">

| Statt | Verwenden Sie |
| --- | --- |
| `Date.now()`, `new Date()` | Nicht vorhanden: Das TypeScript-SDK hat keine Replay-sichere Uhr. Übergeben Sie die Zeit oder zeichnen Sie sie mit `ctx.sideEffect()` auf. |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| `Promise.all()`, `Promise.race()` über dauerhafte Aufrufe | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

Der Worker lehnt einen Task, der über `Promise.all()` oder `Promise.race()` auf
zwei oder mehr dauerhafte Aufrufe wartet, mit `ungrouped_concurrent_await` ab.
Workflow-Code läuft ohne Sandbox; siehe [Workflows und Aktivitäten definieren](../polyglot/typescript.md#define).

</TabItem>
</Tabs>

[Replay-Tests](../testing.md) gegen aufgezeichnete Historien finden, was diese
Regeln und Werkzeuge übersehen.

## Logging aus Workflow-Code {#workflow-logging}

Das SDK spielt einen Workflow bei jedem Workflow-Task aus seiner Historie
erneut ab, daher schreibt ein gewöhnlicher Log-Aufruf im Workflow-Code bei jedem
Task erneut. Ein Workflow mit 50 Schritten loggt seine erste Zeile 50-mal.
Verwenden Sie stattdessen den Replay-bewussten Logger des SDK. Er schreibt nur,
wenn der Code zum ersten Mal ausgeführt wird.

| SDK | Replay-bewusster Logger |
| --- | --- |
| Go | `ctx.Logger()` gibt den `*slog.Logger` des Workers mit der Lauf- und Task-Identität zurück und verwirft Einträge während des Replays. Siehe [Metriken und Logging](../polyglot/go.md#metrics). |
| PHP | `$context->logger()` schreibt über den PSR-3-Logger des Workers mit der Identität des Laufs, nachdem der Server den Workflow-Task angenommen hat. Siehe [Replay-bewusstes Workflow-Logging](../polyglot/php.md#workflow-logging). |
| Python | `ctx.logger` ist während des Replays stumm und fügt keine Laufidentität hinzu. Siehe [Replay-bewusstes Logging](../polyglot/python.md#replay-aware-logging). |
| Rust | `ctx.logger()` schreibt mit der Identität des Laufs in den `tracing`-Subscriber der Anwendung. Siehe [Replay-bewusstes Workflow-Logging](../polyglot/rust.md#workflow-logging). |
| TypeScript | `ctx.logger` schreibt mit der Identität des Laufs in den `logger` des Workers und verwirft Einträge während des Replays. Siehe [Workflow-Identität und Logging](../polyglot/typescript.md#identity-and-logging). |

Logging ist eine Prozessbeobachtung, kein dauerhafter Effekt. Halten Sie
Workflow-Entscheidungen unabhängig vom Replay-Zustand und von der
Log-Zustellung. Ein Replay-bewusster Logger ist keine Exactly-once-Outbox: Ein
Worker, der zwischen der Annahme des Tasks durch den Server und dem
Schreibvorgang abstürzt, verliert diese Zeilen, und der Rust-Logger kann eine
Nachricht aus einem Versuch wiederholen, der nie festgeschrieben wurde. Legen
Sie dauerhafte Geschäftseffekte hinter eine Aktivität.
