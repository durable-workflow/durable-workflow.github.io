---
sidebar_position: 1
description: Warum Workflow-Code deterministisch und Aktivitätscode idempotent sein muss und was der Durable Workflow Server auf jeder Seite dieser Grenze garantiert.
---

# Überblick {#overview}

Workflows und Aktivitäten liegen auf entgegengesetzten Seiten der dauerhaften
Grenze und unterliegen unterschiedlichen Einschränkungen. Workflow-Code wird
**erneut abgespielt**; Aktivitätscode wird **wiederholt**. Das sind
unterschiedliche Vorgänge, und die Regeln ergeben sich aus dieser Trennung. Sie
sind in jedem SDK gleich, weil sie aus dem Protokoll des Servers stammen, nicht
aus einer bestimmten Sprache.

Beginnen Sie mit [Idempotente und deterministische Workflows](/docs/constraints/idempotent-vs-deterministic/)
für einen direkten Vergleich und Beispiele, die zeigen, warum keine der beiden
Eigenschaften die andere voraussetzt.

- **Workflow-Code muss deterministisch sein.** Jeder Workflow-Task übergibt
  einem Worker die Historie des Laufs, und das SDK führt die Workflow-Funktion
  von Anfang an erneut gegen diese Historie aus. Das geschieht auf einem anderen
  Worker, nach einem Neustart, nach einer Bereitstellung und während der
  gesamten Dauer eines langlaufenden Workflows. Replay ruft die
  Workflow-Funktion auf, nicht die Aktivitäten; sie muss daher bei derselben
  Historie jedes Mal dieselben dauerhaften Aufrufe in derselben Reihenfolge
  ausführen. Lesen Sie im Workflow-Code weder die Uhr noch Zufallszahlen, Live-Caches
  oder das Netzwerk. Verwenden Sie stattdessen die Replay-sicheren
  Hilfsfunktionen des SDK, [Seiteneffekte](../features/side-effects.md) und
  Aktivitäten; siehe [Workflow-Einschränkungen](./workflow-constraints.md).

- **Aktivitätscode muss idempotent sein.** Dieselbe logische Aktivität kann mehr
  als einmal laufen. Ein Fehlschlag, ein Timeout oder ein verlorener Worker
  verbraucht einen Versuch, und der Server startet einen weiteren, sofern die
  [Wiederholungsrichtlinie](../polyglot/activity-options.md#default-attempts) das
  erlaubt. Das ist normales Verhalten, kein Fehler. Der Server zeichnet für jede Aktivität
  höchstens ein Ergebnis auf, aber ein Aktivitätsrumpf kann mehr als einmal
  starten, bevor der Server den maßgeblichen Bericht sieht. Verwenden Sie die
  Aktivitätsausführungs-ID als Idempotenzschlüssel, schreiben Sie auf ein vom
  Workflow benanntes Ziel oder verwenden Sie eine gefahrlos wiederholbare
  Operation; siehe [Aktivitäts-Einschränkungen](./activity-constraints.md).

- **Die Historie zeichnet Ergebnisse auf; Replay führt Seiteneffekte nicht
  erneut aus.** Der Server schreibt jeden dauerhaften Schritt, etwa eine
  abgeschlossene Aktivität, einen ausgelösten Timer, ein empfangenes Signal
  oder einen aufgezeichneten Seiteneffekt, als typisiertes Historienereignis.
  Replay liest diese Historie und gibt die aufgezeichneten Ergebnisse an die
  Workflow-Funktion zurück; es plant Aktivitäten, Timer oder Signale nicht
  erneut. Historienereignisse werden genau einmal aufgezeichnet, auch wenn der
  zugrunde liegende Transport Arbeit mehr als einmal zugestellt hat.

Zusammen ermöglichen Determinismus und Idempotenz, dass ein Workflow über
Bereitstellungen, Worker-Neustarts und Wiederholungen hinweg weiterläuft, ohne
seine Position zu verlieren und ohne seine externen Effekte zu duplizieren.

[Ausführungsgarantien und Idempotenz](./execution-guarantees.md) legt den
genauen Vertrag für Replay, erneute Zustellung, Lease-Ablauf und
Exactly-once-Historie fest. [Strukturelle Grenzen](./structural-limits.md)
listet die Größen- und Anzahlgrenzen auf, die der Server für jeden Lauf
durchsetzt.
