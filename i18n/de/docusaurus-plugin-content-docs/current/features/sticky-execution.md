---
sidebar_position: 25
title: Sticky Execution
description: Lassen Sie einen Worker die Historie eines Laufs zwischen Workflow-Tasks in einem begrenzten Cache halten, mit der unverbindlichen Affinität, den Replay-Modi und den Historiensuffixen, die der Durable Workflow Server aufzeichnet, im Go-, PHP-, Python-, Rust- und TypeScript-SDK.
tags:
  - sticky-execution
  - replay
  - operations
keywords:
  - Sticky Execution
  - Sticky-Replay-Cache
  - Rückfall auf Cold Replay
  - Routing über worker_id
  - Sticky-Cache-Diagnose
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Sticky Execution {#sticky-execution}

Mit Sticky Execution kann ein Worker die Historie eines Laufs nach Abschluss
eines Workflow-Tasks in einem begrenzten, prozesslokalen Cache behalten.
Übernimmt derselbe Worker den nächsten Task des Laufs, sendet der Server nur
die seitdem aufgezeichneten Ereignisse, und der Worker spielt aus seinem Cache
erneut ab, statt die gesamte Historie erneut herunterzuladen.

Sticky Execution spart Übertragungs- und Dekodierarbeit. An der Korrektheit
ändert sie nichts: Fortschritt wird nur über dauerhafte Historie
festgeschrieben, und ein Replay aus der vollständigen Historie, Cold Replay
genannt, ist immer gültig. Workflow-Code muss mit leerem Cache dieselben
Ergebnisse liefern.

## Was der Server aufzeichnet {#what-the-server-records}

Ein Worker, der einen Workflow-Task abschließt, kann den Lauf mit einem
`sticky_cache`-Objekt in seinem Abschluss beanspruchen. Der Anspruch nennt den
Worker, den Workflow, den Lauf und den Build des Workers, die gewünschte TTL
des Workers, das letzte Historienereignis, das der Cache hält, und die
Cache-Metriken des Workers. Der Server:

- verlangt Worker-Protokoll `1.18` oder neuer und lehnt den Abschluss andernfalls
  mit `409 portable_worker_affinity_protocol_floor_unavailable` ab;
- verlangt, dass der Worker die Fähigkeit `sticky_execution` registriert und in
  seinem Fähigkeitsmanifest als unterstützt markiert hat, und lehnt andernfalls
  mit `409 worker_capability_not_supported` ab;
- verlangt, dass der Anspruch genau den Worker nennt, der den Task hält, den
  Workflow und Lauf des Tasks und die registrierte Build-ID des Workers (oder
  seine SDK-Version, wenn er keine Build-ID registriert hat), und lehnt
  andernfalls mit `409 sticky_cache_identity_mismatch` ab;
- lehnt einen Anspruch, der eine zwischengespeicherte Grenze meldet, von einem
  Worker, der `sticky_history_suffix` nicht registriert hat, mit
  `422 sticky_history_suffix_not_supported` ab;
- zeichnet den Worker bis `sticky_until`, dem Abschlusszeitpunkt plus der
  beanspruchten TTL, als `sticky_worker_id` des Laufs auf. Ein Lauf, den der
  Abschluss beendet oder mit Continue-as-new fortsetzt, behält keine Affinität;
- speichert die gemeldeten Cache-Metriken des Workers mit seiner Registrierung.

### Routing-Identität {#routing-identity}

Sticky-Affinität ist unverbindlich. Sie hält einen bereiten Task nicht für
ihren Inhaber zurück, gibt dem Inhaber keinen Vorrang und verzögert keine
anderen Worker. Bereite Workflow-Tasks werden wie üblich nach Priorität,
Verfügbarkeit und Fairness zugeordnet, und die üblichen Prüfungen für
Kompatibilität, Workflow-Typ, Queue, Kapazität und Lease gelten weiterhin.
Jeder berechtigte Worker kann den nächsten Task übernehmen, auch während die
Affinität des Inhabers aktiv ist und wenn der Inhaber keine freien
Workflow-Slots hat. Eine höhere TTL erzeugt keine längere Reservierung.

Wenn ein Worker einen Workflow-Task übernimmt, zeichnet der Server im
`sticky_replay_mode` des Tasks auf, welches Replay er erwarten sollte:

| Replay-Modus | Wann |
| --- | --- |
| `sticky_hit_expected` | Der Sticky-Inhaber des Laufs hat den Task vor `sticky_until` übernommen. |
| `forced_cold_replay` | Der Lauf hat einen Inhaber, aber ein anderer Worker hat den Task übernommen, oder die Affinität ist abgelaufen. |
| `cold_replay` | Der Lauf hat keinen Sticky-Inhaber. |

Ein `forced_cold_replay` ist kein Fehler. Es bedeutet, dass die Optimierung
für diesen Task nicht gegriffen hat, was bei Bereitstellungen, Skalierung und
Worker-Neustarts normal ist.

### Historiensuffixe {#history-suffixes}

Ein Worker, der sowohl `sticky_execution` als auch `sticky_history_suffix`
registriert, meldet mit jedem Abschluss das letzte Historienereignis, das sein
Cache hält. Übernimmt dieser Worker den nächsten Task des Laufs als
`sticky_hit_expected`, sendet der Server nur die Ereignisse nach dieser Grenze,
mit `history_after_sequence` und `history_last_sequence` im Task. Bei jeder
anderen Übernahme sendet er die vollständige Historie von Anfang an. Ein
Worker, dessen Cache nicht genau dort endet, wo das Suffix beginnt, verwirft
den Eintrag und liest die vollständige Historie.

## Den Cache einschalten {#turn-on-the-cache}

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import "go.durable-workflow.com/sdk/worker"

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:       "orders",
		StickyExecution: true,
		StickyCacheSize: 200,
	})
}
```

Go SDK 1.13.0 und neuer, auf einem Server, der `sticky_execution` und
`sticky_history_suffix` ankündigt; auf einem anderen Server protokolliert der
Worker das und läuft ohne Cache. `StickyCacheSize` begrenzt den Cache nach
Läufen (standardmäßig 100, die am längsten nicht verwendeten zuerst), der Cache
hält höchstens 16 MiB Historie, und ein Eintrag läuft nach 300 Sekunden ab.
Siehe [Sticky Execution](../polyglot/go.md#sticky-execution) im
Go-SDK-Leitfaden.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Worker;

function ordersWorker(Client $client): Worker
{
    return new Worker(
        $client,
        'orders',
        stickyCacheCapacity: 200,
        stickyCacheTtlSeconds: 300,
    );
}
```

