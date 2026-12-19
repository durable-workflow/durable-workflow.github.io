---
sidebar_position: 9.3
title: Vertrag für Agentenwerkzeuge
description: Server-HTTP-API, dw-CLI-JSON, Serverdiagnosen, Waterline-Exporte und SDK-Fixtures bilden einen gemeinsamen, maschinell bedienbaren Vertrag für Durable Workflow.
tags:
  - ai
  - agents
  - operations
keywords:
  - Durable Workflow Agentenwerkzeuge
  - KI-Werkzeugvertrag
  - Workflow-Diagnose für Agenten
  - maschinenlesbare Workflow-Operationen
---

# Vertrag für Agentenwerkzeuge {#agent-tooling-contract}

Durable Workflow macht KI-gestützten Betrieb überschaubar, indem es Serverfakten über stabile Verträge bereitstellt. Ein Werkzeug sollte den Workflow-Zustand weder aus HTML ableiten noch Logs als maßgebliche Quelle auswerten oder erraten, welches SDK-Verhalten einem CLI-Befehl entspricht. Es sollte die Dokumentationsversion lesen, den Server ermitteln, dokumentierte Operationen aufrufen und benannte Fakten melden.

Diese Seite definiert die Vertragsform, die Agenten, Skripte, SDKs und darauf aufbauende Werkzeuge einhalten sollten.

## Vertragsebenen {#contract-layers}

| Ebene | Stabiler Zugriffspunkt | Vertragserwartung |
| --- | --- | --- |
| Dokumentationsabruf | Kanonische `llms.txt` und `llms-full.txt` folgen der stabilen 2.0-Dokumentation. `llms-2.0.txt` und `llms-full-2.0.txt` sind gebundene Aliasse derselben Versionslinie. | Für 2.0-Produktarbeit kanonische URLs verwenden. `-1.x.txt` binden, wenn eine URL die archivierte 1.x-Linie nennen muss, oder `-2.0.txt`, wenn ein Verbraucher eine explizite Hauptversions-URL braucht. |
| Serverermittlung | `GET /api/cluster/info`, `dw server:info --output=json`, `dw doctor --output=json` | Version, Protokoll- und Fähigkeitsmanifeste, Authentifizierung und Client-Kompatibilität sind benannte Felder. |
| Workflow-Operationen | Control-Plane-Routen des Servers; `dw`-JSON-Befehle; SDK-Clients für Go, PHP, Python, Rust und TypeScript | Jeder Client meldet Workflow-ID, Ausführungs-ID, Namespace, Aufgabenwarteschlange, Befehlsstatus und benannte Fehlerfelder, ohne eine Oberfläche auszulesen. |
| Diagnose | `dw debug workflow --output=json`, `dw workflow:history --output=json`, `dw task-queue:describe --output=json` | Fakten zu hängenden Ausführungen, Verlauf, Aufgabenwarteschlangen, Workern und Kompatibilität sind maschinenlesbar und begrenzt. |
| Dauerhafte Nachweise | Detailansicht und Verlaufsexport einer ausgewählten Ausführung in Waterline | Replay, Wartezustände, Timer, Herkunft, Projektionsquelle, Integritätsprüfungen, dauerhafte Fehler und Handlungsfähigkeit für Bediener stammen aus typisiertem Zustand. |
| Sprachübergreifende Parität | Gemeinsame Anfrage-Fixtures und SDK-Tests | Gemeinsame Control-Plane-Operationen behalten über CLI und SDKs dieselbe Anfrageform. |

Jede Ebene sollte für sich nutzbar sein. Zusammen geben sie einem Agenten genug Kontext, um eine kleine Änderung vorzunehmen, sie nachzuweisen und das Ergebnis zu erklären.

## Werkzeuggestaltung {#mcp-tool-design}

Ein Werkzeug für Agenten auf Basis des Servers, etwa ein Wrapper-Skript oder die eigene Agentenintegration einer Anwendung, sollte Durable-Workflow-Begriffe direkt abbilden:

- Produktbegriffe wie Workflow, Ausführung, Aufgabenwarteschlange, Zeitplan, Verlauf, Fehler, Worker, Namespace und Kompatibilität verwenden.
- Stabile Bezeichner und benannte Statusfelder statt reiner Fließtext-Zusammenfassungen zurückgeben.
- Begrenzte Arrays und Vorschauen für Verlauf, Fehler und Nutzdaten liefern, damit ein Client sie prüfen kann, ohne eine unbegrenzte Spur herunterzuladen.
- Ermittlung von Mutation trennen. Ein Client sollte fragen können, was existiert und was er darf, bevor er einen Workflow startet oder steuert.
- Mutationen über die dokumentierten Serveroperationen wie `workflow:repair` leiten, damit ihre Ablehnungen strukturiert bleiben.
- Die engste passende Serverrolle verwenden: `viewer` zum Prüfen, `operator` für Befehle.
- Niemals geheime Werte, kundenspezifische Hostnamen oder kontospezifische Zugangsdaten in Werkzeugbeschreibungen oder Ergebnismetadaten aufnehmen.

