---
sidebar_position: 2
title: Bereitstellungsmodelle
description: Durable Workflow im Dienstmodus mit einem selbst betriebenen Server ausführen und erfahren, was sich ändert, wenn eine eingebettete Laravel-Bereitstellung dorthin wechselt.
tags:
  - deployment
  - server
  - laravel
  - polyglot
keywords:
  - Durable Workflow Bereitstellungsmodelle
  - Dienstmodus
  - Wechsel vom eingebetteten Modus
---

# Bereitstellungsmodelle {#deployment-modes}

Durable Workflow läuft im Dienstmodus: Anwendungen und Worker verbinden sich über SDKs mit einem [selbst betriebenen Server](/docs/polyglot/server/), der den dauerhaften Zustand verwaltet. Der Server enthält ab 3.52.1 Waterline, die Operatoroberfläche. Aktivieren Sie sie mit `DW_WATERLINE_ENABLED=true`.

Die eingebettete Laravel-Bibliothek (`durable-workflow/workflow`), bei der eine Laravel-Anwendung die Laufzeitumgebung direkt betrieb, ist eingefroren: Sie erhält Sicherheitskorrekturen, aber keine neuen Funktionen. Laravel-Teams, die eine bestehende Anwendung von Workflow v1 oder der eingebetteten Bibliothek umstellen, folgen [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/), einschließlich der veröffentlichten PHP-SDK-Brücke und ihres Laravel-Test-Fakes.

## Eine Laufzeitumgebung im Dienstmodus wählen {#choose-a-service-mode-runtime}

| Laufzeitumgebung | Betrieb des dauerhaften Zustands | Was Ihr Team betreibt | Einstieg |
| --- | --- | --- | --- |
| Selbst betriebener Server | Ihr Team übernimmt Bereitstellung, Absicherung, Skalierung, Sicherungen und Upgrades von Server und Speicher. | Server, Anwendungsclients und Go-, PHP-, Python-, Rust- oder TypeScript-Worker. Optional die in den Server integrierte Waterline-Oberfläche aktivieren. | [Selbst betriebener Server](/docs/polyglot/server/) |

## Was sich beim Wechsel einer eingebetteten Bereitstellung ändert {#same-durable-model-different-boundary}

Die eingebettete Bibliothek und der Dienstmodus verwenden denselben v2-Kern. Wechselt eine bestehende eingebettete Bereitstellung in den Dienstmodus, ändern sich die Grenzen, die Hosting, Authentifizierung und Transport darum bilden. Im Dienstmodus liegt derselbe Kern hinter HTTP+JSON-Steuerungs- und Worker-Schnittstellen. Es gibt keine Pflicht zu gRPC und keine zweite Engine.

| Bereich | Eingebetteter Modus | Dienstmodus | In beiden Modellen stabil |
| --- | --- | --- | --- |
| Dauerhaftes Workflow-Modell | Die Laravel-Anwendung betreibt das Paket direkt und speichert Workflow-Zustand in ihrer Laufzeitumgebung. | Ein selbst gehosteter Server verwaltet den Workflow-Zustand hinter der Service-API. | Workflow- und Laufkennungen, typisierte Historie, Befehlsergebnisse, Wiederholungsversuche, Reparatur und Historienexport folgen demselben v2-Vertrag. |
| Steuerung | Starts und Befehle kommen aus Anwendungscode oder lokalen Betriebswerkzeugen. | Starts und Befehle gehen über Server-API, CLI oder SDKs mit expliziter Authentifizierung und Protokollheadern. Frameworkunabhängige PHP-Clients verwenden `DurableWorkflow\Client` aus `durable-workflow/sdk`. | Regeln für doppelte Starts, Laufauswahl, Befehlskennungen und benannte Ergebnisse bleiben gleich. Folgebefehle gehen an die Laufzeitumgebung, die den Start angenommen hat. |
| Worker-Transport | Laravel-Queue-Worker führen Aufgaben innerhalb der Anwendung aus. | Worker registrieren sich, warten per Long Poll, senden Heartbeats und melden Ergebnisse über HTTP+JSON. Entfernte PHP-Worker verwenden `DurableWorkflow\Worker` aus `durable-workflow/sdk`. | Aufgaben-Leases, Kompatibilitätsmarker, Replay und die Wiederholungsrichtlinien von Aktivitäten bleiben gleich. |
| Standard-Aufgabenzustellung | Aufgaben gehen normalerweise innerhalb der Anwendung an die Laravel-Queue. | Externe Worker finden Aufgaben über HTTP-Polling. Betreiber eines selbst betriebenen Servers können diesen Standard explizit ändern. | Der Lebenszyklus bereit/geleast/Reparatur und das dauerhafte Aufgabenmodell bleiben gleich. |
| Workflow- und Aktivitätstypen | PHP-Aliasse können lokale Klassen der Anwendung auflösen. | Worker melden unterstützte Typkennungen bei der Registrierung. | Öffentliche Typkennungen bleiben stabil und sprachunabhängig. Vollqualifizierte PHP-Klassennamen oder gespiegelte PHP-Platzhaltertypen dürfen nicht zum öffentlichen Vertrag werden. |
| Betriebsoberfläche | Das eingebettete Waterline-Paket oder lokale Werkzeuge lesen den Anwendungszustand im Prozess. | Die in den Server integrierte Waterline-Oberfläche (3.52.1 und neuer) mit `DW_WATERLINE_ENABLED=true` aktivieren. | Suchattribute, Memos, Laufstatus, Warteschlangendiagnosen und Historienexport bleiben dauerhafte Fakten der zuständigen Laufzeitumgebung. Waterline führt Laufzeitumgebungen oder Namespaces nicht zusammen. |
| Authentifizierung und Mandantengrenze | Die Laravel-Anwendung bestimmt die Authentifizierung ihrer Routen und Sitzungen. | Namespace-Auswahl und Server-Tokens sind verbindliche API-Grenzen. | Namespace-Namen, Aufgabenwarteschlangen, Kompatibilitätsmarker und der feste Avro-Payload-Vertrag bleiben bei einer Umstellung stabil. |
| Erkennung der Laufzeitumgebung | Die Anwendung löst Dienste im Prozess oder über lokale Konfiguration auf. | Clients und Worker verwenden eine explizite entfernte Basis-URL. | Koppeln Sie die Modelle nicht an gemeinsame `APP_URL`- oder `APP_KEY`-Werte, localhost-Annahmen oder Erkennung im selben Container. |
| Migration | Bestehende eingebettete Läufe bleiben dort, wo sie gestartet wurden. | Neue Läufe starten auf dem Ziel-Server. | Es gibt keine automatische Live-Migration laufender Workflows zwischen den Modellen. Export dient Prüfung und Fehlersuche, nicht dem Import laufenden Zustands. |