Jeder PHP-Worker hält einen Sticky-Cache und registriert `sticky_execution`
und `sticky_history_suffix`. Der Cache hält standardmäßig 100 Läufe für 300
Sekunden; beide Werte müssen positiv sein. `Worker::stickyCacheMetrics()` gibt
seine Zähler `hit`, `miss`, `eviction` und `forced_cold_replay` zurück.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker


def orders_worker(client, workflows, activities):
    return Worker(
        client,
        task_queue="orders",
        workflows=workflows,
        activities=activities,
        sticky_cache_capacity=200,
        sticky_cache_max_bytes=16 * 1024 * 1024,
        sticky_cache_ttl_seconds=300,
    )
```

Der Cache ist standardmäßig ausgeschaltet; eine `sticky_cache_capacity` über
null schaltet ihn ein. Er speichert kodierte Historie, begrenzt durch Anzahl
der Läufe, Gesamtbytes und TTL; planen Sie daher zusätzlichen Speicher für
Dekodierung und Replay ein. Siehe den
[Python-Leitfaden zu Sticky Execution](https://python.durable-workflow.com/guides/sticky-execution/).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Result, StickyCacheOptions, Worker};
use std::time::Duration;

pub fn configure(worker: Worker) -> Result<Worker> {
    worker.sticky_cache(
        StickyCacheOptions::new(200)
            .max_history_bytes(16 * 1024 * 1024)
            .ttl(Duration::from_secs(300)),
    )
}
```

