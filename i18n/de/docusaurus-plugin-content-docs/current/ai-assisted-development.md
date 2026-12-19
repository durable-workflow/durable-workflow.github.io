---
sidebar_position: 9
title: KI-gestützte Entwicklung
description: Coding-Agenten auf einen Durable Workflow Server, seine HTTP-API, dw-CLI-JSON, SDKs und Waterline ausrichten statt auf Screenshots und Vermutungen.
tags:
  - ai
  - agents
  - llms
keywords:
  - Durable Workflow KI-Dokumentation
  - llms.txt
  - KI-Coding-Assistenten
---

# KI-gestützte Entwicklung {#ai-assisted-development}

Ein Coding-Agent arbeitet am besten mit Durable Workflow, wenn er über dokumentierte, maschinenlesbare Schnittstellen mit einem [Durable Workflow Server](/docs/polyglot/server/) spricht: der HTTP-API des Servers, der JSON-Ausgabe der `dw`-CLI, den SDKs für Go, PHP, Python, Rust und TypeScript sowie Waterline. Dafür ist weder ein agentenspezifisches Plugin noch ein eigener Server nötig. Ein Agent, der einen Shell-Befehl ausführen oder eine HTTP-Anfrage senden kann, kann alles davon nutzen.

## Abrufschnittstellen {#retrieval-surfaces}

Verankern Sie den Agenten mit diesen LLM-Artefakten in der Dokumentation:

| Schnittstelle | URL | Verwendung |
| --- | --- | --- |
| kanonisches Manifest | `https://durable-workflow.com/llms.txt` | Stabiler 2.0-Dokumentationsindex. Folgt dem unversionierten Standardpfad der Dokumentation. |
| kanonisches Gesamtpaket | `https://durable-workflow.com/llms-full.txt` | Dokumentation in einer Datei, passend zum kanonischen Manifest. |
| v1-Manifest | `https://durable-workflow.com/llms-1.x.txt` | Versionsgebundenes 1.x-Archiv. |
| v1-Gesamtpaket | `https://durable-workflow.com/llms-full-1.x.txt` | Versionsgebundenes stabiles 1.x-Paket. |
| v2-Manifest | `https://durable-workflow.com/llms-2.0.txt` | Versionsgebundener 2.0-Index, gleichwertig mit dem kanonischen Manifest. |
| v2-Gesamtpaket | `https://durable-workflow.com/llms-full-2.0.txt` | Versionsgebundenes 2.0-Paket. |

Standard-Prompts für Agenten sollten für stabile 2.0-Arbeit `/llms.txt` oder `/llms-full.txt` abrufen. Binden Sie die `-1.x.txt`-URLs nur bei der Wartung einer 1.x-Anwendung.

## Dem Agenten einen Server geben {#give-the-agent-a-server}

Für lokale Arbeit startet `dw server:start-dev` den nativen Server mit eingebautem SQLite auf `127.0.0.1:8080`. Er braucht weder Docker noch eine separate Installation, legt den Standard-Namespace an und akzeptiert nur Loopback-Adressen. Ein Agent kann ihn also gefahrlos starten und wieder verwerfen. SDK-Worker der Anwendung laufen separat.

Für einen bereitgestellten Server speichern Sie ihn als `dw`-Umgebung und geben dem Agenten ein Token mit der engsten passenden Rolle: `viewer` zum Prüfen, `operator` zum Starten und Steuern von Workflows. Prüfen Sie dann die Verbindung:

```bash
dw doctor --output=json
dw server:info --output=json
```

`dw doctor` meldet die aufgelöste Verbindung, die Authentifizierung und die Kompatibilität zwischen Client und Server als benannte Felder. So kann der Agent ein Konfigurationsproblem von einem Workflow-Problem unterscheiden, bevor er etwas ändert.

## Betriebsschnittstellen {#operating-surfaces}

Agenten sollten diese Schnittstellen Screenshots oder Fließtext vorziehen:

- **Server-HTTP-API.** `GET /api/cluster/info` veröffentlicht Version, Protokollmanifeste und Fähigkeiten des Servers sowie den Vertrag für externe Ausführung. Die [Server-HTTP-API-Referenz](/docs/polyglot/server-api-reference/) beschreibt die Control-Plane-Routen.
- **`dw`-CLI.** Jeder Befehl akzeptiert `--output=json` und liefert [stabile Exit-Codes](/docs/polyglot/cli#exit-codes). Die [CLI-Referenz](/docs/polyglot/cli-reference/) listet sie auf.
- **SDK-Clients.** Die SDKs für Go, PHP, Python, Rust und TypeScript teilen die Control-Plane- und Worker-Verträge. [Client- und Worker-Fähigkeiten](/docs/polyglot/cli-python-parity/) zeigt, wo sich ihre Rollen unterscheiden.
- **Waterline.** Der Server kann Waterline, die Bedienoberfläche, ausliefern. Die Detailansicht einer ausgewählten Ausführung und der Verlaufsexport enthalten typisierte Verlaufsereignisse, Wartezustände, Timer, Herkunft, Integritätsprüfungen und dauerhafte Fehler. Nutzen Sie sie als Nachweis, nicht als Mutations-API.
- **Protokollschemas.** Der [Katalog der Protokollspezifikationen](/docs/platform-protocol-specs/) veröffentlicht die JSON-Schemas hinter diesen Schnittstellen.

Wenn ein Agent Workflow-Code ändert, verweisen Sie ihn für wiederholte menschliche oder KI-Eingaben auf Signale oder Updates und für dauerhafte Ausgaben auf [Workflow Streams](/docs/polyglot/workflow-streams/), jeweils über die öffentliche API des gewählten SDKs.

Der [Arbeitszyklus für Agenten](/docs/agent-operating-loop) macht aus diesen Schnittstellen ein wiederholbares Runbook zum Ermitteln, Ändern, Ausführen, Diagnostizieren und Reparieren. Der [Vertrag für Agentenwerkzeuge](/docs/agent-tooling-contract) legt fest, wie sie zusammenpassen.

## Zu sammelnde Fakten {#facts-to-collect}

Wenn ein Agent einen hängenden Workflow erklären soll, sammelt er zuerst diese Fakten:

1. `workflow_id` und `run_id`
2. aktuellen Status der Ausführung und Zusammenfassung des letzten Fehlers
3. jüngste typisierte Verlaufsereignisse
4. offene Wartezustände, Timer und ausstehende Aufgaben
5. Zustand von Workern und Aufgabenwarteschlangen
6. Serverversion und Dokumentationsversion, mit `2.0` für aktuelle Produktarbeit

`dw debug workflow <workflow-id> --output=json` erfasst die meisten davon in einem Aufruf. Diese Fakten reichen, um einen Workflow-Fehler von einem nicht verfügbaren Worker, fehlenden Zugangsdaten, einem Ausfall der Aufgabenwarteschlange, einem inkompatiblen Client oder einer ausstehenden Bedieneraktion zu unterscheiden.

## Prompt-Struktur {#prompt-shape}

Geben Sie Coding-Agenten klare Vorgaben und Zugriffspunkte:

```text
Use Durable Workflow docs from https://durable-workflow.com/llms-full.txt.
Work against the Durable Workflow Server configured in dw (run `dw doctor
--output=json` first), or start a local one with `dw server:start-dev`.
Use dw commands with --output=json, the Server HTTP API, and the SDK's
public client for discovery, starts, results, history, and repair.
Diagnose with `dw debug workflow` before repairing, and re-check status and
history afterwards. Never scrape Waterline or parse terminal tables.
```

Das Ziel ist einfach: Menschen lernen die Invariante aus Workflow, Aktivität und Replay, und Werkzeuge bedienen den Server über dokumentierte Verträge statt über abgeleitetes Verhalten.
