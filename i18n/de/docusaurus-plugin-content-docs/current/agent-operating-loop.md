---
sidebar_position: 9.1
title: Durable Workflow mit einem Coding-Agenten verwenden
description: Geben Sie einem Coding-Agenten die Dokumentation, einen lokalen Server und den Befehl dw, damit er Workflows selbst schreiben, ausführen, debuggen und reparieren kann.
tags:
  - ai
  - agents
  - operations
keywords:
  - Durable Workflow Agent
  - KI-Workflow-Debugging
  - llms.txt
  - dw JSON-Ausgabe
---

# Durable Workflow mit einem Coding-Agenten verwenden {#agent-operating-loop}

Ein Coding-Agent kann Workflows selbst schreiben, starten und reparieren. Er
braucht drei Dinge: die Dokumentation, einen Server und den Befehl `dw`. Ein
Plugin müssen Sie nicht installieren.

## Einrichten {#prompt-shape}

1. [Installieren Sie `dw`](./polyglot/cli.mdx#install) auf dem Rechner, auf dem
   der Agent arbeitet.
2. Nehmen Sie Folgendes in die Anweisungen des Agenten auf, zum Beispiel in
   `AGENTS.md` oder `CLAUDE.md`:

   ```text
   This project uses Durable Workflow.
   Documentation: https://durable-workflow.com/llms.txt lists all pages,
   https://durable-workflow.com/llms-full.txt has them in one file.

   - Start a local Server with `dw server:start-dev`. Connect `dw` to it once:
     `dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default`
   - Use `dw` with --output=json. Don't parse its tables or the web page.
   - Workflow code must do the same on every replay. Network calls, files, random
     values and the time belong in activities.
   - Give every start a --workflow-id, so that a second try can't start a second run.
   - When a workflow is stuck, run `dw debug workflow <workflow-id> --output=json`
     before you change or repair anything.
   - After a change, run the workflow again with a new --workflow-id, and check its
     status and history.
   ```

Der Server von `dw server:start-dev` ist nur von diesem Rechner aus erreichbar.
Wenn Sie ihn dort auch selbst verwenden, geben Sie dem Agenten mit
`--data-dir=./agent-data --port=8081` einen eigenen. Derselbe
Port gehört dann in die Zeile mit `dw env:set`. Ihre Aktivitäten tun aber auch hier, was
sie überall tun. Lassen Sie den Agenten deshalb Testkonten verwenden.

## Auf einem echten Server arbeiten lassen {#2-discover-the-local-workflow-surface}

Geben Sie dem Agenten ein eigenes Token mit der kleinsten Rolle, die genügt:

| Rolle | Der Agent kann |
| --- | --- |
| `viewer` | Workflows, Historie und Queues ansehen |
| `operator` | Außerdem Workflows starten, abbrechen und reparieren und ihnen Signale senden |

`dw doctor --output=json` zeigt, ob Adresse, Token und Versionen passen.
Argumente, Ergebnisse und Fehlermeldungen können personenbezogene Daten
enthalten, und der Agent kann sie lesen.

## Was er verwendet {#4-run-through-structured-handles}

| Aufgabe | Befehl |
| --- | --- |
| Einen Workflow starten | `dw workflow:start --type=order --task-queue=orders --workflow-id=order-1042 --output=json` |
| Seinen Status und sein Ergebnis ansehen | `dw workflow:describe order-1042 --output=json` |
| Einem wartenden Workflow antworten | `dw workflow:signal order-1042 approve --output=json` |
| Herausfinden, warum er hängt | `dw debug workflow order-1042 --output=json` |
| Jeden Schritt ansehen | `dw workflow:history order-1042 --output=json` |
| Prüfen, ob Worker da sind | `dw task-queue:describe orders --output=json` |
| Einen blockierten Schritt erneut versuchen, nachdem der Code korrigiert ist | `dw workflow:repair order-1042 --output=json` |

Alle Befehle haben feste [Exit-Codes](./polyglot/cli.mdx#exit-codes). Die
[HTTP-API](./polyglot/server-api-reference.md) kann dasselbe.

## Wenn der Agent ein Problem meldet {#6-report-with-contracts}

Verlangen Sie Fakten, die Sie prüfen können: Workflow-ID und Lauf-ID, den
Status, den letzten Fehler, ob ein Worker auf der Queue lauscht, die Versionen
von Server und SDK und was der Agent geändert hat. Mit den IDs finden Sie
denselben Lauf in [Waterline](./monitoring.md#built-in-waterline).

## Eigene Werkzeuge für Agenten bauen {#mcp-tool-design}

Wenn Sie Durable Workflow in Werkzeuge für einen Agenten verpacken, zum Beispiel
in einem MCP-Server:

- Trennen Sie Ansehen und Ändern, mit getrennten Werkzeugen und getrennten
  Tokens.
- Geben Sie IDs und Status so zurück, wie der Server sie nennt.
- Begrenzen Sie, wie viel Historie ein Werkzeug zurückgibt.
- Schreiben Sie nie ein Token in eine Beschreibung oder ein Ergebnis.

Wie Sie einen Agenten **als** Workflow ausführen, damit er einen Absturz
zwischen zwei Runden übersteht, zeigen die
[Workflow-Muster](./workflow-patterns.md).
