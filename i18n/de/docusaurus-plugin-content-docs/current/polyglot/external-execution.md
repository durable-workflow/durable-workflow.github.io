---
sidebar_position: 3
title: Oberfläche für externe Ausführung
description: Den transportneutralen Vertrag für externe Ausführung auf Aktivitätsniveau für begrenzte Tasks, Brücken und durch KI bedienbare Handler verwenden.
tags:
  - external-execution
  - bridge-adapters
  - worker-protocol
  - AI
keywords:
  - externe Ausführung
  - Brückenadapter
  - Aktivitäts-Worker-Protokoll
  - Task-Ergebnis-Envelope
---

# Oberfläche für externe Ausführung {#external-execution-surface}

Durable Workflow behandelt externe Ausführung als Produktoberfläche mit
explizitem Vertrag. Sie ist weder eine Shell-Konvention noch ein einzelner
Worker-Transport. PHP Server 2.x veröffentlichte den maschinenlesbaren
übergreifenden Vertrag unter `GET /api/cluster/info` in
`worker_protocol.external_execution_surface_contract`.

Dieser Vertrag heißt `activity_grade_external_execution`. Er dient dauerhafter,
begrenzter Arbeit, die außerhalb einer vollständigen Workflow-Runtime laufen kann:

- Wartungsaktivitäten des Betriebs
- Plattformautomatisierung
- Integrationsübergaben
- Brückenadapter, die Arbeit starten, signalisieren, aktualisieren oder übergeben
- Handler als Skript, Daemon, HTTP-Dienst, mit Warteschlangen, serverlos oder agentengesteuert

Der primäre Anwendungsbereich ist Automatisierung für Betrieb, Plattformen und
Integrationen. KI-Agenten und Skripte sind wichtige Verbraucher, da sie stabile
Handles benötigen. Sie definieren die Runtime-Grenze jedoch nicht neu.

## Grenze {#boundary}

Externe Handler dürfen:

- einen geleasten Workflow- oder Aktivitäts-Task ausführen
- den Fortschritt der Lease über Worker-Protokoll-Heartbeats melden
- eine strukturierte Erfolgs- oder Fehler-Envelope zurückgeben
- mit einem Brückenadapter begrenzte Arbeit starten, signalisieren, aktualisieren oder übergeben

Externe Handler dürfen nicht:

- die Replay-Semantik von Workflows interpretieren
- das Verhalten von `ContinueAsNew` verantworten
- Reihenfolgeregeln für Signale, Updates oder Abfragen außerhalb des Runtime-Vertrags anwenden
- den Ereignisverlauf direkt ändern
- als unbegrenzte Workflow-Runtime agieren

Diese Regeln bleiben im Server und in echten SDK-Runtimes. Ein Transportadapter
sollte lediglich deklarierte Eingabe- und Ergebnis-Envelopes über eine
Transportgrenze bewegen.

## Anforderungen an Transportadapter {#carrier-requirements}

Ein gültiger Transportadapter kann eine abfragende CLI oder ein Daemon, ein
HTTP-Handler-Aufruf, ein Worker mit Warteschlange oder ein serverloser Aufruf
sein. Der Transport kann variieren, diese Anforderungen jedoch nicht:

- das deklarierte Eingabeschema ausgeben
- das deklarierte Ergebnisschema akzeptieren
- `task.id`, `task.attempt` und `task.idempotency_key` erhalten
- Transportfehler auf einen strukturierten Fehler oder das Ergebnis ungültiger Ausgabe abbilden
- Eingaben für Authentifizierung, TLS, Profil und Umgebung deterministisch auflösen

Exit-Codes, stderr, Prozessabstürze, HTTP-Fehler, Sichtbarkeits-Timeouts von
Warteschlangen und Fehler serverloser Plattformen sind Transportfakten. Sie
werden erst zu Workflow-Fakten, wenn der Transportadapter sie auf die deklarierte
Ergebnis-Envelope oder auf `malformed_output` abbildet.

## Brückenadapter {#bridge-adapters}

Brückenadapter sind begrenzte Eingangs- oder Übergabeoberflächen. Sie können
Arbeit starten, signalisieren, aktualisieren oder übergeben. Sie sind jedoch
keine Workflow-Runtimes und sollten Replay- oder Ereignisverlaufsverhalten nicht verbergen.

Jeder Brückenadapter benötigt explizite maschinenlesbare Ergebnisse für:

- unbekanntes Ziel
- Authentifizierungsfehler
- ungültige Nutzlast
- doppelten Start
- nicht unterstütztes Routing
- angenommene Übergabe
- abgelehnte Übergabe

Verwenden Sie dieselbe Klarheit für den Betrieb wie im Rest der Control Plane:
stabile Statuscodes, benannte `reason`-Werte und genügend Kontext, damit `dw`,
Waterline, SDKs und Agenten erklären können, was passiert ist, ohne Prosa auswerten
zu müssen.

Die CLI bietet die Webhook-Brücke direkt an:

```bash
dw bridge:webhook stripe \
  --action=start_workflow \
  --idempotency-key=stripe-event-1001 \
  --target='{"workflow_type":"orders.fulfillment","task_queue":"external-workflows","business_key":"order-1001"}' \
  --input='{"order_id":"order-1001"}' \
  --json
```

Die JSON-Antwort folgt dem Ergebnisvertrag des Brückenadapters, einschließlich
`outcome`, `reason`, `control_plane_outcome`, `idempotency_key` und der
geschwärzten `target`-Zusammenfassung. PHP Server 2.x veröffentlichte diesen
Vertrag außerdem unter `/api/cluster/info`; der native Server liefert dieselben
Felder, ohne den Vertrag zu veröffentlichen.
