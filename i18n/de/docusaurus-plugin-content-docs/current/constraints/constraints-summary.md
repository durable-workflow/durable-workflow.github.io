---
sidebar_position: 4
description: Was Workflow- und Aktivitätscode tun darf, in einer Tabelle.
---

# Übersicht der Einschränkungen {#constraints-summary}

| Einschränkung | Workflow-Code | Aktivitätscode |
| --- | --- | --- |
| Netzwerk-, Datei- und Datenbank-Ein-/Ausgabe | Nicht erlaubt | Erlaubt |
| Veränderlicher globaler oder statischer Zustand | Nicht erlaubt | Erlaubt |
| Zufallszahlen und neue UUIDs | Nur über die Replay-sicheren Hilfsfunktionen des SDK oder einen Seiteneffekt | Erlaubt |
| Lesen der Systemuhr | Nur über die Replay-sichere Uhr des SDK, sofern es eine hat | Erlaubt |
| Den Thread schlafen legen oder die Event-Loop blockieren | Nicht erlaubt; verwenden Sie einen dauerhaften Timer | Erlaubt, innerhalb der Timeouts der Aktivität |
| Threads, Goroutinen oder nicht erwartete Tasks starten | Nicht erlaubt; verwenden Sie die Parallel- und Auswahl-Hilfsfunktionen des SDK | Erlaubt |
| Logging | Über den Replay-bewussten Logger des SDK, sofern es einen hat | Erlaubt |
| Externe Seiteneffekte | In Aktivitäten verlagern | Erlaubt, wenn gefahrlos wiederholbar |

Workflow-Code muss deterministisch sein, weil das SDK den Zustand eines
Workflows durch erneutes Abspielen seiner Historie rekonstruiert: Es führt die
Workflow-Funktion erneut aus, nicht ihre Aktivitäten. Macht die Funktion beim
Replay andere dauerhafte Aufrufe, kann das SDK sie nicht der aufgezeichneten
Historie zuordnen, und der Workflow-Task schlägt fehl. Die Workflow-Funktion
muss nicht idempotent sein; Determinismus ist die Anforderung für Replay.

Aktivitäten müssen idempotent sein, weil dieselbe Aktivität mehr als einmal
laufen kann. Wenn ein Versuch fehlschlägt, einen Timeout überschreitet oder
seinen Worker verliert, startet der Server einen weiteren, sofern die
[Wiederholungsrichtlinie](../polyglot/activity-options.md#default-attempts) das
erlaubt. Das ist normales Verhalten, kein Fehler. Wenn Sie die Aktivität oder ihr externes Ziel gefahrlos
wiederholbar machen, mit einem Idempotenzschlüssel, einem vom Workflow
benannten Ziel oder einer gefahrlos wiederholbaren Operation, erzeugt ein
zweiter Durchlauf keinen zweiten Effekt.

Die Replay-sicheren Hilfsfunktionen jedes SDK beschreibt
[Workflow-Einschränkungen](./workflow-constraints.md), Beispiele, die die beiden
Eigenschaften trennen, finden Sie unter
[Idempotente und deterministische Workflows](/docs/constraints/idempotent-vs-deterministic/),
und den Vertrag hinter diesen Begriffen beschreibt
[Ausführungsgarantien und Idempotenz](./execution-guarantees.md).