Rust SDK 3.4.0 und neuer. Der Cache ist standardmäßig ausgeschaltet. Er hält
kodierte Historie, keine lebenden Workflow-Instanzen, und jedes Replay
dekodiert einen frischen Snapshot. `Worker::sticky_cache_metrics()` gibt seine
Zähler zurück. Siehe
[Begrenzte Sticky Execution](../polyglot/rust.md#bounded-sticky-execution) im
Rust-SDK-Leitfaden.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sticky-worker.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import type { WorkflowDefinition } from '@durable-workflow/sdk/workflow';

export function ordersWorker(
  workflows: WorkflowDefinition<readonly never[], unknown>[],
  activities: ActivityImplementation<readonly never[], unknown>[],
): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'orders',
    workflows,
    activities,
    stickyCacheSize: 200,
    stickyCacheTtlSeconds: 300,
  });
}
```

TypeScript SDK 0.4.0 und neuer. Sticky Execution ist standardmäßig
eingeschaltet, mit 100 Läufen und einer TTL von 300 Sekunden;
`stickyCacheSize: 0` schaltet sie aus. Der Worker hält den laufenden Workflow
selbst im Speicher, sodass ein warmer Task ihn nur mit den neuen Ereignissen
fortsetzt. Die Historien, die er für diese Läufe behält, sind auf etwa 16 MiB
pro Worker begrenzt. Siehe
[Einen Worker betreiben](../polyglot/typescript.md#worker) im
TypeScript-SDK-Leitfaden.

</TabItem>
</Tabs>

Ein Cache-Eintrag ist nach Workflow-ID, Lauf-ID und Build-ID geschlüsselt.
Fehlt ein Eintrag, wurde er verdrängt, ist er abgelaufen oder passt er nicht
zum Task, spielt der Worker die vollständige Historie erneut ab.

## Bereitstellungen, Drain und Rollout {#deployments-drain-and-rollout}

Ersatz-Worker erben keine Caches, sodass ein Rollout `forced_cold_replay`
erhöht, bis die neuen Worker ihre eigenen aufgewärmt haben. Geben Sie jedem
Worker-Prozess eine eindeutige Worker-ID, damit Diagnosen einen alten
Cache-Inhaber von einem neuen Prozess unterscheiden können. Ein Worker im
Drain übernimmt keine neuen Tasks mehr, und andere Worker spielen seine Läufe
kalt ab, ohne auf den Ablauf seiner Affinität zu warten.

Build-Kompatibilität und Routing nach Workflow-Definition entscheiden weiterhin,
ob ein Worker einen Workflow-Task ausführen darf. Sticky Execution leitet einen
Lauf nie an Code weiter, der ihn nicht erneut abspielen kann; siehe
[Worker-Kompatibilitätsrouting](../polyglot/worker-compatibility-routing.md).

## Metriken und Diagnose {#metrics-and-diagnostics}

Betreibermetriken melden die Sticky Execution des Namespace unter
`sticky_execution`:

| Metrik | Bedeutung |
| --- | --- |
| `active_sticky_runs` | Offene Läufe, deren Affinität nicht abgelaufen ist. |
| `ready_sticky_tasks` | Bereite Workflow-Tasks dieser Läufe. Sie werden nicht für ihre Inhaber zurückgehalten. |
| `leased_sticky_tasks` | Verleaste Workflow-Tasks, die mit einer aufgezeichneten Affinität übernommen wurden. |
| `hit_expected_last_minute` | Übernahmen mit der Kennzeichnung `sticky_hit_expected` in der letzten Minute. |
| `forced_cold_replay_last_minute`, `miss_last_minute` | Übernahmen mit der Kennzeichnung `forced_cold_replay` in der letzten Minute. |
| `cold_replay_last_minute` | Übernahmen mit der Kennzeichnung `cold_replay` in der letzten Minute. |
| `hit_rate_last_minute`, `miss_rate_last_minute` | Erwartete Treffer und erzwungene Cold Replays als Anteil an beiden. |
| `capacity_pressure_tasks` | Dieselbe Anzahl wie `ready_sticky_tasks`. |

Eine niedrige Trefferquote kann daher rühren, dass andere Worker Tasks
übernehmen, TTLs ablaufen, Worker ersetzt oder Cache-Einträge verdrängt werden.
Vergleichen Sie die IDs der übernehmenden Worker und die von Workern gemeldeten
Cache-Metriken, bevor Sie eine TTL oder Cache-Größe ändern. Eine hohe Quote
erzwungener Cold Replays bedeutet, dass der Cache keine Arbeit spart, nicht,
dass etwas falsch ist.

## Replay-sicherer Code {#replay-safe-code}

Workflow-Code muss sich mit warmem Cache und bei einem Cold Replay gleich
verhalten. Stützen Sie Entscheidungen nur auf dauerhafte Historie: Eingaben,
Aktivitätsergebnisse, Timer, Signale, Updates, Seiteneffekte und
Versionsmarker. Verlassen Sie sich nicht auf veränderliche globale Variablen,
lokale Dateien, offene Sockets, Objektidentität, Zufallswerte oder die
Systemuhr. Ein warmer Cache könnte solchen Zustand für einen Task zufällig
bewahren und ihn beim nächsten verlieren. Siehe
[Workflow-Einschränkungen](../constraints/workflow-constraints.md) und
[Seiteneffekte](./side-effects.md).

## Unterstützung nach SDK {#support-by-sdk}

| SDK | Sticky Execution |
| --- | --- |
| Go | 1.13.0 und neuer, mit `worker.Config.StickyExecution`. |
| PHP | Jeder Worker, mit konfigurierbarer Größe und TTL. |
| Python | Mit `sticky_cache_capacity` über null. |
| Rust | 3.4.0 und neuer, mit `Worker::sticky_cache(...)`. |
| TypeScript | 0.4.0 und neuer, sofern `stickyCacheSize` nicht 0 ist. |

Wie Worker die Fähigkeit deklarieren, beschreibt
[Portable Worker-Affinität](../polyglot/portable-worker-affinity.md).
