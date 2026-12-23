---
sidebar_position: 15
description: Wo Sie Fragen zu Durable Workflow stellen, was Sie selbst betreiben können, welche kommerzielle Unterstützung es gibt und wie Sie das Projekt sponsern.
---

# Unterstützung {#support}

Durable Workflow ist Open Source unter der MIT-Lizenz. Sie brauchen keinen
Vertrag, um damit zu entwickeln oder es in Produktion zu betreiben.

## Die Community fragen {#community-support}

- **[GitHub
  Discussions](https://github.com/durable-workflow/workflow/discussions)** für
  Fragen und Ideen. Wer später dieselbe Frage hat, findet dort die Antwort.
- **[Discord](https://discord.gg/xu5aDDpqVy)** für kurze Fragen.
- **Ein Issue** im [Repository](https://github.com/durable-workflow) des
  Servers, der CLI oder Ihres SDK für einen Fehler. Nennen Sie die verwendeten
  Versionen, und fügen Sie die Ausgabe von `dw debug workflow <workflow-id>`
  bei, wenn sich ein Workflow anders verhält als erwartet.

Es antworten Freiwillige, deshalb gibt es keine garantierte Antwortzeit.

## Was Sie ohne uns betreiben können {#deployment-support-boundary}

Diese Fälle beschreibt die Dokumentation vollständig:

- **[Ein Server](./deployment.md#single-node-production)** auf Ihrem Rechner
  oder in Produktion, mit Docker Compose
- **[Zwei oder drei Server](./deployment.md#small-clustered-deployments)** mit
  einer gemeinsamen Datenbank
- **[Kubernetes](./deployment.md#helm-chart-for-kubernetes)** mit dem Helm-Chart

Sprechen Sie zuerst mit uns, wenn Sie mehrere Regionen, automatisches Failover
der Datenbank oder ein eigenes Service-Level-Agreement brauchen. Das hängt von
Ihrer Umgebung ab, und wir haben kein Rezept, das für alle passt.

## Kommerzielle Unterstützung {#commercial-support-optional}

Der Maintainer des Projekts bietet bezahlte Hilfe an. Typische Themen:

- **Bevor Sie anfangen:** Durchsicht Ihrer Workflows und der Bereitstellung,
  einschließlich ihrer Sicherheit
- **Wachstum:** Dimensionierung, Backups, Upgrades und größere Installationen
- **Probleme:** hängende Workflows, Replay-Fehler und anderes schwer erklärbares
  Verhalten
- **Änderungen für Sie:** Korrekturen für die Version, die Sie betreiben, und
  Integrationen mit Ihren Systemen

Schreiben Sie an **support@durable-workflow.com** und beschreiben Sie, was Sie
bauen. Wir beginnen gern mit einem kurzen Gespräch.

## Sponsoren {#sponsors}

Sponsoren und Freiwillige halten das Projekt am Laufen. Vielen Dank:

- <a href="https://freispace.com" target="_blank" rel="noopener sponsored">Freispace Resource Scheduling</a>
- <a href="https://translateabook.com" target="_blank" rel="noopener sponsored">Translate a Book</a>

Über [GitHub Sponsors](https://github.com/sponsors/durable-workflow) können Sie
sich ihnen anschließen.
