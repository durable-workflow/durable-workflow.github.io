---
sidebar_position: 2.4
title: Workflow-Engines im Vergleich
description: Wie sich dauerhafte Ausführung von Airflow, Camunda, n8n und AWS Step Functions unterscheidet, wie Durable Workflow im Vergleich zu Temporal, Restate, DBOS und Inngest abschneidet und wann Sie besser diese wählen.
tags:
  - concepts
  - evaluation
  - workflows
keywords:
  - Workflow-Engines Vergleich
  - Engines für dauerhafte Ausführung
  - Temporal-Alternative selbst gehostet
  - Airflow oder Durable Execution
  - Camunda oder Workflow als Code
  - Vergleich Restate DBOS Inngest
---

# Workflow-Engines im Vergleich {#compare-workflow-engines}

„Workflow-Engine“ steht für mehrere Arten von Werkzeugen, die unterschiedliche Probleme lösen. Hier werden sie zuerst sortiert; danach folgt der Vergleich von Durable Workflow mit seinen nächsten Verwandten.

Wir entwickeln Durable Workflow selbst, dieser Vergleich zeigt also unsere Sicht. Jede Aussage über ein anderes Produkt verweist auf dessen eigene Dokumentation, geprüft am 21. Dezember 2026. Produkte ändern sich; folgen Sie den Links, bevor Sie sich entscheiden.

## Welches Werkzeug brauchen Sie? {#choose}

