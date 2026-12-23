---
sidebar_position: 6
title: Workflow-API
sidebar_label: Workflow-API
description: SDK-übergreifende Referenz der dauerhaften Operationen, die Workflow-Code aufrufen kann, der Server-Befehle, die sie aufzeichnen, und ihrer Namen in Go, PHP, Python, Rust und TypeScript.
tags:
  - reference
  - workflows
  - api
keywords:
  - Workflow-API
  - Workflow-Befehle
  - Durable-Workflow-SDK-Referenz
---

# Workflow-API {#workflow-api}

Diese Seite ordnet jeder dauerhaften Operation, die Workflow-Code aufrufen kann,
den Server-Befehl zu, den sie aufzeichnet, sowie ihren Namen in jedem SDK. Wie
sich jede Operation verhält, lesen Sie auf ihrer Funktionsseite:

- [Workflows](./workflows.md) für die Form eines Workflows und das
  Replay-Modell.
- [Aktivitäten](./activities.md) für Seiteneffekte, Wiederholungen und Routing.
- [Lokale Aktivitäten](../features/local-activities.md) für kurze
  Aktivitätsarbeit im Workflow-Worker.
- [Signale](../features/signals.md), [Updates](../features/updates.md) und
  [Abfragen](../features/queries.md) für Nachrichten an einen Workflow.
- [Timer](../features/timers.md),
  [Auf Bedingungen warten](../features/condition-waits.md) und
  [Als neuer Lauf fortsetzen](../features/continue-as-new.md) für langlaufenden
  Kontrollfluss.

Jeder SDK-Leitfaden enthält die vollständigen Signaturen:
[Go](../polyglot/go.md), [PHP](../polyglot/php.md),
[Python](../polyglot/python.md), [Rust](../polyglot/rust.md) und
[TypeScript](../polyglot/typescript.md).

## Was der Server annimmt {#what-the-server-accepts}

