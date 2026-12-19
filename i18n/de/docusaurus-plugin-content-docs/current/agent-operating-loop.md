---
sidebar_position: 9.1
title: Arbeitszyklus für Agenten
description: Ein Runbook, mit dem KI-Agenten Workflows auf einem Durable Workflow Server ermitteln, ändern, ausführen, diagnostizieren und reparieren.
tags:
  - ai
  - agents
  - operations
keywords:
  - Durable Workflow Agentenzyklus
  - KI-Workflow-Debugging
  - Waterline-Verlaufsexport
  - dw JSON-Ausgabe
---

# Arbeitszyklus für Agenten {#agent-operating-loop}

Agenten können Durable Workflow am leichtesten bedienen, wenn jeder Schritt einen stabilen Zugriffspunkt auf dem Server hat. Der folgende Zyklus beginnt mit derselben Invariante, die ein Mensch lernt, und nutzt dann maschinenlesbare Verträge für Ermittlung, Ausführung, Diagnose und Reparatur.

## 1. Die richtige Dokumentationslinie verwenden {#1-use-the-right-docs-line}

Verwenden Sie für stabile 2.0-Arbeit das kanonische Paket. Es folgt demselben unversionierten Standardpfad, den menschliche Leser auf der öffentlichen Website erreichen:

```text
https://durable-workflow.com/llms-full.txt
```

Verwenden Sie das versionsspezifische 2.0-Paket, wenn die URL selbst die aktuelle Hauptversion nennen muss:

```text
https://durable-workflow.com/llms-full-2.0.txt
```

Verwenden Sie die explizite 1.x-Bindung nur bei der Wartung einer 1.x-Anwendung:

```text
https://durable-workflow.com/llms-full-1.x.txt
```

## 2. Den Server ermitteln {#2-discover-the-local-workflow-surface}

Verbinden Sie sich zuerst mit einem Server. Für lokale Arbeit startet `dw server:start-dev` ohne weitere Einrichtung einen auf `127.0.0.1:8080`. Lesen Sie dann, was er anbietet:

```bash
dw doctor --output=json
dw server:info --output=json
dw workflow:list --output=json
dw task-queue:list --output=json
```

Diese Befehle liefern Serverversion, Protokoll- und Fähigkeitsmanifeste, Namespace-Kontext, Workflow-Sichtbarkeit und den Zustand der Aufgabenwarteschlangen. `GET /api/cluster/info` liefert dieselben Ermittlungsdaten über HTTP. Prüfen Sie in der [Fähigkeitsübersicht](./capabilities.md) das verwendete SDK, bevor Sie sich auf eine Funktion verlassen.

## 3. Die kleinste Änderung vornehmen {#3-make-the-smallest-change}

Wahren Sie beim Bearbeiten von Workflow-Code die dauerhafte Grenze:

- Orchestrierungsentscheidungen bleiben im Workflow-Code
- I/O, Zufall, Netzwerkaufrufe und externe Zugangsdaten gehören in Aktivitäten
- Signale, Updates, Abfragen, Timer und Nachrichtenströme statt improvisierter Tabellen oder Queue-Jobs verwenden
- wiederholte menschliche oder KI-Eingaben über Signale oder Updates, dauerhafte Ausgaben über [Workflow Streams](./polyglot/workflow-streams.md) führen

Diese Grenze zählt mehr als die Sprache. Die SDKs für Go, PHP, Python, Rust und TypeScript, `dw` und externe Worker beschreiben alle dieselben Control-Plane-Operationen.

Wenn keine Quelltextänderung nötig ist, kann der Schritt „Ändern“ eine ausdrückliche Betriebsentscheidung sein: Workflow-Typ und Aufgabenwarteschlange wählen, dem Start eine stabile `--workflow-id` geben, damit eine Wiederholung keine zweite Ausführung startet, oder die erwartete Signal- oder Update-Eingabe mit einer `--request-id` senden.

## 4. Über strukturierte Zugriffspunkte ausführen {#4-run-through-structured-handles}

Verwenden Sie den spezifischsten verfügbaren Zugriffspunkt:

