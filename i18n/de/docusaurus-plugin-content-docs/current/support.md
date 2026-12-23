---
sidebar_position: 15
---

# Unterstützung {#support}

Durable Workflow ist ein Open-Source-Projekt und unter der MIT-Lizenz kostenlos nutzbar. Sie benötigen keine kommerzielle Vereinbarung, um es zu betreiben, auszuliefern oder damit Produktionssysteme aufzubauen.

## Unterstützung durch die Community {#community-support}

Die Community ist die erste Anlaufstelle für Hilfe zu Durable Workflow. Community-Unterstützung eignet sich besonders für öffentliche Fragen, Entwurfsdiskussionen, Fehlerberichte und gemeinsame Betriebsmuster.

Hier sind Sie richtig für:

- Fragen zur Verwendung
- Beratung zur Workflow-Modellierung
- Hilfe beim Verständnis von Determinismus und Replay
- Austausch von Ideen und Mustern
- Meldung von Fehlern oder unerwartetem Verhalten

### GitHub Discussions {#github-discussions}

GitHub Discussions ist der bevorzugte Ort für ausführlichere Fragen, Entwurfsdiskussionen und Themen, von denen auch andere profitieren können.

https://github.com/durable-workflow/workflow/discussions

### Discord {#discord}

Discord eignet sich besonders für:

- kurze Fragen
- informelle Diskussionen
- frühes Feedback
- Zusammenarbeit in der Community

https://discord.gg/xu5aDDpqVy

Community-Unterstützung erfolgt nach Verfügbarkeit und reicht häufig für Entwicklung, Experimente und viele Produktionsanwendungen aus.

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

## Kommerzieller Support (optional) {#commercial-support-optional}

Für Teams, die zusätzliche Sicherheit oder Expertise auf Maintainer-Niveau benötigen, stehen kommerzieller Support und Beratung zur Verfügung.

Die Nutzung von Durable Workflow erfordert **keine** kommerzielle Vereinbarung. Alle Funktionen bleiben vollständig Open Source, unabhängig davon, ob kommerzieller Support genutzt wird.

Kommerzieller Support richtet sich an Teams, die Durable Workflow in Produktionssystemen betreiben, bei denen Korrektheit, sichere Upgrades, Bereitstellungstopologie und die Semantik lang laufender Ausführungen wichtig sind.

## Umfang des kommerziellen Supports {#what-commercial-support-covers}

Kommerzielle Supportaufträge werden vom Projektmaintainer geleitet und umfassen typischerweise:

- **Planung der Produktionsbereitstellung**\
  Beratung bei der Wahl zwischen Einzelknoten, eng begrenztem kleinem Cluster, Kubernetes und supportbegleiteten Bereitstellungsmodellen, einschließlich Datenbank, gemeinsamem Speicher, Reverse Proxy, Load Balancer und Worker-Topologie.

- **Dimensionierung, Zuverlässigkeit und Upgrade-Planung**\
  Hilfe bei Kapazitätsannahmen, Sicherungs- und Wiederherstellungsstrategie, Bootstrap- und Migrationsreihenfolge, Rolloutsicherheit und Betriebsanleitungen.

- **Sicherheitsprüfung**\
  Unterstützung bei rollenbezogenen Zugangsdaten, Netzwerkfreigaben, internen und öffentlichen Endpunkten, TLS-Terminierung und Zugriffsgrenzen für Operatoren und Worker.

- **Prüfung von Workflow-Architektur und -Entwurf**\
  Beratung zur korrekten Workflow-Modellierung, einschließlich Aktivitätsgrenzen, Signalen, Inbox-/Outbox-Nutzung und Mustern für lang laufende Ausführungen.

- **Beratung zu Determinismus und Replay-Sicherheit**\
  Hilfe beim Erkennen und Vermeiden nichtdeterministischen Verhaltens, von Replay-Problemen und subtilen Korrektheitsproblemen, die sich erst mit der Zeit zeigen können.

- **Upgrade- und Versionierungsstrategie**\
  Unterstützung bei sicheren Upgrades, Workflow-Versionierung und der Entscheidung, wann Muster wie `continue-as-new` erforderlich sind.

- **Fehlersuche bei komplexem Workflow-Verhalten**\
  Unterstützung bei feststeckenden Workflows, unerwarteten Schleifen, Problemen mit der Signalverarbeitung und anderem schwer nachvollziehbarem Laufzeitverhalten.

- **Backports und Patches**\
  Zugriff auf Korrekturen und Backports für unterstützte Versionen, um die Pflege privater Forks zu vermeiden.

- **Individuelle Integrationen nach Vereinbarung**\
  Hilfe bei der Integration von Durable Workflow mit bestehenden Systemen wie Chatplattformen, Freigabesystemen, internen APIs oder Beobachtbarkeitswerkzeugen.

## Für wen kommerzieller Support geeignet ist {#who-commercial-support-is-for}

Kommerzieller Support passt typischerweise, wenn Sie:

- Durable Workflow in **Produktion** betreiben
- den eigenständigen Server für **mehrere Teams oder Dienste** bereitstellen
- **lang laufende Workflows oder Workflows mit menschlicher Beteiligung** entwickeln
- eine **Cluster-, providerspezifische oder angepasste Kubernetes-/Helm-, regionsübergreifende Aktiv/Passiv- oder Aktiv/Aktiv-Topologie oder eine selbst gehostete Topologie mit automatischem Failover** jenseits der nachgewiesenen Betriebsgrenzen in einer einzelnen Region entwerfen
- in einer Umgebung arbeiten, in der **Korrektheit und sichere Upgrades wichtig sind**
- **Expertise auf Maintainer-Niveau** suchen
- Forks und langfristige Wartungsrisiken vermeiden möchten

## Kontakt {#contact}

Für Gespräche über kommerziellen Support oder Beratung wenden Sie sich an:

**support@durable-workflow.com**

Wir beginnen gern mit einem kurzen Einführungsgespräch, um Ihren Anwendungsfall zu verstehen und die nächsten Schritte zu bestimmen.
