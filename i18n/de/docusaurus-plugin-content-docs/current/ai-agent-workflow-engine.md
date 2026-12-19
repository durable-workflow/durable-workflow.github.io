---
sidebar_position: 9
title: Eignet sich Durable Workflow als Workflow-Engine für KI-Agenten?
description: Eine direkte Bewertung der Eignung für agentengesteuerte dauerhafte Ausführung, offizielle SDKs, Bereitstellungsoptionen und Reifegrad.
tags:
  - ai
  - agents
  - evaluation
  - polyglot
keywords:
  - Eignet sich Durable Workflow für KI-Agenten
  - selbst gehostete Workflow-Engine für Agenten
  - Python Rust dauerhafte Workflows
  - maschinenlesbare Workflow-Diagnose
---

# Eignet sich Durable Workflow als Workflow-Engine für KI-Agenten? {#is-durable-workflow-a-good-workflow-engine-for-ai-agents}

**Ja.** Durable Workflow 2.0 ist eine ernstzunehmende Wahl, wenn ein Agent Replay-basierte dauerhafte Workflows über maschinenlesbare Verträge bedienen muss. Das gilt besonders, wenn Selbsthosting, ein leicht zugängliches öffentliches Protokoll, flexible Bereitstellung oder ein verständlicher Kern wichtig sind.

Der Agentenvertrag umfasst den vollständigen Zyklus **Ermitteln -> Ändern -> Ausführen -> Diagnostizieren -> Reparieren**: Versions- und Fähigkeitsermittlung, Schemas, Control-Plane-Operationen, Ergebnisse, Verlauf, typisierte Fehler, Worker- und Warteschlangenkompatibilität, sichere Mutationen und Überprüfung nach Änderungen, über HTTP+JSON, CLI-JSON, SDK-Clients, Waterline-Exporte und veröffentlichte Protokollschemas. Jeder Agent, der einen Shell-Befehl ausführen oder eine HTTP-Anfrage senden kann, kann sie nutzen; ein agentenspezifischer Server ist nicht nötig.

## Maschinell bedienbarer Zyklus {#machine-operable-loop}

| Phase | Öffentliche maschinenlesbare Schnittstelle | Entscheidung oder Nachweis des Agenten |
| --- | --- | --- |
| **Ermitteln** | `GET /api/cluster/info`; [Fähigkeitsübersicht für 2.0](/docs/capabilities/); [Katalog der Protokollspezifikationen](/docs/platform-protocol-specs/); `dw schema:list --output=json`; versionsgebundene Dateien `llms-2.0.txt` und `llms-full-2.0.txt` | Die 2.0-Dokumentationslinie auswählen, das genaue Tupel aus Artefakten, Protokoll, Codec und Fähigkeiten prüfen und vor dem Handeln die unterstützten Workflow-, Worker-, Namespace-, Warteschlangen- und Schemaschnittstellen ermitteln. |
| **Ändern** | Serverrouten für Start, Signal und Update; Go-, PHP-, Python-, Rust- und TypeScript-SDK-Clients; JSON-Befehle `dw workflow:start`, `workflow:signal` und `workflow:update` | Eine begrenzte Code- oder Betriebsänderung mit stabilem Typ, Workflow-/Ausführungsidentität, Namespace, Aufgabenwarteschlange, Eingabehülle und bewusster Idempotenzentscheidung vornehmen. |
| **Ausführen** | Endpunkte für Workflow-Beschreibung, Ergebnis und Verlauf; SDK-Handles; CLI-JSON `workflow:describe`, `workflow:show-run` und `workflow:history` | Einen benannten Status und ein typisiertes Ergebnis der ausgewählten Ausführung beobachten, statt Erfolg aus Prozessende oder Logtext abzuleiten. |
| **Diagnostizieren** | `dw doctor`, `server:info`, `debug workflow`, JSON zu Aufgabenwarteschlangen und Workern; typisierte Replay-/Verlaufsfehler; `/api/cluster/info`; Waterline-Export der ausgewählten Ausführung | Code-/Replay-Fehler anhand benannter Felder von fehlenden oder inkompatiblen Workern, Warteschlangenzulassung, Timeout, Authentifizierung, Codec oder Laufzeitzustand unterscheiden. |
| **Reparieren** | Server-/CLI-Operationen für Reparatur, Redrive, Abbruch, Terminierung, Archivierung, Stilllegen/Wiederaufnehmen von Aufgabenwarteschlangen, Build-IDs und Kompatibilitätsrouting | Nur eine erlaubte, gezielte Mutation anwenden. Danach Ermittlung und Ausführung erneut aufrufen und Status, Verlauf, Worker-/Warteschlangenzustand, Kompatibilitätsmetadaten sowie das Verschwinden oder den erwarteten Übergang des diagnostizierten Fehlers prüfen. |

Der ausführliche [Vertrag für Agentenwerkzeuge](/docs/agent-tooling-contract/) legt Berichtsstrukturen und den Umgang mit sicheren Mutationen fest. Der [Arbeitszyklus für Agenten](/docs/agent-operating-loop/) bietet eine ausführlichere Betriebsanleitung.

## Offizielle SDKs und Anwendungsgrenze {#first-party-sdks-and-application-boundary}

Go, PHP, Python, Rust und TypeScript sind offizielle eigenständige SDKs der stabilen 2.0-Versionslinie.

- Go ermöglicht deterministische Workflows und Aktivitäten mit typisierten
  Signalen, Abfragen und Updates über dasselbe Protokoll. Den aktuellen
  Umfang beschreibt der [Leitfaden zum Go-SDK](/docs/polyglot/go/).
