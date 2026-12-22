---
sidebar_position: 3.5
title: Ausführungsgarantien und Idempotenz
description: Was der Durable Workflow Server zu Replay, Wiederholungen, Lease-Ablauf, erneuter Zustellung und Exactly-once-Historie garantiert, und mit welchen Kennungen Sie externe Effekte deduplizieren.
tags:
  - constraints
  - idempotency
  - retries
  - replay
keywords:
  - Ausführungsgarantien
  - Idempotenz
  - Replay
  - erneute Zustellung
  - abgelaufene Lease
  - mindestens einmal
  - genau einmal
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Ausführungsgarantien und Idempotenz {#execution-guarantees-and-idempotency}

Der Server zieht eine klare Linie zwischen **Workflow-Replay** und
**Aktivitätsausführung**:

- Workflow-Code wird aus der festgeschriebenen Historie erneut abgespielt und
  muss deterministisch sein.
- Aktivitätscode führt Seiteneffekte aus und **kann mehr als einmal laufen**.
  Der Server startet so viele Versuche, wie die Wiederholungsrichtlinie der
  Aktivität erlaubt, und
  [ohne Richtlinie einen](../polyglot/activity-options.md#default-attempts).
- Die Historie zeichnet jedes festgeschriebene Workflow- und
  Aktivitätsergebnis für seine dauerhafte Kennung genau einmal auf, auch wenn
  der Transport die Arbeit mehr als einmal zugestellt hat.

Diese Garantien ermöglichen es einem Workflow, Worker-Neustarts, Lease-Ablauf,
erneute Zustellung und Rolling Deployments zu überstehen, ohne seine Position
zu verlieren.

## Replay ist keine Wiederholung {#replay-is-not-retry}

Ein Workflow-Task rekonstruiert den Zustand des Laufs, indem er dessen
festgeschriebene Historie erneut abspielt, und entscheidet dann, was als
Nächstes geschieht. Replay führt die Workflow-Funktion erneut aus, führt aber
Aktivitäten **nicht** erneut aus, sendet Signale **nicht** erneut und
wiederholt keinen Effekt, der bereits in der Historie aufgezeichnet ist.

Deshalb muss Workflow-Code deterministisch bleiben. Überschreiten Sie die
dauerhafte Grenze mit Aktivitäten, [Seiteneffekten](../features/side-effects.md),
den Replay-sicheren Hilfsfunktionen des SDK und den Werten, die Signale,
Updates und Aktivitätsergebnisse liefern; siehe
[Workflow-Einschränkungen](./workflow-constraints.md).

## Eine Aktivität kann mehr als einmal laufen {#activity-execution-is-at-least-once}

Aktivitäten sind der Teil des Systems mit Seiteneffekten, daher gilt ein
anderer Vertrag:

- Der Server verleast jeden Aktivitätsversuch jeweils an genau einen Worker.
  Geht dieser Worker verloren, ist der Versuch verbraucht, und die Aktivität
  läuft nur dann erneut, wenn noch Versuche übrig sind.
- Ein Worker kann die externe Arbeit abschließen, seine Lease verlieren und
  verspätet berichten. Der Server lehnt diesen verspäteten Bericht ab, der
  externe Effekt kann aber bereits eingetreten sein.
- Eine Wiederholung erzeugt einen neuen Versuch für dieselbe logische
  Aktivitätsausführung.
- Ein [Redrive](../failures-and-recovery.md#redrive) eines fehlgeschlagenen
  Laufs plant die fehlgeschlagene Aktivität erneut ein, mit einer neuen
  Aktivitätsausführungs-ID.
- Eine [lokale Aktivität](../features/local-activities.md#worker-loss-and-replay)
  kann unabhängig von ihrer Richtlinie erneut laufen, wenn ihr Worker verloren
  geht, bevor der Server den Workflow-Task aufzeichnet.

**Ein einziger Versuch bedeutet kein sicheres Ergebnis.** Ein Worker kann eine
Karte belasten und ausfallen, bevor er sich zurückmeldet. Ohne
Wiederholungsrichtlinie sieht der Workflow dann einen Fehlschlag, obwohl die
Belastung durchgegangen ist. Machen Sie deshalb jede Aktivität unabhängig von
ihrer Richtlinie gefahrlos wiederholbar, oder stellen Sie sicher, dass Sie
prüfen können, was sie getan hat.

Hinweise zum Schreiben von Aktivitäten finden Sie unter
[Aktivitäts-Einschränkungen](./activity-constraints.md); wie der Server
wiederholt und wiederherstellt, beschreibt
[Fehler und Wiederherstellung](../failures-and-recovery.md).

## Was genau einmal geschieht {#what-is-exactly-once}

Der Server verspricht **nicht**, dass ein Worker Arbeit mit Seiteneffekten nur
einmal sieht. Er verspricht aber, dass die festgeschriebene Historie maßgeblich
ist und sich für dieselbe dauerhafte Kennung nicht wiederholt:

- Ein festgeschriebener Abschluss eines Workflow-Tasks wird einmal
  aufgezeichnet. Ein zweiter Abschluss desselben Tasks wird abgelehnt.
- Ein festgeschriebenes Ergebnis einer Aktivität wird einmal aufgezeichnet. Ein
  Bericht eines Versuchs, der die Lease nicht mehr hält, wird abgelehnt.
- Replay liest diese festgeschriebenen Fakten zurück und rekonstruiert daraus
  den Workflow-Zustand, statt externe Arbeit erneut auszuführen.

Diese Trennung ist das zentrale Denkmodell:

- **Arbeit kann mehr als einmal zugestellt werden und mehr als einmal laufen.**
- **Die festgeschriebene Historie gilt genau einmal pro dauerhafter Kennung.**

## Lease-Ablauf und erneute Zustellung {#lease-expiry-and-redelivery}

Ein übernommener Task trägt einen Lease-Inhaber und einen Ablaufzeitpunkt. Fällt
der Worker aus, läuft die Lease ab. Was dann geschieht, hängt vom Task ab:

| Task | Wenn seine Lease abläuft |
| --- | --- |
| Workflow-Task | Der Server bietet ihn erneut an. Ein anderer Worker spielt die Historie erneut ab und macht weiter. Das verbraucht keine Wiederholungen. |
| Aktivität mit verbleibenden Versuchen | Der Server zeichnet `ActivityRetryScheduled` auf und plant nach dem Backoff einen neuen Versuch ein. |
| Aktivität ohne verbleibende Versuche | Der Server zeichnet `ActivityFailed` mit `failure_reason: lease_expired` auf. Der Workflow erhält den Fehlschlag, und der Lauf schlägt fehl, wenn der Workflow ihn nicht behandelt. |

Eine Aktivität hat
[standardmäßig einen Versuch](../polyglot/activity-options.md#default-attempts).
Ohne Wiederholungsrichtlinie schlägt sie also fehl, wenn ihr Worker verloren
geht. Meldet sich ein Worker ab, während er eine Aktivität hält, tritt dieselbe
Wirkung sofort ein, mit `failure_reason: worker_deregistered`.

:::note Server 3.73.0 und älter

Startet ein Worker mit derselben `worker_id` neu, läuft eine Aktivität, die er
dabei noch ausführte, erneut, unabhängig von ihrer Wiederholungsrichtlinie.

:::

:::note TypeScript-SDK vor 0.4.2

Aktualisieren Sie auf 0.4.2 oder neuer. Bis einschließlich 0.4.0 startet ein Worker eine
Aktivität noch einmal, wenn sie noch läuft, während er seinen Heartbeat sendet, also alle
10 Sekunden. Bis einschließlich 0.4.1 kann eine laufende Aktivität außerdem noch einmal
starten, nachdem ihr Worker mehr als 30 Sekunden lang keinen Kontakt zum Server hatte.

:::

Eine `worker_id` gehört zu genau einem laufenden Prozess. Zwei laufende Prozesse mit
derselben ID stören gegenseitig ihre Aktivitäten. Geben Sie deshalb jedem eine eigene.

Die erneute Zustellung eines Workflow-Tasks bedeutet nicht, dass der Server
vergessen hat, was festgeschrieben wurde. Sie bedeutet, dass der Server sich von
Unsicherheit beim Worker oder im Netzwerk erholt.

Wenn Sie Anzeichen doppelter Ausführung sehen, stellen Sie zwei Fragen getrennt:

1. Ist der externe Effekt mehr als einmal eingetreten?
2. Hat die Historie für dieselbe dauerhafte Kennung mehr als ein
   festgeschriebenes Ergebnis aufgezeichnet?

Ein idempotentes Aktivitätsdesign löst die erste Frage. Die zweite ist der
Vertrag des Servers.

## Standardansatzpunkte für Idempotenz {#default-idempotency-surfaces}

Diese Kennungen sind die stabilen Stellen zum Deduplizieren von Arbeit:

| Kennung | Was sie benennt | Typische Verwendung |
| --- | --- | --- |
| `workflow_id` | Eine Workflow-Instanz | Behandlung doppelter Starts und Identität auf Geschäftsebene; siehe [Workflow-ID](../defining-workflows/workflow-id.md) |
| `run_id` | Einen Lauf dieses Workflows | Auswahl eines Laufs für Describe, Historie, Export oder Diagnose |
| `request_id` von Signal und Update | Einen Client-Befehl | Ein Signal oder Update wiederholen, ohne es doppelt zuzustellen; siehe [Befehlsschlüssel](../polyglot/server-api-reference.md#command-keys) |
| `activity_execution_id` | Eine logische Aktivität über alle ihre Wiederholungen in einem Lauf | Der Standard-Idempotenzschlüssel für einen externen Effekt |
| `activity_attempt_id` | Einen Versuch dieser Aktivität | Korrelation, wenn ein entferntes System Versuche unterscheiden muss |
| `schedule_id` | Einen Zeitplan | Deduplizierung rund um Zeitplan-Zuständigkeit und Auslöser |

Verwenden Sie im Zweifel `activity_execution_id` als Idempotenzschlüssel für
eine externe Operation. Sie ändert sich, wenn Sie einen fehlgeschlagenen Lauf
per Redrive fortsetzen. Verwenden Sie daher einen Schlüssel aus Ihren eigenen
Daten, etwa eine Bestell-ID, wenn ein Redrive den Effekt nicht wiederholen darf.
Verwenden Sie `activity_attempt_id` nur, wenn das externe System jeden Versuch
unterscheiden muss.

### Aktivitätsidentität in jedem SDK {#service-activity-identity}

Jedes SDK gibt Aktivitätscode die Identität aus dem übernommenen Task. Behalten
Sie die Ausführungs-ID über Wiederholungen hinweg bei. Hat der Server ein Feld
weggelassen, meldet das SDK es als fehlend; ersetzen Sie es niemals durch eine
Task-, Versuchs- oder Sitzungs-ID. Diese Werte sind öffentliche Metadaten,
kein Nachweis einer Lease, und sie machen einen externen Effekt nicht zu einem
Exactly-once-Effekt. Nachgelagerte Systeme benötigen weiterhin idempotente
APIs, eigene Schlüssel für unterschiedliche Effekte und eine Möglichkeit,
Ergebnisse abzugleichen.

| SDK | Ausführungs-ID | Zugehöriger Workflow und Lauf | Leitfaden |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.WorkflowID`, `.RunID` | [Aktivitäten](../polyglot/go.md#activities) |
| PHP | `$context->activityExecutionId` | `$context->workflowId`, `$context->runId` | [Identität der logischen Aktivitätsausführung](../polyglot/php.md#activity-identity) |
| Python | `activity.context().info.activity_execution_id` | `.workflow_id`, `.run_id` | [Identität der logischen Aktivitätsausführung](../polyglot/python.md#activity-identity) |
| Rust | `ctx.activity_execution_id()` | `ctx.workflow_id()`, `ctx.run_id()` | [Stabile Aktivitätsidentität](../polyglot/rust.md#activity-identity) |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.workflowId`, `ctx.info.runId` | [Aktivitäten](../polyglot/typescript.md#activities) |

Das TypeScript-SDK stellt außerdem `ctx.info.idempotencyKey` bereit, das über
Wiederholungen hinweg gleich bleibt und bei einer lokalen Aktivität `null` ist.
Jedes Beispiel übergibt die Ausführungs-ID als Idempotenzschlüssel an eine
Zahlungs-API.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payments

import (
	"context"
	"errors"

	"go.durable-workflow.com/sdk/worker"
)

type Charge struct {
	OrderID string
	Amount  int64
}

type Gateway interface {
	Charge(ctx context.Context, charge Charge, idempotencyKey string) (string, error)
}

func chargeCard(gateway Gateway) func(context.Context, Charge) (string, error) {
	return func(ctx context.Context, charge Charge) (string, error) {
		info, ok := worker.ActivityInfoFromContext(ctx)
		if !ok || info.ExecutionID == "" {
			return "", errors.New("activity execution ID is missing")
		}
		return gateway.Charge(ctx, charge, info.ExecutionID)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class PaymentActivities
{
    public function __construct(private readonly PaymentGateway $gateway)
    {
    }

    #[Activity('payments.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        $key = $context->activityExecutionId
            ?? throw new \RuntimeException('activity execution ID is missing');

        return $this->gateway->charge($orderId, $amount, idempotencyKey: $key);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity

from .gateway import gateway


@activity.defn(name="payments.charge")
async def charge(order_id: str, amount: int) -> str:
    key = activity.context().info.activity_execution_id
    if key is None:
        raise RuntimeError("activity execution ID is missing")
    return await gateway.charge(order_id, amount, idempotency_key=key)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityError, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "payments.charge",
        |ctx, (order_id, amount): (String, u64)| async move {
            let key = ctx.activity_execution_id().ok_or_else(|| {
                ActivityError::new("MissingActivityIdentity", "activity execution ID is missing")
                    .non_retryable(true)
            })?;
            crate::gateway::charge(&order_id, amount, key).await
        },
    );
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

declare function chargeGateway(orderId: string, amount: number, idempotencyKey: string): Promise<string>;

export const charge = defineActivity<[orderId: string, amount: number], string>('payments.charge');

export const chargeActivity = implementActivity(charge, async (ctx, orderId, amount) => {
  return chargeGateway(orderId, amount, ctx.info.activityExecutionId);
});
```

</TabItem>
</Tabs>

## Was Entwickler idempotent machen müssen {#what-developers-must-make-idempotent}

Sie müssen das Workflow-Replay **nicht** idempotent machen. Das SDK behandelt
Replay, indem es den Zustand aus der festgeschriebenen Historie rekonstruiert.

Sie **müssen** externe Effekte gefahrlos wiederholbar machen, darunter:

- Zahlungs- oder Abrechnungsaufrufe
- E-Mails, SMS und Webhooks
- Schreibvorgänge in eine andere Datenbank oder einen anderen Dienst
- das Erstellen oder Hochladen von Dateien
- jeden Befehl, der Zustand außerhalb der Workflow-Historie erzeugt oder
  ändert

Gängige Ansätze:

- Übergeben Sie der entfernten API einen Idempotenzschlüssel.
- Schreiben Sie auf ein vom Workflow benanntes Ziel, etwa einen bekannten
  Objektschlüssel.
- Verwenden Sie ein Upsert oder eine Transaktion, die über eine dauerhafte
  Kennung geschlüsselt ist.
- Machen Sie die Aktion von Natur aus wiederholbar, sodass der zweite Aufruf
  nichts ändert.

## Hinweise für Betreiber {#operator-guidance}

Bei der Diagnose eines Laufs in Waterline, der CLI oder den Server-Logs gilt:

- Betrachten Sie einen wiederholten Aktivitätsversuch nach Lease-Ablauf als
  erwartet, wenn die Wiederholungsrichtlinie ihn erlaubt und solange das
  aufgezeichnete Aktivitätsergebnis nichts anderes zeigt.
- Betrachten Sie ein `ActivityFailed` mit `failure_reason: lease_expired` als
  verlorenen Worker, und prüfen Sie, ob der externe Effekt eingetreten ist.
- Betrachten Sie einen abgelehnten verspäteten Abschluss oder Fehlschlag als
  einen vom Server aufgelösten Wettlauf, nicht als Beweis, dass der entfernte
  Effekt nie eingetreten ist.
- Betrachten Sie das Replay eines Workflow-Tasks als Wiederherstellung, nicht
  als Wiederholung auf Workflow-Ebene.
- Betrachten Sie fehlende kompatible Worker, hängende Leases oder wiederholte
  Reparaturen als betriebliche Signale, die Sie untersuchen sollten, nicht als
  Grund zu erwarten, dass der Workflow Seiteneffekte erneut ausführt.

Die wichtigste Unterscheidung ist die zwischen **Transportunsicherheit** und
**dauerhaftem Ergebnis**. Der Server meldet beides, sodass Sie sie
auseinanderhalten können.

## Verwandte Leitfäden {#related-guides}

- [Überblick](./overview.md) führt in die Trennung zwischen Workflows und
  Aktivitäten ein.
- [Workflow-Einschränkungen](./workflow-constraints.md) behandelt die Regeln
  für deterministischen Code.
- [Aktivitäts-Einschränkungen](./activity-constraints.md) behandelt die
  Sicherheit von Seiteneffekten und Idempotenztechniken.
- [Fehler und Wiederherstellung](../failures-and-recovery.md) behandelt
  Wiederholungen, die Durchsetzung von Timeouts und Reparatur.
- [Ausführungsmodell für Aktivitäten](../features/activity-execution-model.md)
  erklärt, wie Aktivitäten aus der Queue, lokale Aktivitäten,
  Worker-Sitzungen und Sticky Execution zusammenspielen.
- [Lokale Aktivitäten](../features/local-activities.md) erklärt Versuche
  lokaler Aktivitäten, Heartbeats von Workflow-Tasks, Wiederholungen und Cold
  Replay.
- [Sticky Execution](../features/sticky-execution.md) erklärt Sticky-Replay-Caches
  und warum Cold Replay die Rückfallebene für Korrektheit bleibt.
