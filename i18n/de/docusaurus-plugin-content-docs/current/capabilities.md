---
sidebar_position: 2
title: Fähigkeitsübersicht für 2.0
description: Kanäle im Dienstmodus, SDK-Mindeststände, Protokollverträge und Fähigkeitsübersicht von Durable Workflow 2.0 für Go, PHP, Python und Rust.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - Durable Workflow 2.0 Fähigkeiten
  - Go PHP Python Rust SDK
  - Go SDK Vorschau
  - Workflow-Engine Funktionsmatrix
  - genaue Funktionsmindeststände
---

# Fähigkeitsübersicht für Durable Workflow 2.0 {#durable-workflow-20-capability-index}

Dies ist die Fähigkeitsübersicht für die stabile Durable-Workflow-2.0-Versionslinie. Durable Workflow läuft im Dienstmodus: Ein selbst gehosteter Server verwaltet den dauerhaften Zustand, und Worker in jeder unterstützten Sprache verbinden sich über HTTP mit ihm.

## Unterstützte installierbare Kanäle {#supported-installable-channels}

Genaue Artefaktidentitäten gehören in Paketregistries und Veröffentlichungsmetadaten, nicht in diese Fähigkeitszusammenfassung.

| Schnittstelle | Unterstützter Kanal | Rolle in dieser Übersicht |
| --- | --- | --- |
| Server | 2.0 stabil | Selbst gehostete native Laufzeit für die v2-Control-Plane- und Worker-Protokolle. |
| CLI | 2.0 stabil | Maschinenlesbarer Operator- und Diagnoseclient. |
| Go-SDK | Vorschau `v0.33.1` | Dienstmodus-Client `go.durable-workflow.com/sdk` und Workflow-/Aktivitäts-Worker für einen selbst gehosteten nativen Server. Nicht für den Produktionseinsatz. Erfordert Go 1.26 oder 1.27. |
| PHP-SDK | 2.0 stabil | Client und Worker für den Dienstmodus, frameworkneutral, mit Bridges für Laravel und Symfony. |
| Python-SDK | 2.0 stabil | Client und Worker für den Dienstmodus. |
| Rust-SDK | 2.0 stabil | Client und Worker für den Dienstmodus. |
| Waterline | 2.0 stabil | Ab 3.52.1 in den Server integrierte Operatoroberfläche, standardmäßig deaktiviert. Das Dienst-Image `durableworkflow/waterline` ist abgekündigt und erhält Sicherheitskorrekturen bis 2027-06-30; siehe den [Migrationsleitfaden](/docs/waterline-migration/). |

PHP, Python und Rust sind die drei stabilen offiziellen SDK-Sprachen für den Dienstmodus. Sie teilen stabile Typnamen als Zeichenketten, ein dauerhaftes Befehls-/Historienmodell, Control-Plane-Version `2`, Worker-Protokollhauptversion `1` und die öffentliche Nutzdatenhülle. Rust ist ein Workflow-SDK: Es führt deterministischen Workflow-Code, Aktivitäten und Worker-Dienste aus und beschränkt sich nicht auf rohe Protokollaufrufe. Python verbindet Workflow-Programmierung mit Clientschnittstellen für Namespace, Zeitplan, Worker, Warteschlange, Historie, Reparatur und weitere Betriebsaufgaben.