## Erste Schritte im Dienstmodus {#get-started}

- Ein Server kann mehrere Anwendungen und Teams bedienen.
- Worker, Steuerungsclients und Betriebswerkzeuge können jede unterstützte Sprache verwenden.
- Namespaces und Authentifizierungstokens bilden eine explizite entfernte Grenze zwischen Clients und Workflow-Engine.
- Server-Knoten und Worker skalieren unabhängig voneinander.
- Waterline, in den Server integriert, ist die Operatoroberfläche für serververwaltete Namespaces.

Beginnen Sie mit dem [Schnellstart](/docs/quickstart/), danach mit [Server](/docs/polyglot/server/) und [Selbst gehostete Bereitstellungen](/docs/deployment/). Wählen Sie dann das [Go-SDK](/docs/polyglot/go/), [PHP-SDK](/docs/polyglot/php/), [Python-SDK](/docs/polyglot/python/), [Rust-SDK](/docs/polyglot/rust/) oder [TypeScript-SDK](/docs/polyglot/typescript/). Im Selbstbetrieb helfen die [Server-API-Referenz](/docs/polyglot/server-api-reference/) und [Monitoring](/docs/monitoring#built-in-waterline) beim Aktivieren der integrierten Waterline-Oberfläche.

## Migration zum selbst betriebenen Dienstmodus {#migration-tooling-to-self-hosted-service-mode}

Der unterstützte Wechsel erfolgt schrittweise. Bereits laufender Zustand wird nicht live übergeben:

- Folgen Sie für die Änderungen an der Anwendung [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/) und für die serverseitige Umstellung der [Migration vom eingebetteten Modus zum Server](/docs/polyglot/embedded-to-server).
- Prüfen Sie mit `GET /api/cluster/info` Server-Build und Funktionsvertrag, bevor Sie Datenverkehr umstellen.
- Prüfen Sie mit `POST /api/worker/register` und dem Worker-Protokoll, ob externe Worker die gewählten stabilen Typkennungen ausführen können.
- Prüfen Sie mit `GET /api/system/operator-metrics`, `dw worker:list` oder Waterline die Worker-Registrierung und kompatible Flottenabdeckung, bevor Sie Produktionsverkehr verlagern.
- Nutzen Sie [Client- und Worker-Funktionen](/docs/polyglot/cli-python-parity/), wenn Sie lokale Steuerungsaufrufe durch Server-Automatisierung ersetzen.
- Verwenden Sie Waterline oder den servereigenen Verlaufsexport als Audit-Nachweis. Bestehende Läufe enden auf ihrer ursprünglichen Laufzeit.

Drei Regeln sind verbindlich:

1. Bestehende Läufe bleiben in der Laufzeitumgebung, in der sie gestartet wurden.
2. Neue Dienstläufe verwenden vom ersten Umstellungsschritt an stabile Typkennungen, Namespace-Namen, Aufgabenwarteschlangen und den festen Avro-Payload-Vertrag.
3. Signale, Abfragen, Updates, Reparatur, Abbruch, Terminierung und Archivierung gehen an die Laufzeitumgebung des jeweiligen Laufs.

## Weitere Referenzen {#related-references}

[Workloads zwischen Laufzeiten verschieben](/docs/polyglot/runtime-migration/) beschreibt, wie Sie die Quelle auslaufen lassen und neue Starts zum Ziel-Server leiten.

- [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/)
- [Server](/docs/polyglot/server)
- [PHP-SDK](/docs/polyglot/php)
- [Migration vom eingebetteten Modus zum Server](/docs/polyglot/embedded-to-server)
- [Server-Konfigurationsreferenz](/docs/polyglot/server-config-reference)
