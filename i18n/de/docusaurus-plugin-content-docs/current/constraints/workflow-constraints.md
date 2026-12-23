---
sidebar_position: 2
title: Regeln für Workflow-Code
description: Was Workflow-Code darf und was nicht, warum das so ist und was Sie statt Uhr, Zufallswerten, Threads und gewöhnlichem Logging verwenden, in Go, PHP, Python, Rust und TypeScript.
tags:
  - determinism
  - replay
  - logging
keywords:
  - deterministischer Workflow
  - Einschränkungen für Workflows
  - Replay-sichere Uhr
  - Workflow-Logging
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Regeln für Workflow-Code {#workflow-constraints}

Ein Workflow übersteht einen Absturz, weil der Worker ihn wieder aufbauen kann.
Der Worker führt Ihre Workflow-Funktion noch einmal von vorn aus und gibt ihr
für jeden erledigten Schritt das aufgezeichnete Ergebnis. Dafür muss die
Funktion jedes Mal dieselben Schritte in derselben Reihenfolge ausführen. Sie
muss **deterministisch** sein.

Für Aktivitäten gilt eine andere Regel. Sie laufen nicht noch einmal, wenn ein
Workflow wieder aufgebaut wird. Nach einem Fehler kann eine Aktivität aber ein
zweites Mal laufen. Sie muss deshalb [gefahrlos
wiederholbar](./execution-guarantees.md) sein.

| | Workflow-Code | Aktivitätscode |
| --- | --- | --- |
| Netzwerk, Dateien, Datenbanken | Nein | Ja |
| Uhr, Zufallswerte, neue IDs | Nur über das SDK | Ja |
| Warten | Nur mit den Timern des SDK | Ja, innerhalb der Zeitlimits der Aktivität |
| Threads, Goroutinen, Tasks ohne Await | Nein, verwenden Sie die parallelen Aufrufe des SDK | Ja |
| Veränderlicher globaler Zustand, Umgebungsvariablen | Nein | Ja |
| Logging | Über den Logger des SDK | Ja |

## Was Sie stattdessen verwenden {#replacements}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

| Statt | Verwenden Sie |
| --- | --- |
| `time.Now()` | `ctx.Now()` |
| `time.Sleep`, `time.After` | `workflow.Sleep` |
| `math/rand`, einer neuen UUID | `workflow.RandomInt64`, `workflow.RandomUUID`, `workflow.SideEffect` |
| Goroutinen, Channels, `select` | `workflow.Parallel`, `workflow.All`, `workflow.Select` |
| Über eine Map zu iterieren, um Arbeit zu starten | Sortierte Schlüssel |

Der [Analyzer `workflowcheck`](../polyglot/go.md#workflowcheck) findet in
Workflow-Funktionen Zugriffe auf die Uhr, Zufallswerte, Iterationen über Maps,
Goroutinen, Channels und gängige Ein- und Ausgabe.

</TabItem>
<TabItem value="php" label="PHP">

| Statt | Verwenden Sie |
| --- | --- |
| `time()`, `new DateTimeImmutable()` | `$context->replayNow()` |
| `sleep()`, `usleep()` | `$context->sleep()` |
| `random_int()`, `uniqid()` | `$context->sideEffect()` |
| Direkter HTTP-, Datenbank- oder Cache-Aufrufe | `$context->activity()` |
| Gleichzeitiger dauerhafter Aufrufe | `$context->all()`, `$context->select()` |

`replayNow()` löst `ReplayClockUnavailable` aus, wenn das SDK die Zeit nicht
belegen kann; siehe [Replay-sichere
Workflow-Zeit](https://php.durable-workflow.com/build/workflows-activities/#read-replay-safe-workflow-time).

</TabItem>
<TabItem value="python" label="Python">

| Statt | Verwenden Sie |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()`; `ctx.now()` ist die feste Startzeit des Laufs |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.start_timer()` |
| `random.random()`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` |
| Direkter HTTP-, Datei- oder Datenbankaufrufe | `yield ctx.schedule_activity()` |
| Threads oder Tasks | `ctx.parallel()`, `ctx.select()` oder eine Liste von Befehlen, per yield übergeben |

Siehe [Regeln für Determinismus](../polyglot/python.md#replay-safe-code).

</TabItem>
<TabItem value="rust" label="Rust">

| Statt | Verwenden Sie |
| --- | --- |
| `SystemTime::now()` | `ctx.replay_now()` |
| `tokio::time::sleep` | `ctx.sleep()`, `ctx.start_timer()` |
| `thread_rng`, einer neuen UUID | `ctx.uuid_v4()`, `ctx.side_effect()` |
| `tokio::select!`, `tokio::spawn` | `ctx.select()`, `ctx.parallel()` |
| Über eine `HashMap` zu iterieren, um Arbeit zu starten | Eine `BTreeMap` oder sortierte Schlüssel |

Siehe [Rust-Regeln für
Determinismus](../polyglot/rust.md#rust-determinism-rules).

</TabItem>
<TabItem value="typescript" label="TypeScript">

| Statt | Verwenden Sie |
| --- | --- |
| `Date.now()`, `new Date()` | Nicht vorhanden: Das TypeScript-SDK hat keine Replay-sichere Uhr. Übergeben Sie die Zeit als Eingabe oder zeichnen Sie sie mit `ctx.sideEffect()` auf. |
| `setTimeout` | `ctx.sleep()`, `ctx.condition()` |
| `Math.random()`, `crypto.randomUUID()` | `ctx.sideEffect()` |
| `Promise.all()`, `Promise.race()` über dauerhafte Aufrufe | `ctx.all()`, `ctx.race()`, `ctx.any()`, `ctx.allSettled()` |

Wartet ein Task über `Promise.all()` oder `Promise.race()` auf zwei oder mehr
dauerhafte Aufrufe, lehnt der Worker ihn mit `ungrouped_concurrent_await` ab.
Workflow-Code läuft ohne Sandbox; siehe [Workflows und Aktivitäten
definieren](../polyglot/typescript.md#define).

</TabItem>
</Tabs>

Was der Workflow wissen muss, übergeben Sie als Eingabe oder lesen es in einer
Aktivität. Wenn Sie die Schritte eines Workflows ändern, der offene Läufe hat,
lesen Sie [Einen Workflow ändern, während Läufe offen
sind](../features/versioning.md).

Ein Worker, der den Code nicht mit der Historie in Einklang bringen kann, rät
nicht. Der Lauf hält an und bleibt offen, bis Sie [passenden Code
bereitstellen](../features/versioning.md#blocked-run).
[Replay-Tests](../testing.md) finden solchen Code, bevor Sie ihn bereitstellen.

## Logging {#workflow-logging}

Ein gewöhnlicher Log-Aufruf schreibt seine Zeile bei jedem Wiederaufbau des
Workflows erneut. Der Logger des SDK schreibt sie nur beim ersten Mal:

| SDK | Replay-bewusster Logger |
| --- | --- |
| Go | `ctx.Logger()` gibt den `*slog.Logger` des Workers mit der Identität von Lauf und Task zurück und verwirft Einträge während des Replays. Siehe [Metriken und Logging](https://go.durable-workflow.com/sdk/metrics/#Recorder). |
| PHP | `$context->logger()` schreibt über den PSR-3-Logger des Workers, mit der Identität des Laufs, nachdem der Server den Workflow-Task angenommen hat. Siehe [Replay-bewusstes Workflow-Logging](https://php.durable-workflow.com/build/workflows-activities/#log-from-workflow-code). |
| Python | `ctx.logger` bleibt während des Replays stumm und ergänzt keine Identität des Laufs. Siehe [Replay-bewusstes Logging](https://python.durable-workflow.com/guides/observing/#log-from-a-workflow). |
| Rust | `ctx.logger()` schreibt mit der Identität des Laufs in den `tracing`-Subscriber der Anwendung. Siehe [Replay-bewusstes Workflow-Logging](https://rust.durable-workflow.com/durable_workflow/guide/observing/index.html#log-from-a-workflow). |
| TypeScript | `ctx.logger` schreibt mit der Identität des Laufs in den `logger` des Workers und verwirft Einträge während des Replays. Siehe [Workflow-Identität und Logging](../polyglot/typescript.md#identity-and-logging). |

Stürzt ein Worker ab, kann eine Zeile trotzdem fehlen oder doppelt erscheinen.
Muss etwas genau dann geschehen, wenn der Workflow an dieser Stelle ankommt,
gehört es in eine Aktivität.
