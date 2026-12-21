---
sidebar_position: 1
description: Betreiben Sie den selbst gehosteten Durable Workflow Server und schließen Sie mit einem offiziellen SDK Ihren ersten Workflow ab.
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - sprachübergreifende Workflow-Engine
  - Workflow-Engine für KI-Agenten
  - dauerhafte Orchestrierung
  - Workflow-Konzepte v2
---

import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# Einführung {#introduction}

Manche Arbeit besteht aus mehreren Schritten und dauert länger als eine Anfrage. Eine Zahlung geht durch, und der nächste Aufruf schlägt fehl. Eine Freigabe braucht drei Tage. Ein Agent bleibt in Runde 14 stehen. Mittendrin kommt ein Deployment.

Durable Workflow merkt sich, wie weit diese Arbeit gekommen ist. Sie schreiben die Schritte als gewöhnlichen Code in Go, PHP, Python, Rust oder TypeScript. Ein Server, den Sie selbst betreiben, zeichnet jeden abgeschlossenen Schritt auf. Nach einem Absturz oder Neustart geht es deshalb an dieser Stelle weiter. Das nennt man *dauerhafte Ausführung* (Durable Execution).

Neu hier? Führen Sie mit dem [Schnellstart](/docs/quickstart/) Ihren ersten Workflow aus.

## Beginnen Sie bei Ihrem Problem {#start-from-your-problem}

- **Ihre Job-Queue wird unübersichtlich:** [Queues und Workflows im Vergleich](./queues-vs-workflows.md) zeigt, wann eine Queue genügt und wann nicht.
- **Sie haben ein konkretes Problem:** Die [Workflow-Muster](./workflow-patterns.md) enthalten Code für Freigaben, KI-Agenten, Statusspalten, Rollbacks und Serverless-Timeouts.
- **Sie suchen das passende Werkzeug:** [Workflow-Engines im Vergleich](./comparing-workflow-engines.md) behandelt Temporal, Airflow, Camunda und andere und sagt, wann Sie besser zu diesen greifen.
- **Sie möchten etwas nachschlagen:** Nutzen Sie die [Fähigkeitsübersicht](/docs/capabilities/).

## Selbst gehosteter Server {#self-hosted-server}

Anwendungen und Worker verbinden sich über die offiziellen SDKs mit einem **[selbst gehosteten Server](/docs/polyglot/server/)**. Ihr Team übernimmt Bereitstellung, Absicherung, Skalierung, Sicherungen und Upgrades der Laufzeitumgebung. Ab 3.52.1 enthält der Server Waterline, die Operatoroberfläche; sie bleibt deaktiviert, bis Sie sie einschalten.

Der Server stellt eine versionierte HTTP+JSON-Steuerungsschnittstelle, ein Worker-Protokoll, ein Namespace-Modell und ein sprachunabhängiges Payload-Format bereit.

## Ein SDK wählen {#choose-an-sdk}

- **[Go-SDK](/docs/polyglot/go/):** Schreiben Sie deterministische Workflows und Aktivitäten in Go gegen dasselbe öffentliche Worker-Protokoll.
- **[PHP-SDK](/docs/polyglot/php/):** Installieren Sie `durable-workflow/sdk` in einer frameworkunabhängigen PHP-Anwendung oder einem entfernten Worker.
- **[Python-SDK](/docs/polyglot/python/):** Schreiben Sie deterministische Workflows und Aktivitäten und nutzen Sie den asynchronen Steuerungsclient. Die <PythonPackageReleaseLink authority="qualified">stabile Python-Version</PythonPackageReleaseLink> steht im selben maschinenlesbaren Manifest stabiler Versionen wie der Server-Schnellstart.
- **[Rust-SDK](/docs/polyglot/rust/):** Schreiben Sie deterministische Workflows und Aktivitäten und betreiben Sie native Worker-Dienste.
- **[TypeScript-SDK](/docs/polyglot/typescript/):** Schreiben Sie Workflows als `async`-Funktionen, die per Replay erneut abgespielt werden, und betreiben Sie Worker auf Node.js, Bun oder Deno. Der Client läuft außerdem auf Cloudflare Workers und im Browser.

Alle offiziellen SDKs implementieren dieselbe öffentliche Dienstschnittstelle. Der Leitfaden [Client- und Worker-Fähigkeiten](/docs/polyglot/cli-python-parity/) zeigt, was Clients und Worker unterstützen und wo sie sich bewusst unterscheiden.

## Ihr erster abgeschlossener Workflow {#your-first-completed-workflow}

