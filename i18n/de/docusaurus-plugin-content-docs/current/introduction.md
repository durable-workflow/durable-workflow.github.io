---
sidebar_position: 1
description: Was Durable Workflow ist, was Sie betreiben und wo Sie anfangen.
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - sprachübergreifende Workflow-Engine
  - Workflow-Engine für KI-Agenten
  - dauerhafte Orchestrierung
---

# Einführung {#introduction}

Manche Arbeit besteht aus mehreren Schritten und dauert länger als eine Anfrage.
Eine Zahlung geht durch, und der nächste Aufruf schlägt fehl. Eine Freigabe
braucht drei Tage. Ein Agent bleibt in Runde 14 stehen. Mittendrin kommt ein
Deployment.

Durable Workflow merkt sich, wie weit diese Arbeit gekommen ist. Sie schreiben
die Schritte als gewöhnlichen Code in Go, PHP, Python, Rust oder TypeScript. Ein
Server, den Sie selbst betreiben, zeichnet jeden abgeschlossenen Schritt auf.
Nach einem Absturz oder Neustart geht es deshalb an dieser Stelle weiter. Das
nennt man *dauerhafte Ausführung* (Durable Execution).

Neu hier? Führen Sie mit dem [Schnellstart](/docs/quickstart/) Ihren ersten
Workflow aus.

## Beginnen Sie bei Ihrem Problem {#start-from-your-problem}

- **Ihre Job-Queue wird unübersichtlich:** [Queues und Workflows im
  Vergleich](./queues-vs-workflows.md) zeigt, wann eine Queue genügt und wann
  nicht.
- **Sie haben ein konkretes Problem:** Die
  [Workflow-Muster](./workflow-patterns.md) enthalten Code für Freigaben,
  KI-Agenten, Statusspalten, Rollbacks und Serverless-Timeouts.
- **Sie suchen das passende Werkzeug:** [Workflow-Engines im
  Vergleich](./comparing-workflow-engines.md) behandelt Temporal, Airflow,
  Camunda und andere und sagt, wann Sie besser zu diesen greifen.
- **Sie möchten wissen, ob Ihre Sprache das kann:** Das steht unter [Was jedes
  SDK unterstützt](./capabilities.md).

## Was Sie betreiben {#self-hosted-server}

- **[Der Server](./polyglot/server.md).** Ein Programm mit einer Datenbank. Er
  zeichnet die Schritte auf, verwaltet die Timer und verteilt die Arbeit. Sie
  können eine Webseite einschalten, die jeden Workflow zeigt.
- **Ihre Worker.** Programme, die Sie mit einem SDK schreiben und ausführen, wo
  Sie möchten. Sie führen die Schritte aus und verbinden sich über HTTP mit dem
  Server.
- **Ihre Anwendung.** Sie startet Workflows und fragt deren Ergebnisse ab, mit
  demselben SDK.

Weitere Dienste gibt es nicht, und Sie brauchen kein Cloud-Konto. Was zwischen
den Teilen geschieht, zeigt die [Funktionsweise](./how-it-works.md).

## Wählen Sie Ihre Sprache {#choose-an-sdk}

[Go](./polyglot/go.md), [PHP](./polyglot/php.md),
[Python](./polyglot/python.md), [Rust](./polyglot/rust.md) oder
[TypeScript](./polyglot/typescript.md). Sie können sie mischen: Ein Workflow in
einer Sprache kann Aktivitäten in einer anderen aufrufen.

## Wann Sie es nicht brauchen {#do-you-need-a-workflow}

Lautet Ihre Aufgabe „fünf Jobs nacheinander ausführen und beim ersten Fehler
abbrechen“, erledigt eine Job-Queue das mit weniger Aufwand. Durable Workflow
ist für Arbeit gedacht, die auf Menschen oder andere Systeme wartet, länger
dauert, als ein Prozess lebt, oder nach einem Absturz an derselben Stelle
weitergehen muss.