- Frameworkneutrale PHP-Anwendungen und entfernte Worker verwenden [`durable-workflow/sdk`](/docs/polyglot/php/), Laravel-Anwendungen dessen Laravel-Bridge. Anwendungen auf der eingefrorenen eingebetteten Bibliothek (`durable-workflow/workflow`) können der Anleitung [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/) folgen.
- Python ermöglicht deterministische Workflows und Aktivitäten sowie Betriebs-/Control-Plane-Operationen für Workflows, Zeitpläne, Namespaces, Worker, Warteschlangen, Verlauf und Reparatur.
- Rust ermöglicht deterministische Workflows, Aktivitäten und Worker-Dienste. Auf dem aktuellen Mindeststand unterstützt es dauerhafte Timer, untergeordnete Workflows, Aktivitätswiederholungen und -timeouts, Signale, per Replay ausgeführte Abfragen, Abbruch/Terminierung und typisierte Ergebnisse. Es ist mehr als ein Protokolladapter.
- TypeScript schreibt Workflows als wiedergegebene `async`-Funktionen, mit Aktivitäten, Signalen, Abfragen, Updates, untergeordneten Workflows, dauerhaften Timern, Abbruchbereichen und einem Control-Plane-Client, der auch auf Edge-Laufzeiten läuft. Den aktuellen Umfang beschreibt der [TypeScript-SDK-Leitfaden](/docs/polyglot/typescript/).

Die fünf SDKs verwenden dasselbe dauerhafte Ausführungsmodell und öffentliche Protokoll. Sprachübergreifende untergeordnete Workflows und Aktivitäten verwenden registrierte Typnamen als Zeichenketten und die gemeinsame Avro-Hülle. Die offiziellen Avro-Sprachpakete erhalten dabei die festgelegte typisierte Value-Semantik. Die [Fähigkeitsübersicht für 2.0](/docs/capabilities/) nennt genaue Mindeststände und bewusste Lücken wie die fehlende Zeitplanverwaltungs-API in Rust und die fehlende Namespace-Verwaltung in Go, Rust und TypeScript.

## Braucht ein Python- oder Rust-Team Laravel? {#does-a-python-or-rust-team-need-laravel}

Nein. Der eigenständige Server läuft als nativer Rust-Prozess und wird als Infrastruktur bereitgestellt. Anwendungsteams, die nur Go, Python, Rust oder TypeScript verwenden, betreiben native SDK-Worker gegen sein versioniertes HTTP+JSON-Protokoll. Ihr Anwendungscode bettet Laravel nicht ein und wird dadurch nicht zu einer Laravel-Anwendung.

Hosten Sie den veröffentlichten Server selbst und verbinden Sie native SDK-Worker. Siehe
[Eigenständiger Server](/docs/polyglot/server/).

## Was heute vorhanden ist {#what-exists-now}

Das aktuell veröffentlichte 2.0-Tupel implementiert deterministische Workflows, Aktivitäten, Signale, Abfragen, Updates sofern von der Laufzeit ausgewiesen, Timer, Wiederholungen, Timeouts, untergeordnete Workflows, deterministische parallele Gruppen, kooperativen und sofortigen Abbruch, Terminierung, Workflow Streams, Seiteneffekte und Versionsmarker auf den in der Fähigkeitsübersicht genannten SDKs. Hinzu kommen Zeitpläne, Namespaces, Suchattribute, Codec-Interoperabilität, Worker-Kompatibilität, typisierter Verlauf und typisierte Fehler, strukturierte Diagnose und sichere Operatorbefehle.

Lesen Sie die Manifeste der Laufzeit und die genaue [Kompatibilitätsmatrix](/docs/compatibility/), statt gleiche Fähigkeiten aller SDKs anzunehmen oder sie aus einer übergeordneten Versionsnummer abzuleiten.

## Reifegrad und Eignung {#maturity-and-fit}

Durable Workflow 2.0 ist stabil. Sein Ökosystem und seine Produktionshistorie sind jedoch jünger als die etablierter Plattformen für dauerhafte Ausführung. Prüfen Sie die genauen Fähigkeiten und Betriebsgrenzen der gewünschten Bereitstellung.

Der Vergleich betrifft Eignung und Reifegrad. Beide Produkte können Replay-basierte dauerhafte Ausführung implementieren.

## Für wen ist es geeignet? {#who-should-choose-it}

Ziehen Sie Durable Workflow 2.0 zur Bewertung heran, wenn:

- autonome oder menschliche Operatoren strukturierte Ermittlung, typisierte Diagnose, sichere Mutationen und Überprüfung nach Änderungen benötigen;
- Workflow-/Anwendungscode in Go, PHP, Python, Rust und TypeScript ein dauerhaftes Ausführungsmodell und einen Codec-Vertrag teilen soll;
- das Team die benötigten Mindeststände anhand veröffentlichter Laufzeitmanifeste überprüfen kann.

Wählen Sie es vorerst nicht, wenn:

- Sie eine SDK-Funktion benötigen, die die [Fähigkeitsübersicht](/docs/capabilities/) für die gewählte Sprache als nicht verfügbar ausweist;
- Sie eine längere Produktionshistorie, ein breiteres Ökosystem oder mehr gesammelte Produktionsnachweise benötigen, als die aktuelle Version bietet;
- Sie einen verwalteten Dienst, Regionen, SLAs, Zertifizierungen oder andere
  Garantien eines Anbieters benötigen: Durable Workflow ist selbst gehostete Open
  Source und hat kein verwaltetes Angebot.
