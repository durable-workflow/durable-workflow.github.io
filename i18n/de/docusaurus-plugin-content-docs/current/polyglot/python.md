---
sidebar_position: 4
title: Python SDK
description: Installieren Sie das Python SDK, starten und testen Sie einen Worker, und lesen Sie, was anders ist als in den anderen Sprachen.
tags:
  - Python
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - Python SDK
  - durable_workflow Client
  - Python-Worker
  - asynchroner Workflow-Client
---

# Python SDK {#python-sdk}

Wenn Sie neu sind, arbeiten Sie zuerst den
[Schnellstart](/docs/quickstart/#choose-one-language) und [Ihren zweiten
Workflow](/docs/second-workflow/) durch, beide in Python. Diese Seite enthält
einen vollständigen Worker für einen echten Dienst und erklärt, was in Python
anders ist. Die [Dokumentation des Python
SDK](https://python.durable-workflow.com/) enthält den ganzen Leitfaden und alle
Klassen.

## Installieren {#install}

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

Das SDK braucht Python 3.10 oder neuer. Ohne die virtuelle Umgebung verweigert
`pip` auf aktuellen Debian- und Ubuntu-Systemen die Installation. Dort brauchen
Sie eventuell zuerst `sudo apt install python3-venv`.

## Verbinden und einen Worker starten {#worker}

`Client.from_env()` liest die Adresse, das Token und den Namespace aus den
[Umgebungsvariablen, die alle SDKs verwenden](./sdk-environment.md):

```python title="orders.py"
import asyncio
import sys

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order):
        return (
            yield ctx.schedule_activity(
                "orders.ship",
                [order],
                start_to_close_timeout=30,
                retry_policy=ActivityRetryPolicy(max_attempts=5, backoff_seconds=[2]),
            )
        )


@activity.defn(name="orders.ship")
def ship(order):
    return f"label for {order['order_id']}"


async def main():
    async with Client.from_env() as client:
        if sys.argv[1:] == ["start"]:
            handle = await client.start_workflow(
                workflow_type="orders.process",
                workflow_id="order-1042",
                task_queue="orders",
                input=[{"order_id": "order-1042"}],
            )
            print(await client.get_result(handle))
            return

        worker = Worker(
            client,
            task_queue="orders",
            workflows=[ProcessOrder],
            activities=[ship],
        )
        await worker.run()


if __name__ == "__main__":
    asyncio.run(main())
```

`python orders.py` startet den Worker, `python orders.py start` startet eine
Bestellung und wartet auf ihr Ergebnis.

- **Namen:** Es zählen `orders.process` und `orders.ship`. Sie können die
  Python-Klasse und die Python-Funktion umbenennen, und ein Worker in einer
  anderen Sprache kann dieselben Namen verwenden.
- **Wie viel gleichzeitig läuft:** standardmäßig zehn Workflow-Tasks und zehn
  Aktivitäten.
- **Beenden:** Bei SIGTERM oder Strg+C nimmt der Worker keine neuen Tasks mehr
  an und lässt den laufenden 30 Sekunden Zeit, fertig zu werden. Geben Sie Ihrem
  Container etwas mehr Zeit, bevor er zwangsweise beendet wird.

## Testen {#testing}

`WorkflowEnvironment` führt den Workflow direkt im Test aus, ohne Server. Timer
warten nicht:

```python title="test_orders.py"
from durable_workflow.testing import WorkflowEnvironment

from orders import ProcessOrder, ship


def test_ships_the_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.ship", ship)
    assert env.execute_workflow(ProcessOrder, {"order_id": "order-1"}) == "label for order-1"
```

Führen Sie den Test aus:

```bash
pip install pytest
python -m pytest test_orders.py
```

## Was in Python anders ist {#differences}

### `yield` vor jedem Schritt {#yield}

`run` ist eine gewöhnliche Methode mit `def`, nicht mit `async def`. Schreiben
Sie `yield` vor jeden Schritt, auch vor `ctx.sleep(…)` und `ctx.patched(…)`.
Wenn Sie eines vergessen, geht der Workflow nicht weiter, und der Fehler nennt
die Zeile. Steht in `run` aber gar kein `yield`, endet der Workflow, ohne seine
Schritte auszuführen, und Sie sehen keinen Fehler. Aktivitäten können `def` oder `async def` sein.

### Code, der einen Replay verträgt {#replay-safe-code}

Nach einem Neustart führt der Worker Ihren Workflow noch einmal von vorn aus,
mit den aufgezeichneten Ergebnissen. Dabei muss er dieselben Schritte in
derselben Reihenfolge machen. Schreiben Sie in einem Workflow:

| Statt | So |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()` |
| `random`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()` |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.sleep(…)` |
| `asyncio.gather()` | `yield ctx.parallel([…])` |
| `asyncio.wait()` für das erste Ergebnis | `yield ctx.select(…)` |
| einer Schleife über ein `set`, die Schritte startet | `sorted(…)` |
| HTTP, Dateien, einer Datenbank | eine Aktivität |

Bevor Sie die Schritte eines Workflows ändern, der offene Läufe hat, lesen Sie
[Einen Workflow ändern, während Läufe offen sind](../features/versioning.md).

### Aktivitäten, die blockieren {#blocking-code}

Eine Aktivität mit `def` läuft in einem eigenen Thread und kann deshalb
blockierende Bibliotheken verwenden. In einer Aktivität mit `async def` hält ein
blockierender Aufruf den ganzen Worker an, und auch seine Heartbeats.

### Ein Abbruch ist keine `Exception` {#cancellation}

`WorkflowCancelled` und `ActivityCancelled` werden von `except Exception` nicht
abgefangen, genau wie `asyncio.CancelledError`. Zum Aufräumen fangen Sie sie mit
ihrem Namen ab und lösen sie danach erneut aus.

### Code ohne `asyncio` {#sync-client}

In Django, Flask oder einem Skript starten Sie Workflows und senden Signale mit
`durable_workflow.sync.Client`. Seine Methoden brauchen kein `await`.
[Beispiel](https://python.durable-workflow.com/guides/client/#without-async)

## Mehr in der Dokumentation des Python SDK {#more}

| Sie möchten wissen | Seite |
| --- | --- |
| Mehrere Schritte gleichzeitig, der erste von zwei Schritten, Kind-Workflows | [Workflows](https://python.durable-workflow.com/guides/workflows/) |
| Wiederholungen, Fristen, Heartbeats und ein Schlüssel, damit nichts doppelt ausgeführt wird | [Activities](https://python.durable-workflow.com/guides/activities/) |
| Signale, Abfragen und Updates | [Messages](https://python.durable-workflow.com/guides/messages/) |
| Wie Sie aufräumen, wenn ein Lauf abgebrochen wird | [Cancellation](https://python.durable-workflow.com/guides/cancellation/) |
| Eigene Fehlertypen und was ein Client erhält | [Errors](https://python.durable-workflow.com/guides/errors/) |
| Wie Sie Läufe starten und finden, dazu Zeitpläne und Namespaces | [Client](https://python.durable-workflow.com/guides/client/) |
| Eigene Typen, große Werte, Verschlüsselung | [Values](https://python.durable-workflow.com/guides/values/) |
| Einstellungen eines Workers und Zustandsprüfungen | [Workers](https://python.durable-workflow.com/guides/workers/) |
| Wie Sie Signale und Zeitlimits testen und aufgezeichnete Läufe erneut abspielen | [Testing](https://python.durable-workflow.com/guides/testing/) |
| Protokolle, Metriken und Traces | [Observing](https://python.durable-workflow.com/guides/observing/) |

Was in jeder Sprache gleich funktioniert, etwa Signale, Timer und
Kind-Workflows, steht unter [Workflows
erstellen](../defining-workflows/workflows.md), mit Beispielen in Python.

## Die Sample App ausprobieren {#try-the-sample-app}

[`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django)
ist ein Django-Projekt. In einem Klon der Sample App:

```bash
scripts/dev python-django
```