Ergebnisse sollten dauerhafte Workflow-Fakten nennen, die ein Mensch über `dw`, Waterline oder ein SDK nachvollziehen kann.

## Befehls- und SDK-Parität {#command-and-sdk-parity}

Automatisierung sollte ohne semantische Abweichung zwischen Clients wechseln können:

| Operationsfamilie | Erforderliches Paritätssignal |
| --- | --- |
| start, signal, update, query, repair, cancel, terminate, archive | Anfragekörper von CLI und SDK entsprechen der dokumentierten Control-Plane-Form. |
| history, describe, list, result | Antworten bewahren stabile Bezeichner, Statusnamen, Zeitstempel und Fehlerfelder. |
| Aufgabenwarteschlangen und Worker | Kapazität, Leases, Slots, Kompatibilität und Worker-IDs bleiben strukturierte Fakten. |
| externe Ausführung | Eingabe- und Ergebnishüllen bleiben sprachneutral und tragen benannte Bridge-Ergebnisse. |

Bevorzugen Sie beim Hinzufügen eines CLI-Befehls oder einer SDK-Methode für eine Control-Plane-Aktion ein gemeinsames Fixture oder ein dokumentiertes JSON-Beispiel, gegen das ein anderer Client prüfen kann. Menschenfreundliche Tabellen dürfen existieren, aber JSON oder JSONL ist der Automatisierungsvertrag.

## Form eines Diagnoseberichts {#diagnosis-report-shape}

Wenn ein Werkzeug eine fehlgeschlagene oder hängende Ausführung erklärt, sollte der Bericht enthalten:

- Dokumentationsversion und verwendete Quellseite
- Serverversion
- aufgerufener Befehl oder aufgerufene SDK-Methode
- Workflow-ID, Ausführungs-ID, Namespace und Aufgabenwarteschlange
- aktuellen Status und Zusammenfassung des letzten dauerhaften Fehlers
- Namen jüngster typisierter Verlaufsereignisse
- ausstehende Wartezustände, Timer, Aufgaben oder externe Aktivitäts-Leases
- Kompatibilitätsfakten zu Workern und Aufgabenwarteschlangen, sofern verfügbar
- benannten Exit-Code, HTTP-Status, Validierungsfehler oder Blockierungsgrund
- ob eine Reparatur angefordert wurde und ob sie ausgelöst, abgelehnt oder nicht nötig war

Diese Form hält Berichte über Serverbereitstellungen und alle SDKs hinweg übertragbar.

## Diagnostizieren und reparieren {#root-cause-and-remediation}

Verwenden Sie den JSON-Vertrag der `dw`-CLI und die Control-Plane-Routen des Servers, um eine Ausführung zu prüfen und zu reparieren:

```bash
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw workflow:repair <workflow-id> --output=json
dw system:repair-status --output=json
dw system:repair-pass --output=json
```

Diese Befehle sind der unterstützte Vertrag für Prüfung, sichere Mutation, Diagnose und Reparaturautomatisierung. Diagnostizieren Sie vor einer Reparatur und lesen Sie danach Status und Verlauf der Ausführung erneut, um den erwarteten Übergang zu bestätigen.

## Leitplanken für Agenten {#guardrails-for-agents}

Erlauben Sie Agenten, Routine zu automatisieren, nicht das dauerhafte Modell zu umgehen:

- Workflow-Orchestrierung deterministisch halten.
- I/O, Zufall, externe API-Aufrufe und Zugangsdaten in Aktivitäten oder externe Handler legen.
- Für die Workflow-Steuerung Signale, Updates, Abfragen, Zeitpläne, Timer und Nachrichtenströme statt improvisierter Zustandstabellen verwenden.
- Den Waterline-Verlaufsexport als Nachweis behandeln, nicht als Mutations-API.
- Datenbanktabellen und interne Routen des Servers als Implementierungsdetails behandeln, sofern die öffentliche Dokumentation sie nicht ausdrücklich nennt.

Die Invariante bleibt für Menschen lesbar: Workflows zeichnen dauerhafte Entscheidungen auf, Aktivitäten erledigen fehleranfällige Arbeit, und Replay muss erklären können, was geschehen ist. Der Werkzeugvertrag gibt Agenten stabile Zugriffspunkte für alles Weitere.

## Verwandte Seiten {#related-pages}

- [KI-gestützte Entwicklung](./ai-assisted-development.md)
- [Arbeitszyklus für Agenten](./agent-operating-loop.md)
- [Client- und Worker-Fähigkeiten](./polyglot/cli-python-parity.md)
- [Server-HTTP-API-Referenz](./polyglot/server-api-reference.md)
- [Überwachung](./monitoring.md)
