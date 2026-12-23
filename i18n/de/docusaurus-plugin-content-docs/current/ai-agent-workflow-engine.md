---
sidebar_position: 9
title: Eignet sich Durable Workflow als Workflow-Engine für KI-Agenten?
description: Was Durable Workflow für KI-Agenten leistet, die viele Runden brauchen, auf Menschen warten oder einen Absturz überstehen müssen, und wann Sie etwas anderes wählen sollten.
tags:
  - ai
  - agents
  - evaluation
  - polyglot
keywords:
  - Eignet sich Durable Workflow für KI-Agenten
  - Workflow-Engine für KI-Agenten
  - selbst gehostete Workflow-Engine für Agenten
  - dauerhafter KI-Agent
---

# Eignet sich Durable Workflow als Workflow-Engine für KI-Agenten? {#is-durable-workflow-a-good-workflow-engine-for-ai-agents}

**Ja, wenn Ihr Agent viele Schritte braucht und Sie alles selbst hosten
möchten.** Ein Agent, der innerhalb einer Anfrage antwortet, braucht es nicht.

## Welche Probleme es löst {#what-exists-now}

| Problem | Mit Durable Workflow |
| --- | --- |
| Der Agent bleibt in Runde 14 stehen, und alle Modellaufrufe davor sind verloren und bezahlt | Jede Antwort des Modells wird aufgezeichnet. Nach einem Absturz macht der Agent mit Runde 15 weiter |
| Ein Modell oder ein Werkzeug schlägt hin und wieder fehl | Jeder Aufruf hat eigene [Wiederholungen und Zeitlimits](./defining-workflows/activities.md#options) |
| Jemand muss einen Schritt freigeben | Der Agent wartet auf ein [Signal](./features/signals.md), Minuten oder Wochen lang, und kein Prozess muss dafür laufen |
| Der Benutzer schreibt, während der Agent arbeitet | [Nachrichtenströme](./features/message-streams.md) behalten die Reihenfolge bei, und nichts geht verloren |
| Der Benutzer möchte die Antwort sehen, während sie entsteht | [Workflow-Streams](./polyglot/workflow-streams.md) geben jeden Teil weiter. Im TypeScript SDK gibt es sie nicht |
| Niemand weiß, warum der Agent etwas getan hat | Jeder Schritt steht mit Eingabe und Ergebnis in der [Historie](./monitoring.md#built-in-waterline) |

Den Code finden Sie unter [KI-Agentenschleifen, die
weiterlaufen](./workflow-patterns.md#ai-agent-loop). Sie schreiben die Schleife
in Go, PHP, Python, Rust oder TypeScript und rufen das Modell mit der Bibliothek
auf, die Sie schon verwenden.

Ein Coding-Agent kann Ihre Workflows auch **bedienen**, siehe [Durable Workflow
mit einem Coding-Agenten verwenden](./agent-operating-loop.md).

## Wann Sie etwas anderes wählen sollten {#who-should-choose-it}

- **Sie möchten einen gehosteten Dienst.** Es gibt keine verwaltete Cloud und
  kein Service-Level-Agreement. Sie betreiben den Server selbst, als ein
  Programm mit einer Datenbank.
- **Sie brauchen ein Agenten-Framework.** Durable Workflow bringt keine Prompts,
  Modell-Clients oder Speicher für Agenten mit. Es führt die Schleife aus, die
  Sie schreiben, auch um ein Framework herum.
- **Sie brauchen viele fertige Integrationen oder lange Bewährung in
  Produktion.** Das Projekt ist jünger als andere. [Workflow-Engines im
  Vergleich](./comparing-workflow-engines.md) nennt sie.

## Ausprobieren {#try-it}

Der [Schnellstart](/docs/quickstart/) dauert ein paar Minuten und braucht weder
ein Konto noch einen API-Schlüssel.