Workflow-Code ruft den Server nie direkt auf. Ein dauerhafter Aufruf veranlasst
das SDK, dem Abschluss des Workflow-Tasks einen Befehl hinzuzufügen, und der
Server validiert die gesamte Liste und zeichnet sie in einer Transaktion auf.
Die Felder jedes Befehls beschreibt
[Befehlstypen](../polyglot/worker-protocol.md#command-types).

| Befehl | Aufgezeichnete Wirkung |
| --- | --- |
| `schedule_activity` | Plant einen Aktivitäts-Task mit seiner Queue, Wiederholungsrichtlinie und seinen Timeouts. |
| `record_local_activity` | Zeichnet das Ergebnis einer Aktivität auf, die der Worker während des Workflow-Tasks ausgeführt hat. |
| `start_timer` | Plant einen dauerhaften Timer. |
| `start_child_workflow` | Startet einen Kind-Workflow-Lauf mit eigener Workflow-ID. |
| `open_signal_wait`, `open_condition_wait` | Zeichnet auf, dass der Lauf auf ein Signal oder eine Bedingung wartet, mit optionalem Timeout. |
| `signal_external_workflow` | Sendet ein Signal an einen anderen Workflow. |
| `record_side_effect` | Zeichnet einen Wert auf, den Workflow-Code einmal berechnet hat. |
| `record_version_marker` | Zeichnet eine Versionierungs- oder Patch-Entscheidung auf. |
| `upsert_memo`, `upsert_search_attributes` | Aktualisiert das Memo des Laufs oder seine indizierten Suchattribute. |
| `complete_update`, `fail_update` | Schließt ein angenommenes Update mit einem Ergebnis oder einem Fehler ab. |
| `complete_workflow`, `fail_workflow`, `continue_as_new` | Schließt den Lauf. Ein Abschluss enthält höchstens einen dieser Befehle. |

Der Server lehnt den gesamten Abschluss ab und zeichnet nichts davon auf, wenn
ein Befehlstyp unbekannt ist (`422`, `unsupported_workflow_command`), ein Befehl
ungültig ist (`422` mit den fehlerhaften Feldern) oder die Befehle eine
[strukturelle Grenze](../constraints/structural-limits.md) überschreiten würden.

## Dauerhafte Operationen nach SDK {#durable-operations-by-sdk}

<span id="durable-command-surface"></span>

| Operation | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| Eine Aktivität aufrufen | `workflow.CallActivity`, `workflow.CallActivityWithOptions` | `$context->activity()` | `ctx.schedule_activity()` | `ctx.activity()`, `ctx.activity_with_options()`, `ctx.activity_typed()` | `ctx.activity()` |
| Eine lokale Aktivität ausführen | `workflow.CallLocalActivity` | `$context->localActivity()` | `ctx.local_activity()` | `ctx.local_activity()` | `ctx.localActivity()` |
| Einen Kind-Workflow starten | `workflow.CallChildWorkflow` | `$context->childWorkflow()` | `ctx.start_child_workflow()` | `ctx.start_child_workflow()` | `ctx.child()` |
| Auf Zeit warten | `workflow.Sleep` | `$context->sleep()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()`, `ctx.start_timer()` | `ctx.sleep()` |
| Auf eine Bedingung warten | `workflow.AwaitCondition` | `$context->waitCondition()` | `ctx.wait_condition()` | `ctx.wait_condition()` | `ctx.condition()` |
| Ein Signal empfangen | `workflow.AwaitSignal`, `worker.RegisterSignal` | `#[Signal]`-Methode, `$context->signals()` | `@workflow.signal`-Methode | `ctx.next_signal()`, `ctx.signals()` | `ctx.waitForSignal()`, `ctx.setSignalHandler()` |
| Eine Abfrage beantworten | `worker.RegisterQuery` | `#[Query]`-Methode | `@workflow.query`-Methode | `Worker::register_query` | `ctx.setQueryHandler()` |
| Ein Update behandeln | `worker.RegisterUpdate`, `worker.RegisterUpdateValidator` | Methoden `#[Update]` und `#[UpdateValidator]` | Methoden `@workflow.update` und `@workflow.update_validator` | `Worker::register_update`, `Worker::register_update_validator` | `ctx.setUpdateHandler()` |
| Einem anderen Workflow ein Signal senden | `workflow.SignalExternalWorkflow` | `$context->signalExternalWorkflow()` | `ctx.signal_external_workflow()` | `ctx.signal_external_workflow()` | `ctx.signalExternalWorkflow()` |
| Zweige gemeinsam ausführen | `workflow.Parallel`, `workflow.All` | `$context->all()`, `$context->parallel()` | `ctx.parallel()` | `ctx.parallel()`, `ctx.join()` | `ctx.all()`, `ctx.allSettled()` |
| Den zuerst fertigen Zweig nehmen | `workflow.Select` | `$context->select()` | `ctx.select()` | `ctx.select()`, `ctx.select_keyed()` | `ctx.race()`, `ctx.any()` |
| Einen Seiteneffekt aufzeichnen | `workflow.SideEffect` | `$context->sideEffect()` | `ctx.side_effect()` | `ctx.side_effect()` | `ctx.sideEffect()` |
| Replay-sichere Zufallswerte | `workflow.RandomInt64`, `workflow.RandomUUID` | `$context->sideEffect()` | `ctx.random()`, `ctx.uuid4()`, `ctx.uuid7()` | `ctx.uuid_v4()` | `ctx.sideEffect()` |
| Replay-sichere Zeit | `ctx.Now()` | `$context->replayNow()` | `ctx.replay_now()` | `ctx.replay_now()` | Nicht vorhanden; Zeiten übergeben |
| Eine Codeänderung versionieren | `workflow.Patched`, `workflow.DeprecatePatch` | `$context->getVersion()`, `$context->patched()`, `$context->deprecatePatch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.get_version()`, `ctx.patched()`, `ctx.deprecate_patch()` | `ctx.getVersion()`, `ctx.patched()` |
| Das Memo aktualisieren | Nicht vorhanden | `$context->upsertMemo()` | `ctx.upsert_memo()` | `ctx.upsert_memo()` | `ctx.upsertMemo()` |
| Suchattribute aktualisieren | Nicht vorhanden | `$context->upsertSearchAttributes()` | `ctx.upsert_search_attributes()` | `ctx.upsert_search_attributes()` | `ctx.upsertSearchAttributes()` |
| Als neuer Lauf fortsetzen | `workflow.ContinueAsNew` | `$context->continueAsNew()` | `ctx.continue_as_new()` | `ctx.continue_as_new()` | `ctx.continueAsNew()` |
| Workflow- und Lauf-ID lesen | Nicht vorhanden | `$context->workflowId`, `$context->runId` | `ctx.workflow_id`, `ctx.run_id` | `ctx.workflow_identity()` | `ctx.workflowId`, `ctx.runId` |
| Ohne Duplikate beim Replay loggen | `ctx.Logger()` | `$context->logger()` | `ctx.logger` | `ctx.logger()` | `ctx.logger` |
| Mit einer Saga kompensieren | `workflow.NewSaga` | `$context->saga()` | `ctx.saga()` | `ctx.saga()` | Nicht vorhanden |

Die Rückkehr aus der Workflow-Funktion zeichnet `complete_workflow` auf, und ein
nicht abgefangener Fehler zeichnet `fail_workflow` auf. Abbruchbereiche,
Workflow-Streams und Service-Operationen behandeln eigene Seiten:
[Kooperativer Abbruch](../features/cancel-and-terminate.md),
[Workflow-Streams](../polyglot/workflow-streams.md) und
[Service-Operationen](../polyglot/service-operations.md).

Die [Fähigkeitsübersicht](/docs/capabilities/) listet für jedes SDK die
Unterstützung jeder Funktion auf, einschließlich derer, die diese Tabelle als
nicht vorhanden markiert.