| Aufgabe | Bevorzugter Zugriffspunkt |
| --- | --- |
| Einen Workflow starten oder steuern | `dw workflow:start`, `dw workflow:signal`, `dw workflow:update` oder der SDK-Client |
| Auf ein Ergebnis warten | `dw workflow:describe <id> --output=json`, `dw workflow:update --wait=completed` oder das SDK-Handle |
| Kompatibilität prüfen | `dw server:info --output=json` und `/api/cluster/info` |
| Zustand einer Warteschlange prüfen | `dw task-queue:describe <queue> --output=json` |
| Client- und Worker-Schnittstellen vergleichen | [Client- und Worker-Fähigkeiten](./polyglot/cli-python-parity.md) |
| Einen Worker in einer anderen Sprache implementieren | [Worker-Protokoll](./polyglot/worker-protocol.md) |
| Einen externen Handler implementieren | [Schnittstelle für externe Ausführung](./polyglot/external-execution.md) |

Bevorzugen Sie in Agentenzyklen JSON- oder JSONL-Ausgaben. Terminaltabellen sind für Menschen.

## 5. Vor der Reparatur diagnostizieren {#5-diagnose-before-repairing}

Sammeln Sie Fakten, bevor Sie Code ändern oder Befehle wiederholen:

```bash
dw doctor --output=json
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw task-queue:describe <queue> --output=json
```

`dw debug workflow` erfasst in einem Aufruf Ausführungszustand, ausstehende Workflow- und Aktivitätsaufgaben, Rückstau und Poller der Aufgabenwarteschlange, jüngste Fehler und Kompatibilitätsmetadaten. Ist Waterline auf dem Server aktiviert, ergänzt der Verlaufsexport der ausgewählten Ausführung Wartezustände, Timer, Herkunft, Metadaten zur Projektionsquelle und Integritätsprüfungen.

Mit diesen Fakten unterscheidet ein Agent einen Workflow-Fehler von einem nicht verfügbaren Worker, fehlenden Zugangsdaten, einem Ausfall der Aufgabenwarteschlange, einem inkompatiblen Client oder einer ausstehenden Bedieneraktion. Reparieren Sie nur, wenn die Fakten auf festhängenden Aufgabenzustand statt auf Code oder fehlende Eingaben hinweisen:

```bash
dw workflow:repair <workflow-id> --output=json
```

## 6. Mit Verträgen berichten {#6-report-with-contracts}

Agentenberichte sollten stabile Fakten nennen, keine Screenshots:

- verwendete Dokumentationsversion und LLM-Paket
- Serverversion aus `server:info` oder `/api/cluster/info`
- Workflow-ID, Ausführungs-ID, Namespace und Aufgabenwarteschlange
- aufgerufener Befehl oder aufgerufene SDK-Methode
- JSON-Status, Exit-Code oder benannter Fehlergrund
- ob eine Reparatur angefordert wurde und mit welchem Ergebnis
- jüngste typisierte Verlaufsereignisse und letzter dauerhafter Fehler

Diese Berichtsform ist für einen lokalen Entwicklungsserver und eine Produktionsbereitstellung gleich, unabhängig davon, welches SDK die Worker verwenden.

## 7. Die Änderung überprüfen {#7-published-proof}

Führen Sie nach einer Änderung oder Reparatur Ermittlung und Ausführungszugriffe erneut aus. Bestätigen Sie, dass sich Status und Verlauf der Ausführung wie erwartet bewegt haben, dass Worker und Aufgabenwarteschlangen gesund sind und dass der diagnostizierte Fehler verschwunden ist oder sich wie vorhergesagt verändert hat. Berichten Sie, was überprüft wurde, nicht nur, was versucht wurde.

## Verwandte Seiten {#related-pages}

- [KI-gestützte Entwicklung](./ai-assisted-development.md)
- [Vertrag für Agentenwerkzeuge](./agent-tooling-contract.md)
- [Eigenständiger Server](./polyglot/server.md)
- [CLI-Befehlsreferenz](./polyglot/cli-reference.md)
- [Worker-Protokoll](./polyglot/worker-protocol.md)
- [Schnittstelle für externe Ausführung](./polyglot/external-execution.md)