Der [Schnellstart](/docs/quickstart/) nennt gleich zu Beginn Ziel, Voraussetzungen, Zeitbedarf und erwartetes Ergebnis. Go, PHP, Python, Rust und TypeScript stehen gleichberechtigt zur Wahl; angezeigt wird immer nur ein ausführbarer Weg für eine Sprache.

## So greifen die Teile von Durable Workflow ineinander {#how-durable-workflow-fits-together}

Eine Durable-Workflow-Bereitstellung besteht aus drei Teilen:

- **Die Laufzeitumgebung** verwaltet den dauerhaften Zustand, zeichnet Befehle und Historie auf, teilt Tasks zu und ist für Timer, Zeitpläne, Namespaces und authentifizierte Protokolle zuständig.
- **Anwendungs-Worker** führen Workflow- und Aktivitätscode über das [Go-](/docs/polyglot/go/), PHP-, Python-, Rust- oder TypeScript-SDK aus. Sie können zusammen mit einer Anwendung oder als eigenständige Dienste bereitgestellt und unabhängig von der Laufzeitumgebung skaliert werden.
- **Clients und Betriebswerkzeuge** starten, prüfen und steuern denselben von der Laufzeitumgebung verwalteten Zustand über SDK-Clients, die `dw`-CLI, HTTP-APIs, maschinenlesbare Schemas, Waterline und Agentenschnittstellen.

## Ein öffentlicher Vertrag für dauerhafte Ausführung {#one-public-durable-execution-contract}

Die offiziellen SDKs verwenden registrierte Zeichenketten als Workflow- und Aktivitätstypnamen sowie ein gemeinsames öffentliches Payload-Format. Dieses kennzeichnet den Codec und enthält portable Werte statt PHP-Serialisierung, Python-Pickles oder Rust-Implementierungstypen.

Workflow-Worker rekonstruieren Entscheidungen aus dauerhaft gespeicherten Befehlen und Historieneinträgen. Eingaben und Ergebnisse von Aktivitäten und Kind-Workflows können Sprachgrenzen überqueren, wenn die Worker denselben öffentlichen Codec anbieten und passende Typnamen registrieren. Prüfen Sie die [Fähigkeitsübersicht](/docs/capabilities/) und die Fähigkeitenerkennung der Laufzeitumgebung, bevor Sie sich auf eine bestimmte SDK-Funktion verlassen.

## Mit den passenden Beispielen lernen {#learn-from-the-matching-examples}

Durchgängige Beispiele zum Ausführen finden Sie im [Schnellstart](/docs/quickstart/) und in den SDK-Leitfäden für [Go](/docs/polyglot/go/), [PHP](/docs/polyglot/php/), [Python](/docs/polyglot/python/), [Rust](/docs/polyglot/rust/) und [TypeScript](/docs/polyglot/typescript/).

## Ein Vertrag für Agenten und Menschen {#agent-operable-by-contract}

Menschen im Betrieb und autonome Agenten verwenden denselben maschinenlesbaren Vertrag. Der überprüfbare Ablauf lautet **Erkennen -> Ändern -> Ausführen -> Diagnostizieren -> Reparieren**. Dazu gehören Versions- und Fähigkeitsmanifeste, explizite Workflow-Befehle, strukturierte Ergebnisse, typisierte Historie, Worker- und Queue-Diagnosen, sichere Änderungen und eine anschließende Prüfung. Mehr dazu im [Arbeitszyklus für Agenten](/docs/agent-operating-loop/) und in der [Bewertung für KI-Agenten](/docs/ai-agent-workflow-engine/).

## Brauchen Sie einen Workflow? {#do-you-need-a-workflow}

Wahrscheinlich ja, wenn:

- der Prozess Minuten, Stunden oder Tage dauert
- Sie auf die Freigabe durch einen Menschen warten müssen
- Sie auf einen Webhook oder ein anderes externes Ereignis warten müssen
- Sie pausieren und später fortfahren müssen, ohne einen Prozess laufen zu lassen
- Sie nach einem Absturz neu starten können müssen, ohne Fehler oder doppelte Arbeit zu verursachen

Lautet Ihre Aufgabe „fünf Queue-Jobs nacheinander ausführen und beim ersten Fehler abbrechen“, passt eine Job-Kette meist besser. Durable Workflow ist für Fälle gedacht, in denen der nächste Schritt von einem externen Ereignis, einer Wartezeit oder einer vorab unbekannten Entscheidung abhängt.