Das Go-SDK `v0.33.1` ist eine Vorschau für Entwicklung und Evaluierung. Es verwendet dieselben Protokolle und dasselbe Nutzdatenformat, sodass ein Go-Worker Eingaben und Ergebnisse mit PHP-, Python- und Rust-Workern austauscht. Der [Leitfaden zum Go-SDK](/docs/polyglot/go/) beschreibt, was es heute unterstützt und was es noch nicht bietet; die folgenden Zeilen decken es nicht ab.
[Qualifizierung der Vorschau](https://github.com/durable-workflow/sdk-go/issues/1#issuecomment-7388055739).

Die folgenden Fähigkeitsnachweise gelten nur, wenn die gewählte Laufzeit den erforderlichen Vertrag ausweist.

PHP-SDK 2.3.2, Python-SDK 2.5.7 und Rust-SDK 3.5.0 verwenden standardmäßig Worker-Protokoll `1.20`. Standard-Worker benötigen einen Server, der `1.20` oder neuer innerhalb der Hauptversion `1` ausweist. Jedes SDK unterstützt außerdem die explizite Wahl von `1.19` für einen älteren kompatiblen Server. Kooperativer Abbruch erfordert `1.20` und die ausdrückliche Aktivierung dieser Fähigkeit. Laufzeitermittlung und veröffentlichte Metadaten des gewählten SDKs bestimmen die Kompatibilität. Siehe [Versionskompatibilität](/docs/compatibility/) und [Worker-Protokoll](/docs/polyglot/worker-protocol/).

## Bestehende eingebettete oder v1-Bereitstellungen {#existing-embedded-or-v1-deployments}

Die eingebettete Laravel-Bibliothek (`durable-workflow/workflow`) und Workflow v1 sind keine Kanäle des Dienstmodus, und diese Übersicht deckt sie nicht ab. Die Bibliothek ist eingefroren: Sie erhält Sicherheitskorrekturen, aber keine neuen Funktionen, und für bestehende Nutzer wird nichts entfernt. Um eine bestehende Anwendung in den Dienstmodus zu überführen, folgen Sie [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/). Die [Betriebsanleitung für eingebettet zu Server](/docs/polyglot/embedded-to-server/) behandelt die serverseitigen Schritte, einschließlich des Imports geeigneter eingebetteter Läufe.

## Fähigkeiten und SDK-Mindeststände {#capability-and-sdk-floors}

Jede Zeile beschreibt den Dienstmodus: Ein selbst gehosteter Server verwaltet die Laufzeit, und offizielle SDK-Worker führen den Workflow- und Aktivitätscode aus. Die SDK-Spalte hält Unterschiede bewusst fest. Ein leeres oder eingeschränktes SDK gilt nicht stillschweigend als gleichwertig.

| Fähigkeit | Aktueller 2.0-Vertrag und offizieller Mindeststand | Expliziter 2.0-Nachweis |
| --- | --- | --- |
| Workflows | Entfernte PHP-, Python- und Rust-Worker ermöglichen deterministische Workflows. | [PHP-SDK](/docs/polyglot/php/), [Python-SDK](/docs/polyglot/python/), [Rust-SDK](/docs/polyglot/rust/) |
| Aktivitäten und Dienste | Alle drei Dienstmodus-SDKs ermöglichen Aktivitäten. Rust-Workflows und -Aktivitäten laufen in offiziellen Worker-Diensten. Python und PHP bieten außerdem offizielle Steuerungs-/Dienstclients. | [Aktivitätsoptionen der SDKs](/docs/polyglot/activity-options/), [PHP-SDK](/docs/polyglot/php/), [Externe Ausführung](/docs/polyglot/external-execution/) |
| Namespace-übergreifende Service-Aufrufe | PHP SDK und Python SDK verfassen dauerhafte registrierte Service-Operationen mit Warten auf Abschluss oder nur Annahme und aufgezeichneten Ergebnissen. Der Ziel-Namespace im PHP-Dienstmodus verwendet derzeit die Array-Option `namespace`. Verfasste Rust-Aufrufe sind bis [sdk-rust #86](https://github.com/durable-workflow/sdk-rust/issues/86) nicht verfügbar. | [Gemeinsamer Katalog und SDK-Unterstützung](/docs/polyglot/service-operations/) |
| Signale | Dauerhafte asynchrone Mutation ist in den PHP-, Python- und Rust-Workflow-Schnittstellen auf ihren aktuellen Mindestständen verfügbar. | [Workflow-Signale](/docs/polyglot/workflow-signals/), [Python-SDK](/docs/polyglot/python/), [Rust-SDK](/docs/polyglot/rust/) |
| Abfragen | Schreibgeschützte Replay-Abfragen werden unterstützt. PHP, Python und Rust stellen Abfragehandler/-clients bereit. Rust-Abfrageaufgaben mit Replay erfordern Worker-Protokoll `1.8` oder neuer. | [PHP-SDK](/docs/polyglot/php/), [Python-SDK](/docs/polyglot/python/), [Rust-SDK](/docs/polyglot/rust/) |
| Updates | PHP, Python und Rust stellen Update-Schnittstellen für Clients und Worker-Handler bereit. Deklarierte Python-Validatoren verwenden synchrone Validierung vor der Annahme, wenn die Serverermittlung genau diesen Vertrag ausweist: Die Annahme erfolgt nach der Freigabe. Ablehnung, Worker-Verlust, Timeout und durch Fencing zurückgewiesener Abschluss schlagen explizit fehl. PHP und Rust ermöglichen keine Validatorprogrammierung und deklarieren keine Validatoren. | [Python-SDK](/docs/polyglot/python/), [Rust-SDK](/docs/polyglot/rust/#workflow-updates) |
| Timer | Von der Dienstlaufzeit gestützte dauerhafte Timer werden in PHP, Python und Rust per Replay rekonstruiert. | [Dauerangaben im PHP-SDK](/docs/polyglot/php/#durations), [Rust-SDK](/docs/polyglot/rust/) |
| Wiederholungen | Die dauerhafte Wiederholungsrichtlinie einer Aktivität wird mit dem Befehl aufgezeichnet. PHP, Python und Rust bieten auf den aktuellen Mindestständen Optionen für Aktivitätswiederholungen. | [Aktivitätsoptionen der SDKs](/docs/polyglot/activity-options/), [Python-SDK](/docs/polyglot/python/), [Rust-SDK](/docs/polyglot/rust/) |
| Timeouts | Dienstmodus-Laufzeiten im selbst gehosteten Server erzwingen die Timeout-Familien für Aktivitäten und Workflows. Rust umfasst Aktivitätsoptionen sowie Fristen für Workflow-Ausführung und Laufstart. | [Aktivitätsoptionen der SDKs](/docs/polyglot/activity-options/), [Rust-SDK](/docs/polyglot/rust/) |
| Untergeordnete Workflows | PHP, Python und Rust starten dauerhafte untergeordnete Workflows und warten auf sie. Die sprachübergreifende Typidentität ist eine stabile Zeichenkette. Nutzdaten untergeordneter Workflows verwenden die gemeinsame Hülle. | [Python-SDK](/docs/polyglot/python/), [Rust-SDK](/docs/polyglot/rust/) |
| Deterministische parallele Komposition | PHP `all()`/`parallel()`, verschachteltes List-Yield in Python und Rust `WorkflowContext::parallel()`/`join()` planen Aktivitäts-, untergeordnete Workflow-, Timer-, gemischte und verschachtelte Gruppen über gewöhnliche Befehle. Alle drei veröffentlichen gemeinsame Gruppenidentitäts-/Pfadmetadaten und stellen Ergebnisse in verschachtelter Eingabereihenfolge wieder her. | [Python-SDK](/docs/polyglot/python/#fan-out), [Rust-SDK](/docs/polyglot/rust/#deterministic-parallel-groups) |
| <span id="durable-first-completion-selection-capability">Dauerhafte Auswahl des ersten Abschlusses</span> | Die PHP-, Python- und Rust-Dienst-SDKs starten unabhängige Mitglieder für Aktivitäten, untergeordnete Workflows, Timer, Wartezustände auf externe Eingaben und verschachtelte Gruppen. Ein Gewinner wird mit stabiler Mitgliedsidentität gespeichert. Nichtgewinner laufen weiter und behalten Handles zum Warten/Abbrechen. | [PHP-SDK](/docs/polyglot/php/#first-completion-selection), [Python-SDK](/docs/polyglot/python/#first-completion-selection), [Rust-SDK](/docs/polyglot/rust/#durable-first-completion-selection) |
| Saga-Kompensation | PHP-Saga-Helfer, Python `WorkflowContext.saga()` und Rust `WorkflowContext::saga()` registrieren dauerhafte Kompensationen nach erfolgreichem Vorwärtsschritt und führen sie standardmäßig nacheinander in umgekehrter Reihenfolge aus. Python und Rust stoppen beim ersten Kompensationsfehler und erhalten auslösenden Fehler sowie Kompensationsfehler. PHP bietet zusätzlich explizit aktivierbare Richtlinien für parallele Ausführung und Fortsetzung bei Fehlern. | [Python-SDK](/docs/polyglot/python/#saga-compensation), [Rust-SDK](/docs/polyglot/rust/#saga-compensation) |
| Abbruch | PHP, Python und Rust im Dienstmodus unterstützen kooperative Abbruchanforderungen mit einer gemeinsamen Wurzelidentität, unveränderlicher Frist und begrenzter Bereinigung auf ausdrücklich aktivierten Workern. Sofortiger terminaler Abbruch bleibt mit Absicherung des ausgewählten Laufes und typisierten Ergebnissen verfügbar. | [Abbruch im Dienstmodus](/docs/polyglot/cancellation/), [Rust-SDK](/docs/polyglot/rust/) |
| Terminierung | Die Terminierung schließt einen Lauf sofort mit einem eigenen terminalen Ergebnis ab. Sie steht über die Laufzeiten des selbst gehosteten Servers, die CLI und die Steuerungsschnittstellen von PHP, Python und Rust zur Verfügung. | [Server-API](/docs/polyglot/server-api-reference/), [CLI-Referenz](/docs/polyglot/cli-reference/) |
| Seiteneffekte | PHP, Python und Rust zeichnen nichtdeterministische Werte genau einmal auf und dekodieren den aufgezeichneten Wert beim Replay. | [Python-SDK](/docs/polyglot/python/), [Rust-SDK](/docs/polyglot/rust/) |
| Workflow Streams | PHP, Python und Rust bieten typisierte Operationen für Auflisten, Beschreiben, offsetbasiertes Abonnieren/Wiederaufnehmen, Anhängen, Schließen und Fehler für serververwaltete laufbezogene Ausgabeströme. Alle drei ermöglichen Replay-sichere Ausgaben aus einer dauerhaften Befehlsidentität. Python löst externe Nutzdaten mit seinem konfigurierten Speichertreiber auf. PHP und Rust erhalten undurchsichtige Referenzen. | [Workflow Streams](/docs/polyglot/workflow-streams/), [genaue SDK-Matrix](/workflow-stream-capabilities.json), [Laufzeitszenarien](/platform-conformance/workflow-stream-runtime-scenarios.json) |
| Versionsmarker | PHP, Python und Rust bieten dauerhafte Versionsmarker für kompatible Codeweiterentwicklung. | [Build-ID-Rollout für Worker](/docs/polyglot/worker-build-id-rollout/), [Python-SDK](/docs/polyglot/python/), [Rust-SDK](/docs/polyglot/rust/) |
| Deterministisches Replay | PHP-, Python- und Rust-Workflow-Worker rekonstruieren Entscheidungen aus dauerhafter Historie und melden typisierten Nichtdeterminismus, statt externe Arbeit erneut auszuführen. | [Worker-Protokoll](/docs/polyglot/worker-protocol/), [Plattformkonformität](/docs/platform-conformance/), [Rust-SDK](/docs/polyglot/rust/) |
| Zeitpläne | Laufzeiten des selbst gehosteten Servers verwalten dauerhafte Zeitpläne. PHP, Python und die CLI bieten Zeitplanoperationen. Rust beansprucht keine API zur Zeitplanverwaltung. | [CLI-Referenz](/docs/polyglot/cli-reference/), [Python-SDK](/docs/polyglot/python/#schedules) |
| Namespaces | Dienstmodus-Laufzeiten sind auf Namespaces begrenzt. PHP-/Python-Clients und CLI verwalten Namespaces, soweit die ausgewählte Laufzeit diese Operation bereitstellt. Rust-Worker/-Clients sprechen einen Namespace an, beanspruchen auf dem aktuellen Mindeststand aber keine Namespace-Verwaltung. | [Namespace, Authentifizierung und Worker](/docs/polyglot/namespace-auth-workers/), [Server-API](/docs/polyglot/server-api-reference/) |
| Suchattribute | Laufzeiten des selbst gehosteten Servers indizieren typisierte Suchattribute. PHP und Python bieten Programmier- und Steuerungsschnittstellen; CLI und Operator-APIs bieten strukturierte Ermittlung und Filterung. | [Abfragesprache für die Sichtbarkeit](/docs/polyglot/visibility-query-language/), [Python-SDK](/docs/polyglot/python/#search-attributes) |
| Worker-Kompatibilität | SDKs registrieren Laufzeit, SDK-Version, Build-ID, unterstützte Typen, Protokollversion und Kapazität. Der Server veröffentlicht akzeptierte Versionen und Routinginformationen. | [Kompatibilität](/docs/compatibility/), [Worker-Kompatibilität und -Routing](/docs/polyglot/worker-compatibility-routing/) |
| Lokale Aktivitäten | In den PHP- und Python-Dienst-SDKs sowie im Rust-SDK 3.1.0 mit ausdrücklicher Worker-Aktivierung verfügbar. | [Unterstützungsmatrix für den Dienstmodus](/docs/polyglot/portable-worker-affinity/) |
| Worker-Sitzungen | In den PHP- und Python-Dienst-SDKs sowie im Rust-SDK 3.2.0 mit ausdrücklicher Worker-Aktivierung verfügbar. | [Unterstützungsmatrix für den Dienstmodus](/docs/polyglot/portable-worker-affinity/), [Python-SDK](/docs/polyglot/python/#worker-sessions) |
| Sticky-Ausführung | Im PHP-Dienst-SDK verfügbar. Python und Rust bieten ebenfalls optionale begrenzte Historiencaches mit ausdrücklicher Worker-Aktivierung. Jeder Worker muss korrektes kaltes Replay weiterhin unterstützen. | [Unterstützungsmatrix für den Dienstmodus](/docs/polyglot/portable-worker-affinity/) |
| Codec-Interoperabilität | PHP, Python und Rust verwenden die öffentliche Hülle `codec` + `blob` und ein festes rekursives Avro-Value-Schema. Benannte Zweige erhalten die Unterschiede zwischen Ganzzahlen und Doubles, Text und Bytes, booleschen Werten und Ganzzahlen sowie Listen und Maps. | [Avro-Value-Protokoll](/docs/polyglot/avro-value-protocol/), [Worker-Protokoll](/docs/polyglot/worker-protocol/), [Rust-SDK](/docs/polyglot/rust/) |
| Diagnose | Server, CLI, SDK-Clients und Waterline stellen Laufhistorie, Aufgaben- und Worker-Zustand sowie typisierte Fehler bereit. | [Überwachung](/docs/monitoring/), [CLI-Referenz](/docs/polyglot/cli-reference/), [Waterline-Operator-API](/docs/waterline-operator-api/) |
| Agentenwerkzeuge | Ermitteln -> Ändern -> Ausführen -> Diagnostizieren -> Reparieren ist über öffentliche Manifeste, Schemas, HTTP-Operationen, CLI-JSON, SDK-Clients, typisierte Historie/Diagnose und sichere Mutationen verfügbar. MCP ist eine optionale Schnittstelle und definiert nicht den gesamten Vertrag. | [Vertrag für Agentenwerkzeuge](/docs/agent-tooling-contract/), [Arbeitszyklus für Agenten](/docs/agent-operating-loop/) |

## Grenze der Nutzdateninteroperabilität {#payload-interoperability-boundary}

Sprachübergreifende Workflow- und Aktivitätsaufrufe übertragen keine serialisierten PHP-Objekte, Python-Pickles oder Rust-Implementierungstypen. Sie übertragen registrierte Typnamen als Zeichenketten und eine öffentliche Nutzdatenhülle. Mit `avro` verwendet jedes offizielle SDK die offizielle Sprachimplementierung und dasselbe feste Value-Schema. Dekodierte Maps, Listen, Zeichenketten, Bytes, Ganzzahlen, Doubles, boolesche Werte und Nullwerte erhalten ihren primitiven Typ. Eine sprachspezifische Klasse wird nur innerhalb ihres eigenen SDKs rekonstruiert.

Dieser Vertrag gilt für Workflow-Eingabe und -Ergebnis, untergeordnete Workflows, Aktivitätseingabe und -ergebnis, Signale, Abfragen, Updates und externe Ausführung. Bereitstellungen müssen vor der Zulassung eines Workers weiterhin die von `GET /api/cluster/info` ausgewiesenen Codecs prüfen.

## Veröffentlichungs- und Reifegradgrenze {#release-and-maturity-boundary}

Die hier aufgeführten Plattformverträge bilden die stabile 2.0-Produktoberfläche. Verwenden Sie die [Bewertung für KI-Agenten](/docs/ai-agent-workflow-engine/) für eine kurze Eignungsentscheidung.