| Ihre Situation | Sehen Sie sich an |
| --- | --- |
| Geplante Batch-Pipelines, die Daten bewegen und umformen | [Airflow](#data-orchestrators) |
| Fachabteilung und Entwicklung arbeiten mit einem gemeinsamen Prozessdiagramm | [Camunda](#bpmn-engines) |
| SaaS-Anwendungen auf einer visuellen Arbeitsfläche verbinden | [n8n](#visual-automation) |
| Alles läuft auf AWS, und Sie möchten nichts selbst betreiben | [Step Functions oder Lambda durable functions](#cloud-state-machines) |
| Lang laufender Code mit verwalteter Cloud, SLA oder Nachweisen bei sehr großer Last | [Temporal](#temporal) |
| Lang laufender Code als Bibliothek, mit dem Postgres, das Sie schon betreiben | [DBOS](#dbos) |
| Dauerhafte Schritte in Funktionen, die eine Engine über HTTP aufruft | [Restate](#restate) oder [Inngest](#inngest) |
| Lang laufender Code in Go, PHP, Python, Rust oder TypeScript, auf einem selbst gehosteten Server, über einfaches HTTP | Durable Workflow |
| Einzelne Hintergrundjobs | [Ihre Job-Queue](./queues-vs-workflows.md#when-a-queue-is-enough) |

## Verschiedene Werkzeuge, ein Name {#categories}

### Daten-Orchestrierung: Airflow {#data-orchestrators}

[Airflow](https://airflow.apache.org/docs/apache-airflow/stable/index.html) beschreibt sich selbst als Plattform zur Orchestrierung von Batch-Workflows. Sie definieren sie als Python-Code, und Airflow bringt viele fertige Operatoren, einen Scheduler und Backfills mit. Laut der eigenen Dokumentation eignet es sich hervorragend für Workflows mit klarem Anfang und Ende, die nach Zeitplan laufen.

Eine Engine für dauerhafte Ausführung arbeitet in einem anderen Maßstab: ein Lauf pro Bestellung, pro Kunde oder pro Agent. Läufe starten, wenn etwas passiert, und warten auf Menschen und andere Systeme.

**Wählen Sie Airflow** für nächtliche Ladevorgänge, Berichte und Trainings-Pipelines. **Wählen Sie dauerhafte Ausführung**, wenn jede Aktion eines Nutzers einen eigenen Prozess startet.

### BPMN-Engines: Camunda {#bpmn-engines}

[Camunda 8](https://docs.camunda.io/docs/components/concepts/processes/) führt Prozesse aus, die in BPMN modelliert sind, einer standardisierten Diagrammnotation. Ausgeführt wird das Diagramm selbst, und [Job-Worker](https://docs.camunda.io/docs/components/concepts/job-workers/) erledigen seine Aufgaben. [User Tasks](https://docs.camunda.io/docs/components/modeler/bpmn/user-tasks/) bringen Zuweisungen und Formulare für die Arbeit mit, die Menschen übernehmen.

In Durable Workflow ist der Prozess Code. Es gibt kein Diagramm zum Bearbeiten und keinen eingebauten Aufgabeneingang: Die Freigabemaske bauen Sie selbst und senden ein [Signal](./features/signals.md).

**Wählen Sie Camunda**, wenn Menschen, die keinen Code schreiben, den Prozess lesen und ändern müssen, oder wenn Sie Formulare und Aufgabenlisten brauchen. Für den eigenen Betrieb in Produktion ist eine [kostenpflichtige Enterprise-Lizenz](https://docs.camunda.io/docs/reference/licenses/) nötig.

### Visuelle Automatisierung: n8n {#visual-automation}

[n8n](https://docs.n8n.io/) ist ein Werkzeug zur Workflow-Automatisierung: Sie verbinden Knoten auf einer Arbeitsfläche, [in der Cloud von n8n oder auf Ihrem eigenen Server](https://docs.n8n.io/choose-how-to-use-n8n). Die Lizenz ist [„fair-code“](https://docs.n8n.io/n8n-community-license).

**Wählen Sie n8n**, um vorhandene Dienste schnell und mit wenig Code zu verbinden. **Wählen Sie dauerhafte Ausführung**, wenn der Prozess Teil Ihres Produkts ist und mit Tests und Code-Review in Ihr Repository gehört.

### Zustandsautomaten in der Cloud: AWS {#cloud-state-machines}

[AWS Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/welcome.html) ist ein verwalteter Dienst. Sie beschreiben einen Zustandsautomaten in JSON oder in einem visuellen Designer, und er ruft andere AWS-Dienste direkt auf. Seine [Standard-Workflows](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html) können bis zu einem Jahr laufen.

[Lambda durable functions](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html) bringen Checkpoints und Replay in gewöhnlichen Lambda-Code, mit Wartezeiten von bis zu einem Jahr.

**Wählen Sie diese Dienste**, wenn Sie sich auf AWS festgelegt haben und nichts selbst betreiben möchten. **Wählen Sie eine selbst gehostete Engine**, wenn Sie an mehreren Orten laufen oder umziehen möchten, ohne Ihre Workflows neu zu schreiben.

## Engines für dauerhafte Ausführung {#durable-engines}

Das sind die nächsten Verwandten. Sie alle zeichnen den Fortschritt von gewöhnlichem Code auf und setzen ihn nach einem Ausfall fort.

| | Wo sie läuft | Wie Ihr Code sich verbindet | Offizielle Sprachen | Verwalteter Dienst | Lizenz |
| --- | --- | --- | --- | --- | --- |
| **Durable Workflow** | Ein [Server](./polyglot/server.md)-Prozess mit SQLite, MySQL, MariaDB oder PostgreSQL | Worker pollen über [HTTP und JSON](./polyglot/worker-protocol.md) | Go, PHP, Python, Rust, TypeScript | Nein | [MIT](https://github.com/durable-workflow/server/blob/main/LICENSE) |
| **Temporal** | [Vier Dienste](https://docs.temporal.io/temporal-service/temporal-server), die sich [einen Prozess](https://docs.temporal.io/self-hosted-guide/small-deployment) teilen können, mit [Cassandra, PostgreSQL oder MySQL](https://docs.temporal.io/temporal-service/persistence) | Worker pollen über [gRPC](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference) | [Go, Java, .NET, PHP, Python, Ruby, Rust, TypeScript](https://docs.temporal.io/encyclopedia/architecture/temporal-sdks) | [Ja](https://docs.temporal.io/evaluate/cloud) | [MIT](https://github.com/temporalio/temporal/blob/main/LICENSE) |
| **Restate** | [Eine Binärdatei](https://docs.restate.dev/foundations/key-concepts), einzeln oder als Cluster, mit eigenem Speicher | Der Server [öffnet einen Stream](https://docs.restate.dev/references/architecture) zu Ihrem Dienst | [Go, Java, Kotlin, Python, Ruby, Rust, TypeScript](https://docs.restate.dev/foundations/key-concepts) | [Ja](https://docs.restate.dev/cloud/getting-started) | [BSL 1.1](https://github.com/restatedev/restate/blob/main/LICENSE) |
| **DBOS** | [Eine Bibliothek in Ihrer Anwendung](https://docs.dbos.dev/architecture), mit Postgres | Ihre Anwendung spricht mit Postgres | [Go, Java, Python, Rust, TypeScript](https://docs.dbos.dev/) | [Conductor](https://docs.dbos.dev/production/conductor), eine Steuerungsebene | [MIT](https://github.com/dbos-inc/dbos-transact-py/blob/main/LICENSE) (Python-Bibliothek) |
| **Inngest** | In der Cloud von Inngest oder als [eine selbst gehostete Binärdatei](https://www.inngest.com/docs/self-hosting) mit SQLite oder Postgres | Inngest [ruft Ihren HTTP-Endpunkt auf](https://www.inngest.com/docs/durable-execution/deploying-functions), oder Ihre Anwendung öffnet einen WebSocket | [Go, Python, TypeScript](https://www.inngest.com/docs) | [Ja](https://www.inngest.com/docs) | [SSPL, später Apache 2.0](https://github.com/inngest/inngest/blob/main/LICENSE.md) |

Dass es als einzelner Prozess läuft, hebt Durable Workflow nicht ab: Das können Temporal, Restate und Inngest auch. Die Unterschiede liegen darin, wie sich Worker verbinden, welche Sprachen abgedeckt sind und wer den Betrieb für Sie übernehmen kann.

### Durable Workflow und Temporal {#temporal}

Das Programmiermodell ist ähnlich. Beide kennen Workflows, Aktivitäten, [Signale, Abfragen, Updates](https://docs.temporal.io/encyclopedia/workflow-message-passing), [Timer](https://docs.temporal.io/workflow-execution/timers-delays) und [Kind-Workflows](https://docs.temporal.io/child-workflows). Beide spielen [deterministischen Workflow-Code](https://docs.temporal.io/workflow-definition) erneut ab, und beide verlangen von Ihnen [idempotente Aktivitäten](https://docs.temporal.io/activities). Wer das eine kennt, kann das andere lesen.

| | Durable Workflow | Temporal |
| --- | --- | --- |
| **Worker-Protokoll** | Dokumentierte HTTP- und JSON-Anfragen | gRPC, definiert in [Protobuf-Dateien](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference) |
| **Eine Sprache hinzufügen** | Einen HTTP-Client schreiben und die [Konformitätsprüfungen](https://github.com/durable-workflow/.github/tree/main/conformance) bestehen | gRPC-Stubs generieren oder auf dem gemeinsamen [Core SDK](https://github.com/temporalio/sdk-rust) aufbauen |
| **Innenleben der SDKs** | Jedes SDK ist in seiner eigenen Sprache geschrieben | Die SDKs für .NET, Python, Ruby und TypeScript [teilen sich einen in Rust geschriebenen Kern](https://github.com/temporalio/sdk-rust) |
| **Kleinste Produktionsumgebung** | Ein Container und seine Datenbank. Der Server legt seine Tabellen selbst an | [Ein Server-Container, PostgreSQL oder MySQL, ein Schema-Werkzeug und ein UI-Container](https://docs.temporal.io/self-hosted-guide/small-deployment) |
| **SQLite** | Unterstützt für einen einzelnen Server | [Nur für Entwicklung und Tests](https://docs.temporal.io/self-hosted-guide/small-deployment) |
| **Horizontal skalieren** | [Zwei oder drei Server](./deployment.md#small-clustered-deployments) mit gemeinsamem MySQL oder PostgreSQL, für mehr Kapazität. [Failover ist kein Self-Service](#our-limits) | Jeder Dienst skaliert für sich, über [bis zu 128K Shards](https://docs.temporal.io/temporal-service/temporal-server#history-shard) |
| **Verwalteter Dienst** | Keiner | [Temporal Cloud](https://docs.temporal.io/evaluate/cloud), mit vertraglichem SLA |

**Wählen Sie Temporal**, wenn Sie einen verwalteten Dienst mit SLA möchten, Nachweise bei sehr großer Last brauchen, Java, .NET oder Ruby schreiben oder das größere Ökosystem möchten.

**Wählen Sie Durable Workflow**, wenn Sie einen einzelnen Server neben Ihrer Anwendung betreiben möchten, ein Worker-Protokoll, das Sie mit gewöhnlichen HTTP-Werkzeugen lesen und debuggen können, oder einen Worker in einer Sprache, für die es noch kein SDK gibt.

„Einfaches HTTP“ hat einen Haken. Payloads stecken standardmäßig als [Avro](./polyglot/avro-value-protocol.md) im JSON. Die fünf SDKs erledigen das für Sie. Ein Worker in einer anderen Sprache braucht eine Avro-Bibliothek, oder Sie schalten auf dem Server die [JSON-Option](./polyglot/worker-without-sdk.md) ein.

### Restate {#restate}

[Restate](https://docs.restate.dev/foundations/key-concepts) sitzt vor Ihren Diensten, leitet Anfragen an sie weiter und protokolliert jeden Schritt in einem Journal. Außerdem bietet es [Virtual Objects](https://docs.restate.dev/foundations/services), die Zustand pro Schlüssel halten und immer nur einen Schreiber gleichzeitig zulassen.

**Wählen Sie Restate** für die dauerhafte Verarbeitung von Anfragen zwischen Diensten oder für Zustand pro Schlüssel. Es kann außerdem eine [Funktion auf AWS Lambda](https://docs.restate.dev/foundations/key-concepts) anhalten, während sie wartet. Durable Workflow kann keinen Worker in einer kurzlebigen Funktion ausführen: Worker rufen den Server auf und pollen ständig weiter.

### DBOS {#dbos}

[DBOS](https://docs.dbos.dev/architecture) ist eine Bibliothek. Sie speichert den Fortschritt Ihrer Funktionen in Postgres, und einen separaten Orchestrierungsserver gibt es nicht.

**Wählen Sie DBOS**, wenn eine oder einige wenige Anwendungen bereits Postgres nutzen und Sie lieber keinen weiteren Dienst betreiben. **Wählen Sie Durable Workflow**, wenn sich mehrere Dienste in mehreren Sprachen einen Prozess teilen oder wenn Sie PHP brauchen.

### Inngest {#inngest}

[Inngest](https://www.inngest.com/docs) führt Funktionen als Reaktion auf Ereignisse aus und speichert das Ergebnis jedes Schritts. Es kann Funktionen aufrufen, die Sie auf einer Serverless-Plattform bereitstellen.

**Wählen Sie Inngest** für ereignisgesteuerte Schritte in einer Serverless-Anwendung, hinter der ein gehosteter Dienst steht. **Wählen Sie Durable Workflow**, wenn Sie Worker in Ihrem eigenen Netzwerk, einen Server unter MIT-Lizenz oder PHP und Rust möchten.

## Was Sie vorab über Durable Workflow wissen sollten {#our-limits}

- **Sie betreiben es selbst.** Es gibt keine verwaltete Cloud und kein SLA. Das Projekt ist Open Source und wird [von Sponsoren unterstützt](https://github.com/sponsors/durable-workflow).
- **Es ist jünger als Temporal** und hat ein kleineres Ökosystem: weniger Integrationen, Kurse und beantwortete Fragen.
- **Aktivitäten können mehr als einmal laufen.** Deshalb müssen sie [idempotent](./constraints/execution-guarantees.md) sein. Standardmäßig bekommt eine Aktivität [einen Versuch](./defining-workflows/activities.md#options). Legen Sie also eine Wiederholungsrichtlinie fest, wenn sie den Ausfall ihres Workers überstehen soll.
- **Workflow-Code muss deterministisch sein.** Siehe [Workflow-Einschränkungen](./constraints/workflow-constraints.md).
- **Große Payloads brauchen einen gemeinsamen Datenträger.** Der Server speichert [externe Payloads](./features/external-payload-storage.md) in einem Verzeichnis. Mehrere Server brauchen ein Volume, das sie alle gemeinsam nutzen.
- **Failover ist kein Self-Service, auch nicht innerhalb einer Region.** Keine veröffentlichte Server-Version hat den vollständigen Failover-Test bestanden. Sie können [mehrere Server](./deployment.md#small-clustered-deployments) betreiben, proben Sie aber vorher ein Failover. Den Wechsel auf eine Standby-Datenbank müssen Sie selbst einrichten und durchführen.
- **Eine Region.** Der aktive Betrieb in mehreren Regionen wird nicht unterstützt. Siehe [Selbsthosting-Bereitstellungen](./deployment.md).

## Testen Sie den Ernstfall, nicht die Demo {#evaluate}

Solange alles glattgeht, sieht jede Engine gut aus. Nehmen Sie einen echten Prozess, bauen Sie ihn in den beiden Engines, die Ihnen am besten gefallen, und dann:

1. Beenden Sie den Worker mitten in einem Schritt. Was lief doppelt?
2. Starten Sie den Server während einer langen Wartezeit neu. Hat das Warten überlebt?
3. Stellen Sie geänderten Workflow-Code bereit, während ein Lauf offen ist. Was passiert mit diesem Lauf?
4. Suchen Sie einen hängenden Lauf. Wie lange dauert es, bis Sie den Grund sehen?
5. Stellen Sie die Datenbank aus einer Sicherung wieder her. Was haben Sie verloren?

Für den Einstieg in Durable Workflow eignen sich der [Schnellstart](./quickstart.md) und eines der [Workflow-Muster](./workflow-patterns.md).

*Produktnamen gehören ihren jeweiligen Inhabern. Durable Workflow steht mit keinem der Produkte auf dieser Seite in Verbindung und wird von keinem davon empfohlen.*
