---
sidebar_position: 13
title: Selbsthosting-Bereitstellungen
description: Einen unterstützten Selbsthosting-Weg für Durable Workflow und das passende Ausgangsartefakt wählen.
---

# Selbsthosting-Bereitstellungen {#self-hosting-deployments}

Bestehende Läufe bleiben auf der Quelle, während neue Starts verlagert werden.

Durable Workflow unterstützt mehrere selbst gehostete Formen. Wählen Sie den kleinsten Weg, der zu Ihrer Betriebsumgebung passt, und halten Sie Verträge für Image, Datenbank, Cache, Authentifizierung, Bereitschaft und Upgrades explizit.

Dieser Leitfaden behandelt die eigenständige Serverdistribution. Um eine Anwendung, die die eingebettete Laravel-Bibliothek ausführt, auf den Server umzustellen, folgen Sie [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/). Er verspricht keine regionsübergreifende Replikation, automatisches regionales Failover oder Failback.

Server 3.52.1 und neuer enthalten Waterline, die Operatoroberfläche. Waterline ist standardmäßig deaktiviert; setzen Sie `DW_WATERLINE_ENABLED=true` am Server, um es unter `/waterline` auszuliefern. Siehe [In den Server integriertes Waterline](/docs/monitoring/#built-in-waterline). Das separate Dienst-Image `durableworkflow/waterline` ist abgekündigt und erhält Sicherheitskorrekturen bis 2027-06-30; wechseln Sie mit dem [Migrationsleitfaden](/docs/waterline-migration/) davon weg.

Der aktuelle Server ist der native Server 3.x (`%%artifact.serverDockerHubImage%%`).
Er läuft als ein Prozess pro Knoten: Er erstellt und prüft sein Datenbankschema beim Start selbst, löst Timer und Zeitpläne aus und führt seine Wartungsdurchläufe selbst aus. Es gibt daher keinen Bootstrap-Job, keinen Queue-Worker, keinen Scheduler und kein Redis. Der PHP-Server 2.x ist bei 2.11.8 eingefroren und erhält keine weiteren Veröffentlichungen.

:::note Bestehende Installationen des PHP-Servers 2.x

PHP Server 2.11.8 ist eingestellt und für die Laravel-Sicherheitshinweise vom November ungepatcht. Dieser Leitfaden behandelt nur den nativen Server; Installation und Betrieb des PHP-2.x-Stacks dokumentiert er nicht mehr. Befolgen Sie, bis ein fest gepinntes PHP-Deployment umgestellt ist, die [Bedingungen und Ingress-/Signatur-Link-Maßnahmen](./polyglot/server.md#retired-php-server-security).

Bestehende PHP-2.x-Installationen können mit `upgrade-takeover` auf den nativen
Server wechseln; folgen Sie dazu dem
[Runbook zur nativen Übernahme](%%artifact.serverTakeoverRunbookUrl%%).
Die Übernahme ist auf dem veröffentlichten 3.0.4-Image (arm64) für Datenbanken
qualifiziert, die PHP 2.11.8 auf SQLite, MySQL 8.0 und PostgreSQL 17 geschrieben
hat. MariaDB, amd64 und Datenbanken aus anderen PHP-Releases (Schema-Layouts
2.8.0–2.11.8) sind nur durch CI mit Builds aus dem Quellcode abgedeckt. Die
Übernahme ist einseitig und erfordert vorab eine Sicherung; PHP muss gestoppt
sein. Sie verweigert Datenbanken und Zustände, die sie nicht übernehmen kann; die
[Ablehnungstabellen](%%artifact.serverTakeoverRunbookUrl%%#refusals)
des Runbooks führen jeden Fall auf. Proben Sie sie zuerst an einer
wiederhergestellten Kopie Ihrer Sicherung. Nach der Übernahme gibt es kein
Rollback auf PHP, und die Übernahme soll in der 3.1.x-Reihe als veraltet
markiert werden. Unter Kubernetes wechselt ein Helm-Release, das noch PHP ausführt, mit Chart 5.x auf den nativen Server, bevor es auf Chart 6 aktualisiert wird; siehe [Helm-Chart für Kubernetes](#helm-chart-for-kubernetes).

:::

## Unterstützungsmatrix der Bereitstellungen {#deployment-support-matrix}

| Weg | Ausgangspunkt | Unterstützt für | Auf diesem Weg nicht zugesagt | Beginn kommerzieller Unterstützung |
| --- | --- | --- | --- | --- |
| Lokale Entwicklung und interne Nichtproduktion | [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) mit `%%artifact.serverImageEnv%%` | Einzelne Entwicklungsmaschine, LAN-Demos, gemeinsames Staging, SDK- und Worker-Integrationstests | Öffentlich erreichbare Produktion, dauerhafte Sicherungsgarantien, strikte Geheimnisrotation, Mehrknoten-Failover | Sie möchten einen funktionierenden Entwicklungsstack in eine Produktionsbetriebsanleitung überführen. |
| Einzelknotenproduktion | [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) mit Produktions-Env-Datei, Volumes für MySQL und Server-Speicher, einem starken gemeinsamen Token plus rollenbezogenen Tokens, Sicherungen, TLS über Reverse Proxy und festgelegten Image-Tags oder -Digests | Eine VM, ein VPS oder interner Docker-Host mit dauerhaftem Workflow-Zustand und einfachem Betriebsmodell | Host-Hochverfügbarkeit, automatisches Datenbank-Failover, regionsübergreifende Wiederherstellung, unterbrechungsfreie große Topologieänderungen | Die Bereitstellung bedient Produktionsverkehr, und Sie möchten Sicherung, Wiederherstellung, Authentifizierung, TLS, Upgrade oder Rollback prüfen lassen. |
| Kleine Clusterbereitstellung | Zwei oder drei native Replikate von `%%artifact.serverDockerHubImage%%` hinter einem zustandslosen Load Balancer wie im [Vertrag für kleine Cluster](https://github.com/durable-workflow/server/blob/main/docs/small-cluster-validation.md), mit einer gemeinsamen externen MySQL- oder PostgreSQL-Datenbank, einem gemeinsamen Volume für die externen Payload-Objekte des Servers und unabhängig skalierten Workern | Horizontale API- und Worker-Kapazität, wenn ein Knoten nicht mehr genügt; Austausch einzelner Replikate innerhalb einer nativen Minor-Reihe nach dem [Vertrag für rollierende Upgrades](/docs/rolling-upgrades) | SQLite-Clustering, Aktiv/Aktiv-Datenbanken mit mehreren Schreibern, rollierende Schema-Upgrades, selbst gehostetes bedienungsfreies regionales Failover, pauschale SLA-Zusagen wie „fünf Neunen“ oder „keine Ausfallzeit“ und selbstständig nutzbares Einregionen-HA-Failover vor bestandener [Veröffentlichungsnachweisprüfung](#release-evidence-status) | Sie benötigen Dimensionierungs-, Ausfallbereichs-, Rollout- oder Wiederherstellungsplanung über mehrere Hosts oder wollen das nachweispflichtige Einregionen-HA-Verhalten beanspruchen. |
| Helm-Chart für Kubernetes | Das [serververwaltete Helm-Chart](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow) aus `oci://ghcr.io/durable-workflow/charts/durable-workflow` mit eigener externer MySQL- oder PostgreSQL-Datenbank, Ingress und Geheimnisverwaltung | Wiederholbarer Produktionsinstallations- und Upgradeweg für den nativen Server: ein Server-Deployment mit Service, Prüfungen und Richtlinienressourcen. Chart 6.0.0 hat `runtime=php` entfernt; eine PHP-2.x-Installation wechselt zuerst mit Chart 5.x auf den nativen Server | Mitgelieferte Persistenz, providerverwaltete Infrastruktur, Aktiv/Aktiv über mehrere Regionen, eigene Operatoren und selbstständig nutzbares Einregionen-HA-Failover vor bestandener [Veröffentlichungsnachweisprüfung](#release-evidence-status) | Sie benötigen providerspezifische Architektur, Kapazität, Wiederherstellung oder Änderungen außerhalb des veröffentlichten Values-Vertrags des Charts. |
| Aktiv/Passiv-Evaluierung über mehrere Regionen | Validierte Einzelknoten- oder Kleinclusterbereitstellung je Region, asynchrone Datenbankreplikation von aktiv zu Standby und geprüfte Failover-/Failback-Betriebsanleitung | Supportbegleitete Architekturbewertung und umgebungsspezifische Probe regionaler Notfallwiederherstellung | Nachgewiesener selbstständig nutzbarer Vertrag, Aktiv/Aktiv über mehrere Regionen, automatisches oder bedienungsfreies regionales Failover, synchrone regionsübergreifende Replikation (RPO=0), aktive regionsübergreifende Sichtbarkeit oder föderierte Suche oder von der Engine erzwungene regionsgebundene Aufgabenwarteschlangen als Routingachse | Bevor Sie in Produktion auf regionsübergreifende Replikation, Failover, Failback, RPO oder RTO vertrauen. |
| Supportbegleitete Topologien | Geprüfter Entwurf für Ihre Umgebung | Selbst gehostetes Aktiv/Passiv oder Aktiv/Aktiv über mehrere Regionen, bedienungsfreies regionales Failover, RPO=0-Replikation zwischen Schreibern, individuelle Sicherheit/Netzwerke, private SLOs, eigene Overlays, Migrationsplanung | Selbstständig nutzbarer Betrieb durch Kopieren und Einfügen | Die Topologie selbst ist Teil des Produktrisikos. |

Die öffentliche Distribution ist bewusst für lokale Entwicklung, Einzelknotenproduktion und kleine Cluster optimiert. Das Helm-Chart ist der Kubernetes-Weg für Teams, die Kubernetes bereits betreiben. Material zu Aktiv/Passiv über mehrere Regionen ist ein supportbegleiteter Evaluierungsleitfaden, siehe [Aktiv/Passiv über mehrere Regionen](#activepassive-multi-region), kein nachgewiesener selbstständig nutzbarer Vertrag. Einregionen-HA-Failover, also Failover der verwalteten Datenbank, Verlust eines API-Knotens oder Workers sowie ein Neustart aller API-Knoten innerhalb einer Region, bleibt supportbegleitet, solange die Prüfung exakter Veröffentlichungsnachweise geschlossen ist. Siehe [Hochverfügbarkeit und Failover in einer Region](#single-region-high-availability-and-failover). Für selbst gehostete Server bleiben Aktiv/Aktiv über mehrere Regionen, automatisches regionales Failover und providerspezifische Validierung verwalteten Kubernetes supportbegleitet. Sie hängen von Ihren Entscheidungen zu Datenbank, Speicher, Netzwerk, Sicherheit, Ausführungsprozessen und Upgrades ab. Das veröffentlichte Helm-Chart ist ein selbstständig nutzbarer Paketierungsweg innerhalb derselben operatorverwalteten Grenzen. Das kommerzielle Supportmodell beschreibt die [Unterstützungsgrenze](/docs/support).

## Nachweise zur Produktionswiederherstellung {#production-recovery-deliverables}

Eine Topologie „produktionsbereit“ zu nennen bedeutet, ihr Wiederherstellungspaket zu veröffentlichen. Containerstart allein genügt nicht. Halten Sie aktuelle Nachweise in derselben Betriebsanleitung wie Bereitstellungsbefehle:

| Weg | Mindestens veröffentlichtes Wiederherstellungspaket |
| --- | --- |
| Einzelknotenproduktion | Sicherungszeitplan, festgelegtes Image oder Digest, Ablageort der Env-/Konfigurationsmomentaufnahme, maximal akzeptierter Wiederherstellungsrückstand und Zeitstempel der letzten erfolgreichen Wiederherstellungsprobe mit Prüfnachweis. |
| Kleine Clusterbereitstellung | Das Einzelknotenpaket plus die erwarteten Auswirkungen beim Verlust eines API-Knotens, eines Worker-Knotens, des gemeinsamen Payload-Volumes oder der gemeinsamen Datenbank; die Schritte zur erneuten Worker-Registrierung nach einer Wiederherstellung; und die dokumentierte Haltung zu rollierendem Upgrade oder vollständiger Unterbrechung für die aktuelle Veröffentlichung. |
| Helm-Chart für Kubernetes | Clusterpaket sowie Chartversion, Values-Revision, Image-Digest, clusterspezifische Verantwortliche für Ingress und Geheimnisse sowie letzte Chart-Upgrade-/Rollback-Probe. |
| Einregionen-HA-Evaluierung (supportbegleitet, solange die Nachweisprüfung geschlossen ist) | Das Cluster- oder Helm-Paket plus Probenachweise für Failover der verwalteten Datenbank, Verlust eines API-Knotens, Verlust eines Workers und einen Neustart aller API-Knoten, jeweils innerhalb des im [Einregionen-HA-Vertrag](#single-region-high-availability-and-failover) veröffentlichten Wiederherstellungsziels und ohne Verlust bestätigter Schreibvorgänge. |
| Aktiv/Passiv-Evaluierung über mehrere Regionen, supportbegleitet | Paket je Region sowie Datenbankreplikations- und Fencing-Entwurf, gemessener Replikationsrückstand, operatorverantwortete RPO/RTO, Hochstufungs- und Failback-Betriebsanleitungen sowie umgebungsspezifische Probenachweise. |

Können Sie dieses Paket nicht auf Anfrage vorlegen, behandeln Sie die Umgebung als Staging, bis der Wiederherstellungsvertrag dokumentiert und geprobt ist. Die [Betriebsgrenzen für Operatoren](/docs/operator-operating-envelope) definieren Wiederherstellungsreihenfolge, Prüfdurchlauf und Probenrhythmus für diese Pakete.

## Sicherheit, Daten und Audit {#security-data-and-audit-posture}

Selbst gehostete Durable-Workflow-Bereitstellungen übernehmen die meisten Sicherheitsmaßnahmen aus Ihrer Betriebsumgebung. Veröffentlichen Sie diese Fakten im selben Veröffentlichungs- oder Betriebspaket wie Image-Tag, Migrationsplan und Wiederherstellungsnachweise:

| Bereich | Sachliche Veröffentlichungsaussage |
| --- | --- |
| Datenverarbeitung | Workflow-Argumente, Ergebnisse, Historie, Memos, Suchattribute, Sichtbarkeitslabels, Befehlskontext, Auditzeilen, Ausnahmemeldungen und Operatornotizen können Kundenanwendungsdaten enthalten. [Workflow-IDs](./defining-workflows/workflow-id.md#ids-are-visible-metadata), Suchattribute und Labels sind operatorsichtbare Metadaten, kein Geheimnisspeicher. Workflow-IDs bleiben Klartext und werden von Nutzdaten-Codecs nicht erfasst. |
| Verschlüsselung | TLS für jede produktive HTTP-Schnittstelle verwenden und [Datenbank-TLS](./polyglot/server-config-reference.md#database-tls) für jede Server-Rolle einschließlich Migrationen konfigurieren. Verschlüsselung ruhender Daten stammt aus Datenbank, Objektspeicher, Dateisystem, Warteschlange, Cache und Secret Manager. Workflow-Paket und Server verschlüsseln nicht automatisch jedes Nutzdatenfeld. |
| Compliance | Open-Source-Paket und selbst gehosteter Server liefern Maßnahmen und Auditnachweise, allein aber keine Compliance-Zertifizierung. Aussagen zu SOC 2, HIPAA, PCI, ISO oder FedRAMP gehören zu Ihrem eigenen Programm. |
| Auditlogs | Workflow-Befehle, Zeitplan-Auditereignisse, Historienexportmetadaten und Dienstaufrufdatensätze liefern dauerhafte Betriebsnachweise. Ohne zusätzliche Komponenten bilden sie kein vollständiges SIEM, DLP-System, unveränderliches externes Hauptbuch oder System zur rechtlichen Aufbewahrung. |
| Unterstützung | Rollenbezogene Zugangsdaten, TLS-Terminierung, Sicherungen, Wiederherstellungsproben und eng begrenzte selbstständig nutzbare Topologien sind hier dokumentiert. Erweiterte Identität, mTLS-Rollout, private Netzwerke, eigene Richtlinienengines, Provider-Compliance und individuelle Topologieprüfung sind supportbegleitet, sofern öffentliche Dokumentation nichts anderes sagt. |

Die Netzwerkausgestaltung muss explizit sein:

- **Webhook-Eingang:** Öffentlichen Endpunkt, Authentifizierungsmethode, Replay- oder Idempotenzstrategie, Timeout, Nutzdatenlimit, vertrauenswürdige Proxy-Header-Konfiguration und Geheimnisrotationsplan dokumentieren.
- **Worker-zu-Backend-Verkehr:** TLS-Prüfung, rollenbezogene Worker-Zugangsdaten, Namespace-Header sowie private Netzwerke oder mTLS beim Überqueren nicht vertrauenswürdiger Netze verwenden. Rotation darf Worker-Tokens keine Operatorfähigkeiten erteilen.
- **Operatorschnittstellen:** Waterline, Operator-APIs des eigenständigen Servers, CLI-Automatisierungsendpunkte und eigene Adminoberflächen durch authentifizierte Sitzungen oder rollenbezogene Dienstzugangsdaten schützen, mit CSRF-Schutz für Browsersitzungen und dokumentierten Proxy-/TLS-Grenzen.

## Veröffentlichte Images {#published-images}

Verwenden Sie für selbst gehostete Server veröffentlichte Images:

- Docker Hub: `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry: `%%artifact.serverGhcrImage%%`
- Digest-Festlegung: `durableworkflow/server@sha256:...` oder `ghcr.io/durable-workflow/server@sha256:...`

Veränderliche Tags nur für lokale Experimente verwenden. Produktions-Env-Dateien sollten ein bestimmtes Versionstag oder Digest festlegen, damit Upgrade und Rollback nachvollziehbar sind. Native Veröffentlichungen haben die Hauptversion 3; die rollierenden Tags `3` und `latest` wandern zu jeder neuen nativen Veröffentlichung, und `2` bleibt auf der letzten PHP-2.x-Veröffentlichung.

## Lokale Entwicklung und interne Nichtproduktion {#local-development-and-internal-non-production}

Verwenden Sie das Compose-Rezept mit veröffentlichtem Image für einen Stack ohne Quellcode: den nativen Server und MySQL. Laden Sie die Datei aus der ausgewählten Veröffentlichung und legen Sie das Image mit `DW_SERVER_IMAGE` fest:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

Compose verweigert den Start, solange `DW_AUTH_TOKEN` nicht gesetzt ist. Die Datei veröffentlicht die API nur auf `127.0.0.1:8080` und veröffentlicht MySQL nicht. Setzen Sie für Fernzugriff `SERVER_BIND_ADDRESS` auf eine geschützte private Schnittstelle.

Prüfen Sie API, Bereitschaft, Clusterermittlung und Worker-Registrierung:

```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/api/ready
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info

curl -X POST http://localhost:8080/api/worker/register \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -d '{"worker_id":"compose-worker","task_queue":"compose","runtime":"python"}'
```

Dieser Weg eignet sich für Entwicklung und internes Staging. Er ist keine Produktionssicherheitsgrenze: Das Beispiel verwendet einen gemeinsamen Token, Standarddienstpasswörter, lokale benannte Volumes und kein TLS.

## Einzelknotenproduktion {#single-node-production}

Verwenden Sie dasselbe Compose-Artefakt mit Produktionskonfiguration außerhalb der Versionskontrolle:

```env
%%artifact.serverImageEnv%%
SERVER_PORT=8080
# Loopback by default. Use a protected private interface for the reverse proxy.
SERVER_BIND_ADDRESS=127.0.0.1

DB_DATABASE=durable_workflow
DB_USERNAME=workflow
DB_PASSWORD=replace-with-random-password
DB_ROOT_PASSWORD=replace-with-random-root-password

DW_AUTH_DRIVER=token
# Required. Native accepts the shared token for every role; keep it secret.
DW_AUTH_TOKEN=replace-with-random-shared-token
DW_WORKER_TOKEN=replace-with-worker-token
DW_OPERATOR_TOKEN=replace-with-operator-token
DW_ADMIN_TOKEN=replace-with-admin-token
```

Der native Server erfordert `DW_AUTH_TOKEN` und verweigert den Start mit
`DW_AUTH_BACKWARD_COMPATIBLE=false`; das gemeinsame Token lässt sich daher nicht deaktivieren.
Behandeln Sie es wie das Admin-Token und geben Sie Workern und Anwendungen die enger gefassten
rollenbezogenen Tokens.

Starten Sie mit dieser Env-Datei:

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

Betreiben Sie den Host als Produktionsdienst:

- TLS, öffentliches Routing, Anfragelogs und IP-Zulassungslisten in einem Reverse Proxy vor dem API-Container platzieren.
- MySQL nicht öffentlich freigeben.
- `DW_WORKER_TOKEN` für Worker, `DW_OPERATOR_TOKEN` für Anwendungs- und Operatorverkehr sowie `DW_ADMIN_TOKEN` für Namespace- und Verwaltungsarbeit verwenden.
- MySQL-Volume vor jedem Image-Upgrade und regelmäßig sichern; es ist die maßgebliche dauerhafte Workflow-Historienquelle. Das Volume `server_storage` enthält die lokalen externen Payload-Objekte des Servers: Sichern Sie es zusammen mit MySQL, denn ein Wiederherstellungspunkt benötigt beide. Siehe das [Verfahren für Sicherung und Wiederherstellung im Selbstbetrieb](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md).
- Genaue Env-Datei, Image-Tag oder Digest und Datenbanksicherung für Wiederherstellungen gemeinsam aufbewahren.

Upgrade-Reihenfolge:

1. MySQL und `server_storage` sichern und aktuelle Image-Referenz festhalten.
2. Ausschließlich `DW_SERVER_IMAGE` ändern.
3. Neues Image mit `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml pull` abrufen.
4. `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` ausführen.
5. Vor dem Wechsel externen Verkehrs `/api/ready`, `/api/cluster/info` und Worker-Registrierung bestätigen.

Der native Server prüft sein Schema beim Start. Patch-Veröffentlichungen innerhalb einer nativen Minor-Linie behalten das Schema bei, daher genügt ein Image-Wechsel. Eine Veröffentlichung, deren Hinweise eine Schemaänderung ankündigen, benötigt zusätzlich den Befehl `schema-upgrade` des Images, ausgeführt nach einer Datenbanksicherung, während alle Server gestoppt sind. Die Server-Referenz enthält aktuelle Compose-Befehlsbeispiele unter [Offizielles Image + Compose](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#official-image--compose).

### Upgrade auf Server 3.10.0 {#native-schema-upgrade-3-10}

Native 3.10.0 benötigt von 3.9.x ein explizites additives Schema-Upgrade.

| Backend | Schemaübergang von 3.9.x |
|---|---|
| SQLite | 13 → 14 |
| PostgreSQL | 14 → 15 |
| MariaDB | 14 → 15 |
| MySQL | 15 → 16 |

Stoppen Sie alle Server-Replikate, lassen Sie die Datenbank laufen und sichern Sie Datenbank sowie externen Payload-Speicher. Wählen Sie das 3.10.0-Image und führen Sie dessen `schema-upgrade` einmal aus, bevor alle Replikate mit derselben Version neu starten. Prüfen Sie Readiness, gemeldete Version und Worker-Registrierung. Der Start aktualisiert kein altes Schema automatisch. Ältere Versionen benötigen auch die Zwischenschritte. Die [veröffentlichten 3.10.0-Upgrade-Anweisungen](https://github.com/durable-workflow/server/releases/tag/3.10.0#upgrade-and-rollback) enthalten die Compose-Befehle. Worker-Protokoll 1.20 und Control Plane 2 bleiben unverändert.

Die nullable Schedule-Zusammenfassung wird nicht aus alten Action-Arrays nachgetragen. Bestehende Schedules bleiben unverfügbar, bis ein zuständiger Übergang eine gültige Zusammenfassung aufzeichnet; siehe [Dispatch-Summary-Autorität](./polyglot/server-api-reference.md#schedule-dispatch-summary). MySQL und MariaDB setzen unterbrochene Upgrades fort; SQLite und PostgreSQL wenden den Schritt transaktional an. Rollback auf ein älteres Binary erfordert die Wiederherstellung der Datenbank- und Speicher-Sicherung vor dem Upgrade. Führen Sie kein älteres Binary mit dem neueren Schema aus.

### Upgrade auf Server 3.9.2 {#native-schema-upgrade-3-9}

Ein Upgrade von native 3.8.x oder früher erfordert auf jedem Backend ein Schema-Upgrade. Server 3.9.1 fügt die leere Tabelle `dw_command_intents` hinzu:

| Backend | Schemaübergang von 3.8.x |
|---|---|
| SQLite | 12 → 13 |
| PostgreSQL | 13 → 14 |
| MariaDB | 13 → 14 |
| MySQL | 14 → 15 |

Stoppen Sie alle Server-Replikate, lassen Sie die Datenbank laufen, sichern Sie Datenbank und Server-Speicher und wählen und laden Sie dann das Image 3.9.2. Führen Sie dessen `schema-upgrade` einmal aus, bevor alle Replikate auf derselben Version neu starten. Server aktualisiert ein vorhandenes Schema nicht beim Start: Ein altes Schema wird mit `native_schema_upgrade_required` abgelehnt. Prüfen Sie danach Readiness, gemeldete Version und Worker-Registrierung. Die [qualifizierte Release-Anleitung für 3.9.2](https://github.com/durable-workflow/server/releases/tag/3.9.2#upgrade-and-rollback) enthält die Compose-Befehle ohne Quellcode-Checkout.

MySQL und MariaDB setzen unterbrochene Upgrades fort; SQLite und PostgreSQL führen den Schritt transaktional aus. Ein Rollback auf 3.8.x erfordert das Backup: 3.8.0 lehnt die aktualisierte Datenbank mit `native_schema_newer_than_binary` ab. Von 3.9.0 oder 3.9.1 ist kein weiterer Schemaschritt nötig: Replikate stoppen, sichern, neues Image wählen, neu starten und Readiness, Version sowie Worker-Registrierung prüfen. Physisches Schema und vorhandene Command-/Intent-Zeilen bleiben unverändert. Ein Rollback auf 3.9.1 nutzt dasselbe Schema, stellt aber Unicode-Key-/Belegmetadatenfehler wieder her und entfernt die Beobachtungseigentümer-Härtung. Von älteren Versionen führt `schema-upgrade` auch die vorherigen Schritte aus, gegebenenfalls einschließlich des [JSON-Neuaufbaus aus 3.7](#native-schema-upgrade-3-7). Worker-Protokoll 1.20 und Control Plane 2 bleiben unverändert.

### Upgrade auf Server 3.8.0 {#native-schema-upgrade-3-8}

Server 3.8.0 benötigt auf jedem Backend ein natives Schema-Upgrade. Es fügt eine nur native Tabelle hinzu, `dw_task_queue_pauses`, die leer angelegt wird:

| Backend    | Schema  |
|------------|---------|
| SQLite     | 11 → 12 |
| PostgreSQL | 12 → 13 |
| MariaDB    | 12 → 13 |
| MySQL      | 13 → 14 |

Der Schritt legt nur die Tabelle an; er schreibt keine Zeilen um und dauert wenige Sekunden. Ein Server aktualisiert sein Schema nie beim Start: Ein Server 3.8.0, der auf dem früheren Schema gestartet wird, verweigert den Start mit `native_schema_upgrade_required`. Für die Compose-Bereitstellung auf einem einzelnen Knoten:

1. Stoppen Sie den Server und lassen Sie MySQL weiterlaufen:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Sichern Sie MySQL und `server_storage` und halten Sie die aktuelle Image-Referenz fest. Diese Sicherung ist der einzige Weg zurück zu 3.7.x.
3. Ändern Sie `DW_SERVER_IMAGE` auf das 3.8.0-Image, rufen Sie es ab und führen Sie `schema-upgrade` einmal aus:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   Von 3.7.x auf MySQL meldet der Befehl `"from_schema_version":13,"schema_version":14,"status":"upgraded"`. Erneut auf einer aktuellen Datenbank ausgeführt, meldet er `"status":"current"`.
4. Starten Sie den Server mit `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` und bestätigen Sie dann `/api/ready`, `/api/cluster/info` (`version` ist `3.8.0`) und die Worker-Registrierung.

Teilen sich mehrere Server eine Datenbank, stoppen Sie alle vor Schritt 3 und starten Sie sie danach alle mit 3.8.0. Auf MySQL und MariaDB wird ein unterbrochenes Upgrade fortgesetzt, wenn Sie `schema-upgrade` erneut ausführen; SQLite und PostgreSQL führen das Upgrade in einer einzigen Transaktion aus. Ein Rollback auf 3.7.x erfordert die Sicherung: Ein 3.7.0-Server verweigert die aktualisierte Datenbank mit `native_schema_newer_than_binary`. Das Worker-Protokoll bleibt bei `1.20` und die Steuerungsebene bei Version `2`.

Von einer früheren Veröffentlichung aus wendet `schema-upgrade` des 3.8.0-Images im selben Lauf alle früheren Schritte an. Auf MySQL ab 3.5.x oder 3.6.x (Schema 12) gehört dazu der [JSON-Umbau von 3.7.0](#native-schema-upgrade-3-7) mit seiner Ausfallzeit von etwa 2 Minuten pro Million History-Zeilen. Von 3.4.x oder früher gehört dazu der [Schemaschritt für 3.5.0](#native-schema-upgrade-3-5).

Auf MySQL, MariaDB und PostgreSQL speichert jede Pool-Verbindung jetzt bis zu 200 Prepared Statements im Cache. Auf MySQL zählen die Prepared Statements aller Clients gegen das serverweite `max_prepared_stmt_count` (Standard 16382). Ein nativer Knoten hat 4 Pool-Verbindungen, halten Sie also `nodes × 4 × 200` plus die Statements anderer Clients innerhalb dieses Limits; ein MySQL-Server mit Standardeinstellungen reicht für etwa 20 native Knoten. Für mehr erhöhen Sie `max_prepared_stmt_count` oder verkleinern den Cache mit `DW_NATIVE_DB_STATEMENT_CACHE_CAPACITY` (oder `statement-cache-capacity` in `DB_URL`), einer ganzen Zahl von 0 bis 4095. Ein Server mit einem ungültigen Wert oder zwei unterschiedlichen Werten verweigert den Start. `Prepared_stmt_count` in `SHOW GLOBAL STATUS` meldet die aktuelle Nutzung.

Server 3.8.0 ermöglicht es einem Operator außerdem, die Zuteilung von Aktivitäten auf einer Task-Queue anzuhalten und fortzusetzen, angekündigt als `capabilities.task_queue_activity_dispatch_pause` (siehe die [Versionshinweise zu 3.8.0](https://github.com/durable-workflow/server/releases/tag/3.8.0)). Der native Redrive verwendet jetzt vor dem fehlgeschlagenen Schritt aufgezeichnete Seiteneffekte und Versionsmarker mit ihren ursprünglichen Payloads und Zeiten wieder.

### Upgrade auf Server 3.7.0 {#native-schema-upgrade-3-7}

Server 3.7.0 speichert JSON-Dokumente in MySQL als exakten Text, sodass Gleitkommazahlen (Doubles) jede Ziffer behalten. Nur MySQL ändert sich: Sein natives Schema wechselt von 12 auf 13, und seine 75 `json`-Spalten in 36 Tabellen werden zu `LONGTEXT` (`utf8mb4_bin`) mit einer erzwungenen `json_valid`-Prüfung, ein `ALTER TABLE` pro Tabelle. Bereits gespeicherte Dokumente behalten die bisherige Darstellung von MySQL. Ein Server 3.7.0, der auf MySQL-Schema 12 gestartet wird, verweigert den Start mit `native_schema_upgrade_required`.

MariaDB und PostgreSQL bleiben bei Schema 12 und SQLite bei 11, daher läuft eine 3.5.0- oder 3.6.0-Datenbank auf diesen Systemen unverändert mit 3.7.0: Ändern Sie nur `DW_SERVER_IMAGE` und folgen Sie der oben beschriebenen Upgrade-Reihenfolge. Ein Rollback auf 3.6.0 ist dort nur ein Image-Wechsel. Von 3.4.x oder früher benötigt jede Datenbank zusätzlich den [Schemaschritt für 3.5.0](#native-schema-upgrade-3-5); führen Sie ihn mit dem 3.7.0-Image aus, dessen `schema-upgrade` auch die früheren Schritte anwendet.

Auf MySQL ist der Server während des gesamten Upgrades nicht verfügbar. Gemessen auf MySQL 8.0 mit 2 CPUs und dem Standard-Pufferpool dauert es etwa 2 Minuten pro Million History-Zeilen. Für die Compose-Bereitstellung auf einem einzelnen Knoten:

1. Stoppen Sie den Server und lassen Sie MySQL weiterlaufen:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Sichern Sie MySQL und `server_storage` und halten Sie die aktuelle Image-Referenz fest. Diese Sicherung ist auf MySQL der einzige Weg zurück zu 3.6.0.
3. Ändern Sie `DW_SERVER_IMAGE` auf das 3.7.0-Image, rufen Sie es ab und führen Sie `schema-upgrade` einmal aus:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   Auf MySQL gibt der Befehl die Schemaversionen vorher und nachher aus, zum Beispiel `"from_schema_version":12,"schema_version":13,"status":"upgraded"`. Erneut auf einer aktuellen Datenbank ausgeführt, meldet er `"status":"current"`.
4. Starten Sie den Server mit `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` und bestätigen Sie dann `/api/ready`, `/api/cluster/info` (`version` ist `3.7.0`) und die Worker-Registrierung.

Ein unterbrochenes Upgrade wird Tabelle für Tabelle fortgesetzt, wenn Sie `schema-upgrade` erneut ausführen. Ein Rollback auf 3.6.0 erfordert auf MySQL die Sicherung: Ein 3.6.0-Server verweigert die aktualisierte Datenbank mit `native_schema_newer_than_binary`. Das Worker-Protokoll bleibt bei `1.20` und die Steuerungsebene bei Version `2`.

Server 3.7.0 ändert außerdem den nativen Redrive (siehe die [Versionshinweise zu 3.7.0](https://github.com/durable-workflow/server/releases/tag/3.7.0)): Beim Start gesetzte Memos und Suchattribute werden auf den Nachfolger übernommen, und `describe` meldet `actions.can_redrive` und `actions.redrive_blocked_reason`.

### Upgrade auf Server 3.5.0 {#native-schema-upgrade-3-5}

Server 3.5.0 fügt eine nur native Tabelle hinzu, `dw_run_command_contracts`. Das native Schema wechselt auf MySQL, MariaDB und PostgreSQL von 11 auf 12 und auf SQLite von 10 auf 11. Das Upgrade legt die Tabelle und ihren Index an und schreibt keine Zeilen um. Server 3.4.x hat dasselbe Schema wie 3.3.x, daher ist dies von 3.3.x oder 3.4.x aus der einzige Schemaschritt. Ein Server 3.5.0, der auf dem früheren Schema gestartet wird, verweigert den Start mit `native_schema_upgrade_required`.

Für die Compose-Bereitstellung auf einem einzelnen Knoten:

1. Stoppen Sie den Server und lassen Sie MySQL weiterlaufen:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Sichern Sie MySQL und `server_storage` und halten Sie die aktuelle Image-Referenz fest. Diese Sicherung ist der einzige Weg zurück zu 3.4.x.
3. Ändern Sie `DW_SERVER_IMAGE` auf das 3.5.0-Image, rufen Sie es ab und führen Sie `schema-upgrade` einmal aus:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   Der Befehl gibt die Schemaversionen vorher und nachher aus, zum Beispiel `"from_schema_version":11,"schema_version":12,"status":"upgraded"`. Erneut auf einer aktuellen Datenbank ausgeführt, meldet er `"status":"current"`.
4. Starten Sie den Server mit `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` und bestätigen Sie dann `/api/ready`, `/api/cluster/info` (`version` ist `3.5.0`) und die Worker-Registrierung.

Auf MySQL und MariaDB wird ein unterbrochenes Upgrade fortgesetzt, wenn Sie `schema-upgrade` erneut ausführen. Ein Rollback auf 3.4.x erfordert die Sicherung: Ein 3.4.x-Server verweigert die aktualisierte Datenbank mit `native_schema_newer_than_binary`. Von 3.0.x bis 3.2.x wendet derselbe Befehl auch die früheren Schritte aus dem nächsten Abschnitt an. Das Worker-Protokoll bleibt bei `1.20` und die Steuerungsebene bei Version `2`.

Was sich für laufende Workflows ändert, steht in den [Versionshinweisen zu 3.5.0](https://github.com/durable-workflow/server/releases/tag/3.5.0): Updates für Ausführungen, die gestartet wurden, bevor ihr Worker sich registriert hat, binden jetzt den Vertrag dieses Workers, statt abgelehnt zu werden; Sticky Execution mit History-Suffixen; und abgelaufene Ausführungen werden von der Wartungsschleife jede Minute bereinigt.

### Upgrade von Server 3.0.x auf 3.3.2 {#native-schema-upgrade-3-0-to-3-3}

Dies sind die früheren Schemaschritte. Wenn Sie von 3.0.x direkt auf 3.5.0 wechseln, verwenden Sie in Schritt 3 das 3.5.0-Image. Sein `schema-upgrade` wendet diese Schritte und den Schritt für 3.5.0 gemeinsam an, und die Hinweise unten zu PostgreSQL-Indexaufbau und Fortsetzung auf MySQL gelten weiterhin.

Server 3.3.2 liegt drei Minor-Veröffentlichungen nach 3.0.x und ändert das native Schema. Auf MySQL, MariaDB und PostgreSQL wechselt es von Version 8 (3.0.x und 3.1.0) über 10 (3.2.0) auf 11 (3.3.0 bis 3.3.2). Auf SQLite wechselt es von 8 auf 10. Ein Server aktualisiert sein Schema nie beim Start: 3.3.2 verweigert auf einer Datenbank mit Version 8 den Start mit `native_schema_upgrade_required`, daher kann der neue Server nicht starten, wenn nur `DW_SERVER_IMAGE` geändert wird. Der Befehl `schema-upgrade` des 3.3.2-Images aktualisiert eine Datenbank mit Version 8 direkt. Die [Upgrade-Hinweise zu 3.3.0](https://github.com/durable-workflow/server/blob/3.3.2/docs/releases/3.3.0.md#upgrade) beschreiben den Schritt, und die [Hinweise zu Chart 1.1.0 / Server 3.3.2](%%artifact.helmChartUpgradeUrl%%#chart-110--server-332-native) des Helm-Charts führen die Schemaschritte und die Laufzeitänderungen von 3.0.5 auf 3.3.2 auf.

Für die Compose-Bereitstellung auf einem einzelnen Knoten:

1. Stoppen Sie den Server und lassen Sie MySQL weiterlaufen:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Sichern Sie MySQL und `server_storage` und halten Sie die aktuelle Image-Referenz fest. Diese Sicherung ist der einzige Weg zurück zu 3.0.x.
3. Ändern Sie `DW_SERVER_IMAGE` auf das 3.3.2-Image, rufen Sie es ab und führen Sie `schema-upgrade` einmal aus:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   Der Befehl gibt das Backend und die Schemaversionen vorher und nachher aus, zum Beispiel `"from_schema_version":8,"schema_version":11,"status":"upgraded"`. Auf einer bereits aktuellen Datenbank prüft er nur das Schema.
4. Starten Sie den Server mit `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait` und bestätigen Sie dann `/api/ready`, `/api/cluster/info` (`version` ist `3.3.2`) und die Worker-Registrierung.

- **PostgreSQL:** Die Schritte zu Version 10 und 11 erstellen ihre Indizes mit einem einfachen `CREATE INDEX`, das Schreibzugriffe auf `workflow_tasks` blockiert, bis der Aufbau abgeschlossen ist. Planen Sie bei einer großen Tabelle `workflow_tasks` die Ausfallzeit dafür ein.
- **MySQL und MariaDB:** DDL wird dort eigenständig committet, daher markiert das Upgrade die Datenbank bis zu seinem Abschluss als im Upgrade befindlich, und jeder Server verweigert sie währenddessen mit `native_schema_upgrade_incomplete`. Wird ein Upgrade unterbrochen, führen Sie `schema-upgrade` erneut aus, um es fortzusetzen.
- **Ein Rollback erfordert die Sicherung.** Es gibt kein Schema-Downgrade. Ein 3.0.x-Server verweigert eine aktualisierte Datenbank mit `native_schema_newer_than_binary`. Um zurückzuwechseln, stellen Sie die in Schritt 2 erstellte Sicherung wieder her, wodurch alles danach Geschriebene verworfen wird, und starten dann das 3.0.x-Image.

Das Worker-Protokoll bleibt bei `1.20` und die Steuerungsebene bei Version `2`.

## Kleine Clusterbereitstellungen {#small-clustered-deployments}

Arbeiten Sie die [Checkliste für mehrere Knoten](./multi-node-checklist.md) durch, bevor Sie einen zweiten Knoten hinzufügen.

Ein kleiner Cluster ist eine maßvolle Erweiterung des Einzelknotenmodells. Jedes native Server-Replikat führt API und Wartung in einem Prozess aus; der Cluster hat daher keinen Bootstrap-Job, keinen Queue-Worker, keinen Scheduler und kein Redis. Der selbstständig nutzbare Vertrag ist bewusst eng gefasst; das Serverrepository hält ihn mit seinem CI-Harness im [Vertrag für kleine Cluster](https://github.com/durable-workflow/server/blob/main/docs/small-cluster-validation.md) fest:

- Betreiben Sie 2–3 native Server-Replikate hinter einem zustandslosen L4- oder L7-Load-Balancer. Health, Bereitschaft, Clustererkennung, Worker-Registrierung, Abfragen von Workflow-Aufgaben und deren Abschluss müssen ohne Sticky Sessions funktionieren.
- Verwenden Sie eine gemeinsame externe MySQL- oder PostgreSQL-Datenbank für die dauerhafte Historie. SQLite ist nur für einzelne Knoten gedacht und kein Persistenz-Backend für Cluster.
- Bereiten Sie das Schema einmal vor dem Start des ersten Replikats mit dem Befehl `schema-bootstrap` des Images vor, so wie es der Dienst `schema-plan` in [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) tut. Replikate prüfen das Schema beim Start und verweigern eine Datenbank, die ein Upgrade benötigt.
- Geben Sie jedem Replikat dasselbe gemeinsame Volume unter `/app/storage` für externe Payload-Objekte und sichern Sie es zusammen mit der Datenbank.
- Skalieren Sie externe SDK-Worker unabhängig von den API-Knoten. Worker können auf eigenen Hosts oder Prozessen laufen, sollten aber mit dem lastverteilten API-Endpunkt statt mit einem festen Knoten sprechen.
- Verbinden Sie den Load Balancer mit `GET /api/ready`, nicht nur mit `/api/health`.
- Wählen Sie für jede Veröffentlichung eine Rollout-Haltung. Patch-Veröffentlichungen innerhalb einer nativen Minor-Reihe behalten das Schema, sodass Sie Replikate einzeln nach dem [Vertrag für rollierende Upgrades](/docs/rolling-upgrades) austauschen können. Eine Veröffentlichung, deren Hinweise eine Schemaänderung ankündigen, erfordert ein Upgrade mit vollständiger Unterbrechung: Stoppen Sie alle Replikate, sichern Sie Datenbank und Payload-Volume, führen Sie `schema-upgrade` einmal aus und starten Sie die Replikate dann mit dem neuen Image.
- Behandeln Sie Datenbank und Payload-Volume als primäre Ausfallbereiche. Die Server-Container sind ersetzbar, die Persistenzschichten nicht.

Alle Replikate sollten dieselben Authentifizierungstokens, dasselbe Image, dieselbe Payload-Codec-Konfiguration, dieselbe Datenbankverbindung und dasselbe Payload-Volume verwenden. Geben Sie jedem Replikat eine eindeutige `DW_SERVER_ID`, damit Protokolle und Payload-Erkennung die Knoten unterscheiden können.

Die nicht unterstützten Grenzen sind ausdrücklich: SQLite-Clustering, Aktiv/Aktiv-Datenbanken mit mehreren Schreibern, rollierende Schema-Upgrades, selbst gehostetes bedienungsfreies regionales Failover und pauschale SLA-Zusagen wie „fünf Neunen“ oder „keine Ausfallzeit“ benötigen eine eigene Validierung oder einen supportbegleiteten Entwurf, bevor Sie sich darauf verlassen. Material zu Aktiv/Passiv über mehrere Regionen ist ebenfalls supportbegleitetes Evaluierungsmaterial; siehe [Aktiv/Passiv über mehrere Regionen](#activepassive-multi-region) unten. Einregionen-HA-Failover, also Failover der verwalteten Datenbank, Verlust eines API-Knotens oder Workers und ein Neustart aller API-Knoten innerhalb einer Region, ist ein supportbegleiteter Evaluierungsvertrag, bis die Nachweisprüfung bestanden ist; Wiederherstellungsziele der Engine, Bereitschaftsregeln während eines Failovers und die zum Öffnen dieser Prüfung nötigen Nachweise stehen unter [Hochverfügbarkeit und Failover in einer Region](#single-region-high-availability-and-failover).

Dieser Weg ist selbstständig nutzbar, wenn Ihr Team bereits ein klares Modell für VM, Netzwerk, Datenbank, gemeinsamen Speicher, Sicherung und Load Balancer hat. Er wird supportbegleitet, wenn Sie Hilfe bei diesen Grenzen, der Kapazität, der Rollout-Reihenfolge oder Wiederherstellungsverfahren benötigen.

## Timeout-Budgets für Worker-Long-Polling {#worker-long-poll-timeout-budgets}

Ein gesunder Poll kann bis zum Ende der Serverwartezeit ohne Daten bleiben. Planen Sie diese Stille im HTTP-Client des Workers, ausgehenden Proxy, Service-Mesh, öffentlichen Load-Balancer, Ingress und jedem Reverse-Proxy vor der API ein. Worker-Polls nutzen den gemeinsamen API-Ingress. Eine separate Matching-Rolle umgeht diese Stationen nicht.

| Budget | Begrenzter Bereich |
| --- | --- |
| Poll-Dauer des Servers | Die Wartezeit auf Arbeit bis zur leeren Antwort. `timeout_seconds` der Anfrage überschreibt `DW_WORKER_POLL_TIMEOUT`. Die Variable gilt bei ausgelassenem Feld und ist keine Obergrenze für SDK-Polls. Das Protokoll erlaubt bis zu 60 Sekunden. |
| Verbindungs- / Pool-Timeout des Clients | Verbindung aufbauen oder aus dem Pool erhalten. Diese Phasen müssen nicht die ganze stille Poll-Dauer umfassen. |
| Lese- / Gesamt-Timeout des Clients | Auf Antwortbytes warten oder die ganze Operation begrenzen, wenn der Transport eine Gesamtgrenze bietet. Ergänzen Sie die Serverwartezeit um Verbindungs-, Scheduling- und Antwortspielraum. Ein Lese-Timeout kann nur die Pause zwischen Datenblöcken messen. |
| Idle- / Upstream-Lese- / Anfrage-Timeout der Zwischenstationen | Jede Grenze für aktive Anfragen an jeder Station muss den regulären Poll und seine Antwort erlauben. Keepalive zwischen Anfragen begrenzt etwas anderes. |
| Shutdown / Aufruferfrist | Shutdown-Budget des Workers und ursprüngliche Aufrufer- oder Abfrageautorität bleiben harte Grenzen. Brechen Sie innerhalb dieser Grenzen ab oder schließen Sie ab. Verlängern Sie keine Abfragefrist für Proxy oder Wiederholung. |

Prüfen Sie die Berechnung des installierten SDKs. Die unten verifizierte Python-Version fordert bei positiver Wartezeit höchstens 60 Serversekunden an und ergänzt mindestens fünf Sekunden je HTTP-Phase. Der Worker pollt standardmäßig 35 Sekunden, was normalerweise 40 Sekunden für diese Phasen ergibt. Eine Zwischenstation mit 30 Sekunden Leselimit kann daher einen regulären Standard-Poll abbrechen. PHP und Rust haben eigene Vorgaben und Wiederholungsregeln. Weder Pythons Spielraum noch gRPC-Keepalive ist universell. Siehe [PHP](https://php.durable-workflow.com/), [Python](https://python.durable-workflow.com/), [Rust](https://rust.durable-workflow.com/) und die [Matching-Referenz](./polyglot/task-matching-dispatch.md).

Normale Control-Plane-Aufrufe mit `Client` im PHP SDK **3.2.0** geben keine standardmäßige HTTP-Gesamtfrist vor; siehe die [verifizierte Timeout-Lücke PHP #203](https://github.com/durable-workflow/sdk-php/issues/203). Konfigurieren Sie dafür einen begrenzten HTTP-Client und erhalten Sie die ursprüngliche Aufruferfrist. Ein Worker-Poll-Timeout begrenzt nicht jede SDK-Anfrage.

PHP SDK **3.4.0 oder neuer** ergänzt für gewöhnliche Control-HTTP-Anfragen des SDK-eigenen Transports ein **standardmäßiges Gesamtzeitlimit von 60 Sekunden**; setzen Sie `requestTimeoutSeconds` auf einen endlichen Wert von mindestens `0.001` Sekunden. Diese SDK-eigenen Zeitüberschreitungen tragen `reason=request_timeout` und `status=0`. Das SDK versucht einmal: Eine Änderung mit Timeout kann bereits angenommen sein; prüfen Sie ursprüngliche Identität/Ergebnis vor erneutem Senden. Injizierte Clients/Transporte behalten ihre Timeout-Policy und lassen sich nicht mit dieser Option kombinieren. Die Anfragegrenze ersetzt keine Worker-Long-Poll-, Payload-Transfer- oder Workflow/Aufrufer-Fristen. Prüfen Sie `composer.lock`: Diese Mindestversion ändert nicht die gewählte Installationskombination. Siehe [HTTP-Einrichtung](https://php.durable-workflow.com/getting-started/client-setup/) und [normale Installationsabnahme 3.4.0](https://github.com/durable-workflow/sdk-php/issues/203#issuecomment-6363909756).

### Verifiziertes Beispiel mit kurzem Poll {#verified-poll-timeout-example}

Ein isolierter Test nutzte veröffentlichte Python SDK **2.9.0**, PHP Server **2.11.0** und Nginx **1.30.5** mit leerer Warteschlange. Beide Zellen behielten **3 Sekunden** Poll-Dauer, **8 Sekunden** HTTPX connect/read/write/pool und **10 Sekunden** äußere Aufruferfrist. Nur Nginx’ Upstream-Lese-Timeout änderte sich:

| Einstellung der Zwischenstation | Beobachtete Antwort |
| --- | --- |
| `proxy_read_timeout 1s` | Nach etwa einer Sekunde Warten auf den Upstream-Antwortheader lieferte Nginx HTTP **504**. Das SDK meldete `ServerError`. |
| `proxy_read_timeout 8s` | Der reguläre stille Poll endete nach etwa drei Sekunden mit HTTP **200**, `task: null` und `poll_status: empty`. |

Die Servervorgabe betrug in beiden Zellen absichtlich eine Sekunde; die expliziten drei Sekunden der Anfrage galten trotzdem. HTTP-Versuche waren auf einen begrenzt, damit der erste Fehler sichtbar blieb. Das ist ein Funktionstest, keine Kapazitäts- oder Produktionsdimensionierung. Die [Qualifikation in #267](https://github.com/durable-workflow/durable-workflow.github.io/issues/267) enthält genaue Images, Anfragen und Proxy-Logs.

Setzen Sie bei Nginx ein passendes Upstream-Lesebudget im bestehenden Location-Block der Worker-Polls. Die folgenden acht Sekunden gehören zu diesem Drei-Sekunden-Beispiel:

```nginx
proxy_connect_timeout 2s;
proxy_read_timeout 8s;
```

[Nginx misst `proxy_read_timeout` zwischen Upstream-Lesevorgängen](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_read_timeout). [HTTPX unterscheidet Verbindung, Lesen, Schreiben und Pool](https://www.python-httpx.org/advanced/timeouts/). Acht Sekunden je Phase sind keine achtsekündige Gesamtfrist. Setzen Sie nötigenfalls eine ausdrückliche äußere Frist. Andere Proxys und Anbieter verwenden andere Namen und Bedeutungen. Prüfen Sie den ganzen Weg mit dem tatsächlichen SDK: Ein erhöhtes Ingress-Limit korrigiert keine kürzere Grenze an anderer Stelle.

### Antworten vor einem Worker-Neustart diagnostizieren {#diagnose-poll-disconnects}

- **Regulärer leerer Poll:** Die Laufzeitumgebung antwortet erfolgreich ohne Task. In der verifizierten Version lautet der rohe Status `poll_status: empty`. Pollen Sie normal weiter.
- **Abbruch durch eine Zwischenstation:** Transportausnahme, Verbindungsreset oder Proxy-502/504 können vor dem regulären Warteende auftreten. Vergleichen Sie SDK-Fehler und Dauer mit Proxy-/Upstream-Logs. Gesunde Readiness und spätere erfolgreiche Polls schließen eine Fehlkonfiguration nicht aus.
- **Runtime nicht verfügbar:** Prüfen Sie strukturierten Grund und Readiness für Datenbank, Cache und Admission. Eine HTML-Gateway-Fehlerseite ist keine typisierte Ablehnung der Laufzeitumgebung.
- **Namespace- oder Poll-Admission verweigert:** Prüfen Sie Grund, Namespace/Queue und Wiederholungsabstand, einschließlich HTTP 429. Ein höherer Idle-Timeout schafft weder Kapazität noch Berechtigung.

Eine Wiederverbindung beweist keine gesunde ursprüngliche Proxy-Konfiguration. Prüfen Sie tatsächliche weitere Polls und Task-Abschlüsse; halten Sie bei anhaltenden Fehlern Klasse, Queue, Zeitpunkt und Häufigkeit fest. Ein vereinzelter Abbruch erfordert keinen Prozessneustart. Der Python-Client kann nach HTTP-Timeout-Wiederholungen auch `poll_status: timeout` erzeugen. Dieser Wert allein beweist keine leere Runtime-Antwort durch den Proxy. Trennen Sie Transportwiederholungen, Aktivitätswiederholungen, Run-Fristen und Abfrageautorität.

## SQL-Verbindungsbudgets {#sql-connection-budgets}

Planen Sie Datenbanksitzungen, bevor Sie API-Replikate hinzufügen oder bei einem
[Rolling Upgrade](/docs/rolling-upgrades) alte und neue Prozesse überlappen
lassen. Eine Datenbank kann ihre Verbindungsgrenze erreichen, obwohl noch CPU
frei ist. Diese Grenze ist unabhängig von Schreib-/Commit-Latenz,
HTTP-Anfragekapazität und dem Wachstum gespeicherter Daten.

### Alle Prozesse mit SQL-Verbindungen erfassen {#count-every-sql-owning-process}

Ein nativer Serverprozess der Version 3.x öffnet höchstens vier Datenbankverbindungen, und ein laufender Befehl `schema-bootstrap`, `schema-upgrade` oder eine Übernahme öffnet eine weitere. Planen Sie vier Sitzungen pro nativem Server-Replikat bei der höchsten Replikatanzahl ein, einschließlich jedes Replikats, das ein Rollout hinzufügt, bevor es ein altes entfernt, sowie diese Clients:

| Rolle | Was zu zählen ist |
| --- | --- |
| Server-Replikate | Vier Sitzungen pro laufendem Replikat, alt und neu, während der größten geplanten Überlappung. |
| Schema- und Betriebswerkzeuge | `schema-bootstrap`, `schema-upgrade`, Übernahme, Sicherungen, Monitoring und interaktive SQL-Clients, die sich mit der Bereitstellung überschneiden können. Zählen Sie bewusst parallel laufende Befehle gesondert. |
| SDK-Clients und Worker | Normalerweise keine direkten Sitzungen zur Serverdatenbank, da die SDKs für Go, PHP, Python, Rust und TypeScript im Dienstmodus HTTP verwenden. Fügen Sie Verbindungen nur hinzu, wenn Ihr Aktivitäts- oder sonstiger Anwendungscode tatsächlich mit dieser Datenbank verbunden ist. |

### Konservatives Beispiel für ein Rolling Upgrade {#a-conservative-rolling-upgrade-example}

Dies ist ein Planungsbeispiel, **keine gemessene Kapazität**. Angenommen werden ein Datenbanklimit von 120 Client-Sitzungen, zehn Sitzungen für andere Anwendungen und fünfzehn für Wiederherstellungs- und Administrationszugriff reservierte Sitzungen. Damit bleiben 95 für diese Bereitstellung.

| Spitzenüberlappung | Berechnung | Geplante Sitzungen |
| --- | --- | ---: |
| Server-Replikate einschließlich eines Rollout-Zuschlags | `(3 + 1) × 4` | 16 |
| Schemabefehl | `1 × 1` | 1 |
| Sicherung, Monitoring und andere freigegebene Werkzeuge | Ausdrückliche Zuteilung | 4 |
| **Zwischensumme der Bereitstellung** | | **21** |
| Nicht zugeteilte Reserve der Bereitstellung | `95 − 21` | 74 |

Der feste Pool hält die Sitzungszahl des nativen Servers klein, sodass das Limit selten durch die Replikatanzahl selbst erreicht wird. Berechnen Sie das Budget neu, wenn Sie Replikatanzahl, Rollout-Zuschlag oder Werkzeuge mit Zugriff auf die Datenbank ändern, und bedenken Sie, dass andere Anwendungen auf demselben Datenbankserver auf dasselbe Limit angerechnet werden. Eine Erhöhung von `max_connections` erfordert außerdem eine Prüfung von Datenbankspeicher und Last.

### Budget beobachten und durchsetzen {#observe-and-enforce-the-budget}

1. Erfassen Sie das wirksame Verbindungslimit der Datenbank, fremde Clients und den reservierten Wiederherstellungszugriff. Legen Sie ausdrückliche Höchstwerte für API-Replikate und Prozesse sowie den Rollout-Zuschlag fest. Berücksichtigen Sie überlappende Replikatgenerationen und Werkzeuge.
2. Messen Sie auf einer isolierten Kopie mit Ihrem genauen veröffentlichten Image und Ihrer Konfiguration die Sitzungen im Leerlauf, bei gehaltenen Polls, beim Abschluss echter Arbeit und während einer begrenzten Überlappung von Alt und Neu. Beziehen Sie Leerlaufsitzungen und den Monitor selbst ein. PostgreSQL stellt `pg_stat_activity` bereit, MySQL `information_schema.PROCESSLIST`. Verwenden Sie eine passend beschränkte Monitoring-Rolle und exportieren Sie keine SQL-Texte oder Payloads.
3. Vergleichen Sie die beobachteten Sitzungen je Anwendungsbenutzer und Datenbank mit der angegebenen Zuteilung pro Prozess. Eine kurze Stichprobe bestätigt die Annahmen dieser Umgebung, kein Sättigungslimit und keine Garantie für jede Last.
4. Beobachten Sie den Sitzungsspielraum zusammen mit Verbindungsablehnungen, Transaktions- und Commit-Latenz, Sperrwartezeiten, gehaltenen HTTP-Anfragen und Speicherwachstum. Bereitschaft allein beweist nicht, dass ein Rollout freie Kapazität hat.
5. Verringern Sie nahe am Limit den Zuschlag oder lassen Sie eine alte API- oder Worker-Gruppe auslaufen und nehmen Sie sie außer Betrieb, bevor ihr Ersatz startet. Halten Sie Wiederherstellungszugriff verfügbar und führen Sie Schemabefehle nur im geplanten Upgradefenster aus. Wenn keine sichere Überlappung möglich ist, verwenden Sie das dokumentierte Upgrade mit vollständiger Unterbrechung.

Der native Server startet nicht, wenn Zulassungsgrenzen für Aufgabenwarteschlangen gesetzt sind. `DW_WORKER_LONG_POLL_MAX_CONCURRENT` und `DW_QUERY_TASK_POLL_MAX_CONCURRENT` begrenzen die Polls, die jeder Knoten hält. Sein fester Pool von vier Verbindungen pro Prozess begrenzt seine SQL-Sitzungen; dimensionieren Sie SDK-Worker-Slots und Worker-Anzahl nach der Aufgabenparallelität und halten Sie Kapazität für Abschlüsse, Heartbeats, Operatoranfragen und Health-Checks frei.

Verwenden Sie einen direkten beschreibbaren Datenbankendpunkt als Ausgangspunkt. Ein Verbindungsproxy muss mit der exakten Serververöffentlichung, dem Pool-Modus und den Einstellungen für Prepared Statements, Transaktionsgrenzen, Sitzungszustand und Sperren qualifiziert werden. Die veröffentlichte PgBouncer-Abnahme gilt nur für PHP Server 2.9.8; qualifizieren Sie Ihre native Veröffentlichung, die PgBouncer-Version und den Pool-Modus, bevor Sie sich auf einen Proxy verlassen. Lassen Sie den nativen Server vor der Annahme von Verkehr sein Schema beim Start über den gewählten Endpunkt prüfen.

`GET /api/ready` führt einen parametergebundenen Datenbanklesevorgang (`bound_read_query`) und die konfigurierten Bereitschaftsprüfungen aus; die Schreibkapazität bleibt ausdrücklich ungeprüft. Eine erfolgreiche TCP-Verbindung, Migration oder Bereitschaftsantwort beweist weder jede Workflow-SQL-Operation noch die Commit-Kapazität. Lesereplikate dürfen den maßgeblichen Schreiber für Claims und dauerhafte Übergänge nicht ersetzen.

## Helm-Chart für Kubernetes {#helm-chart-for-kubernetes}

Das Serverrepository verantwortet [Chart-Quellcode und Veröffentlichungshinweise](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow). Installieren Sie das veröffentlichte Chart aus der OCI-Registry:

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

Das Chart betreibt den nativen Server: ein Server-Deployment ohne Worker, Scheduler, Migrations-Job oder Redis. Ihre Values-Datei muss auf eine externe MySQL-, MariaDB- oder PostgreSQL-Datenbank verweisen, `DW_AUTH_TOKEN` und die rollenbezogenen Tokens über vorhandene Kubernetes Secrets bereitstellen und Ingress/TLS für Ihre Umgebung konfigurieren. Ohne das gemeinsame `DW_AUTH_TOKEN` verweigert das Chart das Rendern, und SQLite lehnt es ab. Eine native Installation läuft standardmäßig mit einem Replikat; mehr als ein Replikat oder Autoscaling erfordert, dass `native.storage.existingClaim` ein ReadWriteMany-Volume für externe Payload-Objekte benennt. Das Chart erstellt weder Persistenz noch vom Anbieter verwaltete Infrastruktur. Fixieren Sie das Server-Image für ein reproduzierbares Deployment per Digest.

Chart 6.0.0 hat die PHP-2.x-Laufzeit entfernt. `runtime: php` und 2.x-Image-Tags verweigern das Rendern, und ein Upgrade mit leerem `runtime` lehnt einen Release ab, der noch PHP ausführt. Ein Release, der bereits nativ läuft, wechselt auf 6.0.0, indem Sie `runtime` aus den Values entfernen oder auf `native` setzen. Ein Release, der noch PHP ausführt, bleibt auf Chart 5.x (5.12.0 ist das letzte Chart mit `runtime: php`), bis er auf den nativen Server gewechselt ist: Folgen Sie der [Migrationsanleitung von PHP auf nativ](./polyglot/server.md) und dem [Runbook zur nativen Übernahme](%%artifact.serverTakeoverRunbookUrl%%), setzen Sie `runtime: native` und wechseln Sie dann auf Chart 6.0.0. Siehe die [Hinweise zu Chart 6.0.0](%%artifact.helmChartUpgradeUrl%%#chart-600--server-3530-native) des Charts.

Chart 1.1.0 ändert das Standard-Image von Server 3.0.5 auf 3.3.2, das das [native Schema-Upgrade](#native-schema-upgrade-3-0-to-3-3) von 8 auf 11 erfordert. Ein gewöhnliches `helm upgrade` von Chart 1.0.x ändert nur das Image, und die neuen Pods verweigern den Start mit `native_schema_upgrade_required`. Folgen Sie den [Schritten zu Chart 1.1.0 / Server 3.3.2](%%artifact.helmChartUpgradeUrl%%#chart-110--server-332-native) des Charts: Skalieren Sie den Server bei ausgeschaltetem Autoscaling auf null, sichern Sie die Datenbank und führen Sie dann das Upgrade auf Chart 1.1.0 mit `native.schemaUpgrade.enabled=true` aus. Sein `pre-upgrade`-Hook führt `schema-upgrade` einmal aus, bevor die neuen Pods starten, und nur, wenn Helms `lookup` zeigt, dass alle Server gestoppt sind. Renderings durch Argo CD, Flux und `helm template` verweigern den Hook; verwenden Sie stattdessen den manuellen Job aus der README des Charts. Ein `helm rollback` auf eine Revision von Chart 1.0.x bringt den Server nicht zurück, weil 3.0.x die aktualisierte Datenbank verweigert: Stellen Sie stattdessen die Sicherung wieder her.

Chart 1.2.0 setzt das Standard-Image ohne Schemaänderung auf Server 3.4.0, daher genügt von Chart 1.1.0 aus ein einfaches `helm upgrade`. Native Pods erhalten außerdem eine `preStop`-Pause (`native.preStopSleepSeconds`, Standard 5) und eine Beendigungsfrist von 70 Sekunden. Chart 1.3.0 setzt das Standard-Image auf Server 3.5.0, das das [Schema-Upgrade von 11 auf 12](#native-schema-upgrade-3-5) benötigt: Skalieren Sie den Server auf null, sichern Sie die Datenbank und führen Sie `helm upgrade` mit `native.schemaUpgrade.enabled=true` aus (oder den manuellen Job), skalieren Sie danach wieder hoch. Siehe die [Hinweise zu Chart 1.3.0 / Server 3.5.0](%%artifact.helmChartUpgradeUrl%%#chart-130--server-350-native) des Charts. Zurück zu Chart 1.2.0 geht es nur über diese Sicherung. Chart 1.4.0 setzt das Standard-Image ohne Schemaänderung auf Server 3.6.0, daher genügt von Chart 1.3.0 aus ein einfaches `helm upgrade`, und ein Zurück zu 1.3.0 ist nur ein Image-Wechsel. Siehe die [Hinweise zu Chart 1.4.0 / Server 3.6.0](%%artifact.helmChartUpgradeUrl%%#chart-140--server-360-native) des Charts. Chart 1.5.0 setzt das Standard-Image auf Server 3.7.0. Auf MySQL benötigt es das [Schema-Upgrade von 12 auf 13](#native-schema-upgrade-3-7): Skalieren Sie den Server auf null, sichern Sie die Datenbank und führen Sie `helm upgrade` mit `native.schemaUpgrade.enabled=true` aus (oder den manuellen Job), skalieren Sie danach wieder hoch. Zurück zu Chart 1.4.0 geht es auf MySQL nur durch Wiederherstellen dieser Sicherung. Auf MariaDB und PostgreSQL genügt ein einfaches `helm upgrade`, und ein Zurück ist nur ein Image-Wechsel. Siehe die [Hinweise zu Chart 1.5.0 / Server 3.7.0](%%artifact.helmChartUpgradeUrl%%#chart-150--server-370-native) des Charts. Chart 1.6.0 setzt das Standard-Image auf Server 3.8.0, das auf jedem Backend das [Schema-Upgrade](#native-schema-upgrade-3-8) benötigt: Skalieren Sie den Server auf null, sichern Sie die Datenbank und führen Sie `helm upgrade` mit `native.schemaUpgrade.enabled=true` aus (oder den manuellen Job), skalieren Sie danach wieder hoch. Zurück zu Chart 1.5.0 geht es nur durch Wiederherstellen dieser Sicherung. Das Chart pinnt das Image per Tag. Setzen Sie für änderungskontrollierte Installationen zusätzlich `image.digest` auf den Multi-Arch-Index von 3.8.0, `sha256:7988a23525d9e50e997a9f6f02e801300ed4f626de3cf6977033657ae7e9f58e`, auf den sowohl `durableworkflow/server:3.8.0` als auch `ghcr.io/durable-workflow/server:3.8.0` auflösen. Siehe die [Hinweise zu Chart 1.6.0 / Server 3.8.0](%%artifact.helmChartUpgradeUrl%%#chart-160--server-380-native) des Charts.

### Einen Chart-Release auswählen {#helm-chart-selection}

Jeder Chart-Release hält das getestete Server-Image in der `appVersion` der `Chart.yaml` fest; Chart und Server haben unabhängige Versionsnummern. Die ausgewählte [kompatible Kombination](./compatibility.md#last-qualified-reproducible-tuple) verbindet Chart **%%artifact.helmChartVersion%%** mit Server **%%artifact.helmChartAppVersion%%** aus denselben Release-Metadaten wie Tabelle und Installationsbefehl. Der [Prüfbericht zu OCI/veröffentlichtem Paket](%%artifact.helmChartQualificationUrl%%) bestätigt diese Kombination, keine neue Kubernetes-Installation.

Prüfen Sie für eine andere Server-Version die `Chart.yaml` des vorgesehenen veröffentlichten Charts (die [ausgewählte Chart-Quelle](%%artifact.helmChartSourceUrl%%) dient als Beispiel) und wählen Sie eine exakte Chart-Version, deren `appVersion` dem gewünschten Server entspricht. Lesen Sie die [UPGRADING-Hinweise](%%artifact.helmChartUpgradeUrl%%) des ausgewählten Releases einschließlich jeder übersprungenen Chart-Version. Leiten Sie die Chart-Version nicht aus der Server-Version ab und wählen Sie kein unveröffentlichtes Chart aus dem aktuellen Quellstand.

Ein Override von `image.tag` ändert das Image, ohne die aufgezeichnete `appVersion` des Charts zu ändern. Damit entsteht eine eigene Chart-/Image-Kombination, bis gerenderte Manifeste, Bootstrap, Rollout und Runtime gesondert qualifiziert wurden. Behalten Sie übliche Datenbanksicherungen und Rollback-Grenzen im Upgrade-Plan bei; erfolgreiches Rendern allein belegt kein funktionierendes Deployment.

Die veröffentlichte Historie enthält eine Ausnahme: Chart 0.2.2 wechselte unter einer Chart-Patchnummer auf eine neue Server-Minor-Version. Die spätere [veröffentlichte Korrektur](https://github.com/durable-workflow/server/blob/2.11.0/k8s/helm/durable-workflow/docs/UPGRADING.md#chart-022--server-210) erkennt die Ausnahme an und kehrt zur erklärten Minor-Versionspolitik zurück. Historische Versionen bleiben unverändert; dieser Hinweis wählt keine spätere Server-/Chart-Kombination aus.

## SDK-Worker auf Kubernetes ausführen {#sdk-workers-on-kubernetes}

Stellen Sie die Worker Ihrer Anwendung getrennt vom Server bereit. Bauen Sie ein Image mit Ihren registrierten Go-, PHP-, Python-, Rust- oder TypeScript-Handlern und den gesperrten SDK-Abhängigkeiten. Verwenden Sie einen Entrypoint in Exec-Form, damit der Worker-Prozess `SIGTERM` erhält. Ersetzen Sie das Image unten durch den unveränderlichen Digest dieses Builds.

Verwenden Sie für Worker im selben Cluster den tatsächlichen Namen, Namespace und Port des Server-Service. Das Helm-Release aus dem Installationsbefehl oben, `durable-workflow` im Namespace `durable-workflow`, stellt `http://durable-workflow-server.durable-workflow.svc.cluster.local:8080` bereit; ein anderer Release-Name ändert den Service-Namen. Worker außerhalb des Clusters benötigen die erreichbare HTTPS-URL des Ingress oder Load Balancers mit normaler Zertifikatsprüfung. Stimmen Sie Long-Poll- und Transportbudgets auf die [Timeout-Hinweise](#worker-long-poll-timeout-budgets) ab.

Erstellen Sie im Kubernetes-Namespace des Worker-Pods ein Secret aus dessen vorhandenen Zugangsdaten. Halten Sie den Token aus Manifest und Image heraus. Der Server-Namespace ist eine eigene Produktgrenze und vom Kubernetes-Namespace getrennt.

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

Speichern Sie dies als `orders-worker.yaml`. Server-URL, Namespace, Task-Queue und Token verwenden die [Umgebungsvariablen, die alle SDKs gemeinsam verwenden](./polyglot/sdk-environment.md). Pythons `Client.from_env()` und die Framework-Integrationen lesen sie direkt. Andernfalls übergibt Ihr Entrypoint sie an SDK-Client und Worker. Geben Sie jedem gleichzeitig laufenden Prozess eine eigene Worker-ID und registrieren Sie die Handler für die konfigurierte Queue.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: orders-worker
  namespace: durable-workflow
spec:
  replicas: 2
  selector:
    matchLabels:
      app: orders-worker
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  template:
    metadata:
      labels:
        app: orders-worker
    spec:
      automountServiceAccountToken: false
      terminationGracePeriodSeconds: 75
      containers:
        - name: worker
          image: registry.example.com/acme/orders-worker:release-id
          env:
            - name: DURABLE_WORKFLOW_SERVER_URL
              value: http://durable-workflow-server.durable-workflow.svc.cluster.local:8080
            - name: DURABLE_WORKFLOW_NAMESPACE
              value: default
            - name: DURABLE_WORKFLOW_TASK_QUEUE
              value: orders
            - name: DURABLE_WORKFLOW_WORKER_ID
              valueFrom:
                fieldRef:
                  fieldPath: metadata.uid
            - name: DURABLE_WORKFLOW_WORKER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: orders-worker-auth
                  key: token
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
            limits:
              cpu: "1"
              memory: 512Mi
```

Wenden Sie das Deployment an und warten Sie auf den Rollout:

```bash
kubectl apply -f orders-worker.yaml
kubectl -n durable-workflow rollout status deployment/orders-worker
```

Replikazahlen und Ressourcen sind Ausgangsbeispiele, keine Kapazitätsgarantien. Passen Sie sie an tatsächliche Task-Dauer, Speicherbedarf, Grenzen nachgelagerter Dienste und die [Worker-Zulassungsbudgets](./polyglot/task-queue-admission.md) an. Ein verfügbares Deployment belegt weder die SDK-Registrierung noch erfolgreiche Arbeit. Prüfen Sie aktuelle Worker-Registrierungen sowie erwarteten Build und Queue und starten und beenden Sie anschließend einen repräsentativen Workflow. Ein SDK-Worker erhält durch Kubernetes nicht automatisch einen HTTP-Health-Endpunkt. Verwenden Sie eine anwendungseigene Probe, falls vorhanden, und nicht die Server-Gesundheit als Liveness-Prüfung des Workers.

### SDK-Worker von null Replikaten hochskalieren {#sdk-workers-from-zero}

Mit dem nativen Server ab 3.14.0 kann ein Worker-Deployment bei null Replikaten starten. Prüfe, ob `/api/cluster/info` die Funktion `capabilities.prometheus_text_metrics` meldet. Stelle Prometheus über ein Kubernetes-Secret einen eigenen, nur lesenden Scrape-Token als `DW_METRICS_TOKEN` bereit. Erfasse `/metrics?namespace=default` und richte ein KEDA-`ScaledObject` für dein SDK-Worker-Deployment ein. Setze `minReplicaCount: 0`, `activationThreshold: "0"` und den Schwellenwert entsprechend den Task-Slots pro Replikat. [Scrape- und KEDA-Manifeste](https://github.com/durable-workflow/server/tree/3.19.0/k8s/helm/examples/autoscaling)

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

Die Abfrage nutzt ein verfügbares Scrape-Ziel für den Namespace, um eine leere Queue als null zu erfassen. Passe Namespace, Task-Queue und den `up`-Selektor an dein Deployment an. Tasks mit einer Lease halten Worker aktiv. Pausierte Activity-Tasks warten, bis die Zuteilung fortgesetzt wird. Prüfe vor dem Herunterskalieren eines Worker-Builds die ausstehenden Tasks der Kohorte. [Leitfaden zum Build-ID-Rollout](./polyglot/worker-build-id-rollout.md#pending-workflow-tasks-by-cohort)

### SIGTERM zustellen und die Bereinigung abwarten {#sdk-worker-pod-shutdown}

| SDK | Beenden des Worker-Prozesses |
| --- | --- |
| Go | Übergeben Sie `Worker.Run(ctx)` einen Kontext aus `signal.NotifyContext(ctx, syscall.SIGTERM)` und warten Sie, bis der Aufruf zurückkehrt. Der Worker beendet das Polling, gibt laufenden Aktivitäten `ShutdownTimeout` (standardmäßig 20 Sekunden), bevor er sie mit `worker.ErrWorkerShutdown` abbricht, wartet auf ihre Meldungen und meldet sich ab. Siehe [Go-SDK-Worker](/docs/polyglot/go/#worker). |
| PHP | Verwenden Sie die verwaltete Schleife `Worker::run()` mit installiertem `pcntl`. Ihr Signal-Handler fordert das Herunterfahren an. Der aktive synchrone Task erreicht danach eine Grenze vor der verwalteten Bereinigung und Deregistrierung. Eine eigene Schleife um `tick()` stellt diesen Lebenszyklus nicht bereit. Siehe [geordnetes Herunterfahren in PHP](https://php.durable-workflow.com/operate/graceful-shutdown/). |
| Python | Verbinden Sie `SIGTERM` mit dem Shutdown-Pfad desselben Workers und warten Sie sowohl auf `Worker.stop()` als auch auf dessen Run-Task. Setzen Sie `shutdown_timeout` ausdrücklich. Angenommene Arbeit teilt sich diese Frist zum Leeren. Das Abbrechen eines Await kann keinen laufenden synchronen Thread zwangsweise stoppen. Ein unbestätigter Stopp bleibt ein Fehler. Verwenden Sie das [Beispiel mit getrennten Prozessen und Signalbehandlung](https://python.durable-workflow.com/guides/separate-workers/) und den [Lebenszyklusvertrag](https://python.durable-workflow.com/reference/worker/). |
| Rust | Übergeben Sie `Worker::run_until(...)` ein Future, das bei Unix-`SIGTERM` abgeschlossen wird, und warten Sie auf dessen Ergebnis. Ein Future nur für Strg+C behandelt das Beendigungssignal des Pods nicht. Asynchrone Handler müssen Kontrolle abgeben; begrenzen Sie blockierende Arbeit gesondert. Siehe [Worker::run_until](https://rust.durable-workflow.com/durable_workflow/struct.Worker.html#method.run_until). |
| TypeScript | Übergeben Sie `worker.run({ signal })` ein `AbortSignal`, das bei `SIGTERM` abbricht, und warten Sie auf das Ergebnis. Der Worker beendet das Polling, gibt laufenden Aktivitäten `activityShutdownGraceMs` (standardmäßig 10 Sekunden), bevor ihr `ctx.signal` mit `worker_shutdown` abbricht, und meldet sich ab. Siehe [TypeScript-SDK-Worker](/docs/polyglot/typescript/#worker). |

Planen Sie in `terminationGracePeriodSeconds` genug Zeit für Polling, das Beenden angenommener Tasks und die HTTP-, Session- und Registrierungsbereinigung des installierten SDKs ein. Prüfen Sie die 75 Sekunden des Beispiels gegen die tatsächlichen Grenzen Ihrer Anwendung. Kubernetes rechnet jeden `preStop`-Hook auf dieselbe Frist an und beendet verbleibende Prozesse danach zwangsweise. Ein reiner Sleep-Hook fordert weder das Leeren laufender Arbeit an noch verlängert er die SDK-Frist. Siehe den [Ablauf der Pod-Beendigung in Kubernetes](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination-flow).

Erproben Sie die Beendigung im Leerlauf und während zeitlich begrenzter Arbeit. Behandeln Sie Bereinigungsfehler, eine verbleibende Registrierung oder erzwungenes Beenden als unvollständiges Herunterfahren. Ein Ersatz-Worker setzt dauerhafte Arbeit gemäß den aufgezeichneten Leases, Wiederholungen und Fristen fort. Eine Aktivität, die durch das Herunterfahren abgebrochen wird, hat einen Versuch verbraucht. Ohne [Wiederholungsrichtlinie](./polyglot/activity-options.md#default-attempts) schlägt sie daher fehl. Das Stoppen eines Pods bricht keinen Workflow ab und macht keinen externen Seiteneffekt rückgängig. Folgen Sie vor einem Build-Wechsel dem [Rollout nach Worker-Build-ID](./polyglot/worker-build-id-rollout.md) und behalten Sie dessen Kompatibilitäts-, Replay- und Rollback-Prüfungen bei.

## Hochverfügbarkeit und Failover in einer Region {#single-region-high-availability-and-failover}

Einregionen-HA-Failover ist derzeit ein **unbestätigter, supportbegleiteter** Vertragskandidat auf Basis der kleinen Clusterform und des Helm-Charts. Er zielt auf die Ausfallarten, die die Engine **innerhalb einer Region** überstehen soll: Failover der verwalteten Datenbank (RDS Multi-AZ, Aurora-Cluster-Failover, Cloud SQL HA, Patroni-Promotion usw.), Verlust eines API-Knotens, Verlust eines Workers und ein Neustart aller API-Knoten. Regionsübergreifende Aktiv/Passiv-Wiederherstellung ist eine andere, supportbegleitete Evaluierung; siehe [Aktiv/Passiv über mehrere Regionen](#activepassive-multi-region) unten.

Der vorgesehene Vertrag – Engine-Verhalten, Bereitschaftsregeln, Wiederherstellungsziele je Ereignis, Regeln gegen Split-Brain und der Abnahmetest der Probe – steht in der Workflow-Bibliothek unter [`docs/deployment/ha-failover.md`](https://github.com/durable-workflow/workflow/blob/main/docs/deployment/ha-failover.md) und im eigenständigen Server unter [`docs/ha-failover-validation.md`](https://github.com/durable-workflow/server/blob/main/docs/ha-failover-validation.md). Dieser Abschnitt ist die öffentliche Zusammenfassung dieser Dokumente.

### Stand der Veröffentlichungsnachweise {#release-evidence-status}

Für keine öffentliche Serververöffentlichung ist ein bestandener Nachweis der exakten Veröffentlichung verlinkt. Das Serverrepository veröffentlicht einen nativen Probe-Runner, und seine CI führt ihn gegen veröffentlichte Images aus, doch hier ist noch kein Ergebnis als Veröffentlichungsnachweis verlinkt. Das native `GET /api/cluster/info` meldet `single_region_failover_contract: false`. Werten Sie weder das Vorhandensein des Runners noch sein Szenariomanifest oder eine bereitstellungsspezifische Probe als Nachweis, dass das veröffentlichte Image die vollständige Matrix bestanden hat. Einregionen-HA bleibt daher supportbegleitet.

Die Darstellung als selbstständig nutzbar ist erst zulässig, wenn ein Lauf ohne Produktquellcode die genau dokumentierte Serververöffentlichung für Image, Runner und Compose-Topologie verwendet und ein `single-region-failover-result.json` veröffentlicht mit `outcome: "pass"`, `runner_blocked: false`, jedem Eintrag in `phase_outcomes` mit `status: "pass"`, bestandenen Urteilen zu allen Wiederherstellungsgrenzen und Nachweisen für jedes erforderliche Szenario im öffentlichen [Szenariomanifest für Einregionen-Failover](/platform-conformance/single-region-failover-scenarios.json). Dieses öffentliche bestandene Ergebnis muss in diesem Statusabschnitt verlinkt sein und dasselbe Serverimage wie `%%artifact.serverDockerHubImage%%` nennen. Bis alle diese Bedingungen erfüllt sind, sind die Wiederherstellungsgrenzen unten Evaluierungsziele und keine Validierungsaussagen für das veröffentlichte Image.

### Vorgesehene Topologie {#candidate-topology}

Der vorgesehene HA-Vertrag gilt, wenn die Bereitstellung der kleinen Clusterform oder dem Helm-Chart entspricht und der Operator drei Regeln einhält:

- **Immer genau ein beschreibbarer Endpunkt der Workflow-Datenbank.** Verwaltetes Failover (RDS Multi-AZ, Aurora-Cluster-Failover, Cloud SQL HA, Patroni usw.) ist zulässig, sofern der vorherige Primärknoten abgeschottet wird – Schreibbenutzer entziehen, mit `read_only=on` herabstufen, Replikation trennen oder aus einem bekannten guten Snapshot wiederherstellen –, bevor er sich wieder verbinden kann. Ein Verbindungsproxy muss die vom Server genutzte Datenbanksemantik erhalten und für seinen Modus und seine Einstellungen mit der exakten Veröffentlichung qualifiziert sein. Siehe [SQL-Verbindungsbudgets](#sql-connection-budgets).
- **Ein gemeinsames Payload-Volume.** Jedes Replikat bindet denselben Speicher für externe Payload-Objekte ein, und sein Wiederherstellungspunkt folgt dem der Datenbank.
- **Alle Replikate laufen mit derselben Veröffentlichung.** Jedes Replikat führt die API und seine Wartungsdurchläufe aus; es gibt keinen separaten Scheduler, der als Singleton gehalten werden muss, und die Datenbank verhindert, dass ein Zeitplan doppelt auslöst, wenn mehrere Replikate Wartung ausführen.

### Verhalten je Ereignis und Wiederherstellungsziele {#per-event-behavior-and-recovery-targets}

Der vorgesehene Engine-Vertrag legt für jede Ereignisklasse begrenzte Wiederherstellungsziele fest. Solange die Nachweisprüfung geschlossen ist, sind dies keine Garantien für das veröffentlichte Image. Die vom Operator beobachtete Wiederherstellungszeit ist das Engine-Ziel plus die eigene Promotionslatenz des verwalteten Dienstes.

| Ereignis | Vorgesehenes Engine-Verhalten | Wiederherstellungsziel (nachdem Substrat oder Knoten wieder verfügbar sind) |
| --- | --- | --- |
| Failover der verwalteten Datenbank | Schreibvorgänge liefern Fehler und werden nicht stillschweigend gepuffert. Lesevorgänge liefern Fehler. `/api/ready` schlägt auf jedem API-Knoten fehl. Keine bestätigte Arbeit geht verloren. | Ein Neuverbinden des Verbindungspools, plus ein `task_repair`-Intervall (Standard 3 s), plus ein Long-Poll-Timeout (Standard 30 s, maximal 60 s) für laufende Poller. |
| Verlust eines API-Knotens (1 von N) | Der Load Balancer entfernt den ausgefallenen Knoten innerhalb seines Bereitschaftsintervalls. Laufende Anfragen an ihn scheitern am Load Balancer und werden vom Client wiederholt. | Bereitschaftsintervall des Load Balancers (vom Operator gesteuert, typischerweise 5–10 s). |
| Verlust eines Workers | Vom ausgefallenen Worker gehaltene Aufgaben pausieren bis zum Ablauf des Leases. Workflow-Aufgaben werden dann erneut angeboten, und Aktivitäten erhalten einen weiteren Versuch, wenn ihre [Wiederholungsrichtlinie](./polyglot/activity-options.md#default-attempts) einen erlaubt. Andere Worker beanspruchen weiterhin ihre eigenen Aufgaben. | Ablauf des Leases (5 min für Aktivitätsaufgaben), plus ein `task_repair`-Intervall. |
| Neustart aller API-Knoten | Auslösen von Zeitplänen, Durchsetzen von Aktivitätstimeouts und Bereinigen der Historie pausieren, solange kein Knoten läuft. Sie werden aus dem dauerhaften Zustand fortgesetzt, sobald ein Knoten wieder läuft, und ein Zeitplan behält seine exakte Anzahl an Läufen. | Neustartlatenz des Orchestrators, plus ein Wartungsintervall. |

### Regeln für Load Balancer, Bereitschaft und Verkehrswechsel {#load-balancer-readiness-and-traffic-shift-rules}

Der Load Balancer vor den API-Knoten ist während eines Failovers der einzige Entscheidungspunkt für die Zulassung von Verkehr:

- Verbinden Sie den Load Balancer mit **`GET /api/ready`**, nicht nur mit `/api/health`. `/api/health` beweist nur, dass der Prozess HTTP bedient; `/api/ready` meldet die Datenbankverbindung und die konfigurierten Bereitschaftsprüfungen. Es prüft weder jede Workflow-SQL-Operation noch die Schreibkapazität. Während eines Datenbankausfalls schlägt `/api/ready` korrekt auf jedem Knoten fehl – der Load Balancer MUSS diesen Zustand, in dem alle Knoten ausgefallen sind, tolerieren, statt auf eine veraltete „zuletzt bekannt gute“ Liste zurückzufallen.
- Verwenden Sie ein Prüfintervall von 5–10 Sekunden und eine Entfernungsschwelle von 2–3 aufeinanderfolgenden Fehlschlägen.
- Verlangen Sie keine Sticky Sessions; der Smoke-Test für kleine Cluster weist nach, dass ein externer Worker über `server-a` abfragen und über `server-b` abschließen kann.

Nach der Wiederherstellung des Substrats wird empfohlen, zu warten, bis `/api/ready` auf mindestens einem Knoten 200 liefert, `/api/cluster/info` über den Load Balancer mit einem Admin-Token abzurufen, um die Build-Identität zu bestätigen, `POST /api/worker/register` für einen Probe-Worker über den lastverteilten Endpunkt auszuführen und dann den externen Verkehr wieder aufzunehmen.

### Probe mit exakten Artefakten ausführen {#run-the-exact-artifact-rehearsal}

Die native Probe des Serverrepositorys übt die Ausfallmatrix, ohne Produktcode aus einem Checkout zu bauen. Ihre Compose-Topologie betreibt zwei native API-Knoten hinter einem nginx-Endpunkt auf einer MySQL-Datenbank. Runner und Compose-Topologie müssen vom selben Veröffentlichungstag wie das Serverimage stammen; kombinieren Sie keinen beweglichen Checkout des Standardzweigs mit einem beliebigen Image. Führen Sie auf einem sauberen Host mit Docker Engine, Docker Compose v2, Docker Buildx, Python 3.11 oder neuer, einer GitHub CLI mit Unterstützung für `gh attestation verify` und Zugriff auf öffentliche Registries Folgendes aus:

<!-- docs-example id="single-region-failover-exact-release" -->
```bash
export DW_SERVER_RELEASE=%%artifact.serverGitTag%%
git clone --depth 1 --single-branch --branch "$DW_SERVER_RELEASE" \
  https://github.com/durable-workflow/server.git "server-$DW_SERVER_RELEASE"
cd "server-$DW_SERVER_RELEASE"
export DW_SERVER_IMAGE="durableworkflow/server:%%artifact.serverVersion%%"
scripts/conformance/single-region-failover-published-artifacts.sh \
  --result-dir ./failover-result
```

Der Runner verlangt einen konkreten öffentlichen Servertag oder Digest, prüft die signierte Provenienz des Images gegen den Veröffentlichungstag, lädt jedes unterstützende Image, löst alle Laufzeitimages zu Repository-Digests auf und lehnt Compose-Build-Abschnitte, Bind-Mounts von Produktquellcode, lokale oder rollierende Serverreferenzen sowie Images des PHP-Servers 2.x ab.

Das resultierende `single-region-failover-result.json` verwendet das Schema `durable-workflow.v2.single-region-failover.result`. Es erfasst exakte Artefakt- und Werkzeugversionen, die normalisierte Topologie, Bereitschaftsübergänge, gemessene Wiederherstellungszeiten und Grenzurteile, Workflow-/Lauf-/Aufgaben-/Zeitplanidentitäten sowie Doppel-/Verlustprüfungen für knotenübergreifenden Abschluss, Verlust eines API-Knotens, Datenbankunterbrechung, Verlust eines Worker-Leases und die Kontinuität von Zeitplänen über einen Neustart aller API-Knoten.

Ein Ergebnis validiert die für die Engine sichtbare Unterbrechung und Wiederherstellung gegen das veröffentlichte Image nur, wenn es die Nachweisprüfung oben besteht. Ein fehlgeschlagenes, unvollständiges oder vom Runner blockiertes Ergebnis ist Diagnosematerial, keine Validierung. Selbst eine bestandene Basisprobe macht aus dem Neustart eines lokalen MySQL-Containers keinen Nachweis für den Promotionsmechanismus eines Cloudanbieters. Bewahren Sie providereigene Nachweise zu Promotion, Abschottung, RPO und verstrichener Zeit neben dem Basisergebnis auf, bevor Sie HA für verwaltete Dienste beanspruchen.

### Ergänzungen zum Wiederherstellungspaket {#recovery-packet-additions}

Eine Kleincluster- oder Helm-Bereitstellung, die diesen Vertrag beansprucht, MUSS ihr Wiederherstellungspaket (gemäß [Operator Operating Envelope](/docs/operator-operating-envelope)) um Probenachweise für jede Ereignisklasse erweitern:

- ein Failover der verwalteten Datenbank, das ohne Verlust bestätigter Schreibvorgänge und innerhalb der oben genannten begrenzten Wiederherstellungszeit abgeschlossen wird;
- ein Verlust eines API-Knotens, den der Load Balancer innerhalb des konfigurierten Bereitschaftsintervalls auffängt, ohne Verlust bestätigter Schreibvorgänge;
- ein Verlust eines Workers, der den dauerhaften Lauf über den Ablauf des Leases erhält, ihn nach der konfigurierten Reparaturgrenze wieder beansprucht und genau einmal abschließt;
- ein Neustart aller API-Knoten, der keine Zeitpläne doppelt auslöst und keinen Zeitplan länger als ein Intervall über sein `next_fire_at` hinaus unausgewertet lässt.

Solange die Nachweisprüfung geschlossen ist, bleibt jede Bereitstellung supportbegleitet, selbst wenn ihre eigene Probe besteht. Nachdem ein öffentliches Ergebnis mit allen bestandenen Phasen die Prüfung geöffnet hat, wird eine Bereitstellung unter diesem Vertrag erst selbstständig nutzbar, wenn ihre umgebungsspezifischen Probenachweise im Wiederherstellungspaket des Operators festgehalten und im vom Operator Operating Envelope veröffentlichten Rhythmus erneuert werden.

### Grenze zu nicht unterstützten HA-Zusagen {#boundary-against-unsupported-ha-claims}

Der Einregionen-HA-Vertrag ist bewusst eng gefasst. Folgendes bleibt **außerhalb** und erfordert weiterhin einen supportbegleiteten Entwurf; die Topologie selbst ist Teil des Produktrisikos:

- Aktiv/Aktiv-Datenbanktopologien mit mehreren Schreibern;
- Aktiv/Passiv über mehrere Regionen und automatisches oder bedienungsfreies regionales Failover für selbst gehostete Topologien (der [nächste Abschnitt](#activepassive-multi-region) enthält Evaluierungshinweise);
- synchrone regionsübergreifende Datenbankreplikation (RPO=0);
- von der Engine erzwungene regionsgebundene Aufgabenwarteschlangen als Routingachse;
- providerspezifische Validierung verwalteten Kubernetes über den Paketierungsvertrag des veröffentlichten Charts hinaus;
- pauschale SLA-Zusagen wie „fünf Neunen“ oder „keine Ausfallzeit“ über die oben genannten begrenzten Wiederherstellungszeiten hinaus.

Der Vertrag lautet *begrenzte Wiederherstellung bei benannten Ereignissen*, nicht ein Verfügbarkeitsversprechen, das von Datenbank, Netzwerk und Orchestrator des Operators abhängt. Marketing- oder SLA-Formulierungen für selbst gehostete Bereitstellungen DÜRFEN diese Grenze ohne eigene Validierung NICHT überschreiten.

## Aktiv/Passiv über mehrere Regionen {#activepassive-multi-region}

Aktiv/Passiv über mehrere Regionen ist ein **supportbegleiteter Evaluierungsleitfaden**, kein nachgewiesener selbstständig nutzbarer Vertrag im unterstützten Betriebsrahmen. Nutzen Sie diesen Abschnitt, um mit Support eine Kandidatenarchitektur zu prüfen und eine umgebungsspezifische Probe aufzubauen, bevor Sie sich in Produktion darauf verlassen. Jede Region beginnt weiterhin mit einem dokumentierten Einzelknoten-, Kleincluster- oder Helm-Chart-Weg, doch diese Einregionenverträge begründen weder regionsübergreifende Replikation noch Failover, Failback, RPO, RTO oder Split-Brain-Verhalten. Das tiefere Entwurfsmaterial – Datenhoheit, Replikationsannahmen, Verhalten von Namespaces, Aufgabenwarteschlangen und Workern, das Failover- und Failback-Runbook, Abschottung sowie Konsistenz- und Latenzabwägungen – steht in der Workflow-Bibliothek unter [`docs/deployment/multi-region.md`](https://github.com/durable-workflow/workflow/blob/main/docs/deployment/multi-region.md) und im eigenständigen Server unter [`docs/multi-region-validation.md`](https://github.com/durable-workflow/server/blob/main/docs/multi-region-validation.md). Es wurde noch keine native Mehrregionenprobe veröffentlicht.

Die zu bewertende Kandidatenform:

- Eine **aktive Region** mit dem validierten Einzelknoten- oder Kleinclustervertrag: native Server-Replikate hinter einem Load Balancer, gemeinsames externes MySQL oder PostgreSQL als beschreibbare dauerhafte Datenbank, das gemeinsame Payload-Volume und externe Worker.
- Eine **Standby-Region** mit einem asynchron replizierten Standby der Workflow-Datenbank und des Payload-Volumes, ohne laufenden Server, und null oder mehr vorbereiteten Server- und Worker-Containern, die bis zur Promotion gestoppt bleiben.
- Ein **regionales Failover** als ausdrückliche Operatorarbeit: Schreibverkehr zur ausgefallenen Region stoppen, den Replikationsstand gegen das veröffentlichte RPO prüfen, die Standby-Datenbank hochstufen, ein von der Veröffentlichung verlangtes `schema-upgrade` auf dem neuen Primärknoten ausführen, die Server-Replikate in der neuen aktiven Region starten, Worker-Endpunkte umstellen, externen Verkehr umstellen und abgeleitete Projektionen neu aufbauen. Es gibt keine automatische regionsübergreifende Umschaltung.
- Ein **Failback**, das dieselbe Abfolge umgekehrt ausführt, sobald die ursprüngliche Region wieder in Betrieb ist, wobei der wiederhergestellte Primärknoten abgeschottet wird (Schreibbenutzer entziehen, mit `read_only=on` herabstufen, Replikation trennen oder aus einem bekannten guten Snapshot wiederherstellen), bevor er sich wieder als Standby verbindet.

Datenhoheit und Replikationsannahmen:

- Die Workflow-Datenbank ist die einzige dauerhafte Quelle der Wahrheit und an eine Region gebunden: Zu jedem Zeitpunkt schreibt genau eine Region in sie. Die Datenbank der Standby-Region ist bis zur Promotion ein Lesereplikat. Das Recovery Point Objective (RPO) ist die asynchrone Replikationsverzögerung; das Recovery Time Objective (RTO) ist die Ausführungszeit des Operator-Runbooks.
- Externe Payload-Objekte liegen auf dem Payload-Volume der Region. Replizieren Sie es mit der Datenbank und behandeln Sie ein nach der Promotion fehlendes Payload-Objekt als Datenverlust innerhalb des RPO.
- Sichtbarkeit wird von der Datenbank der aktiven Region bedient. Erst hochstufen, dann lesen.

Verhalten von Namespaces, Aufgabenwarteschlangen und Worker-Registrierung:

- Namespaces und Aufgabenwarteschlangen sind in der Workflow-Datenbank gespeichert und überstehen die Promotion genau im Zustand des letzten replizierten Commits. Die Engine partitioniert sie nicht nach Regionen.
- Worker in der neuen aktiven Region registrieren sich nach der Promotion am lokalen API-Endpunkt. Bestehende Registrierungen aus der ausgefallenen Region bleiben in der Datenbank und laufen über den normalen Worker-Ablaufpfad ab.
- Build-ID-Rollouts und der Zustand des Deployment-Lebenszyklus überstehen das Failover, weil sie in der Workflow-Datenbank liegen.

Konsistenz- und Latenzabwägungen im Normalbetrieb:

- Workflow-Starts, Signale und Updates werden gegen die Datenbank der aktiven Region festgeschrieben; ihre Latenz ist die Commit-Latenz der aktiven Region, und sie werden abgelehnt, während die Hoheit bei einem Failover entzogen wird.
- Die Zustellung von Workflow- und Aktivitätsaufgaben folgt innerhalb der aktiven Region dem Einregionenvertrag.
- Zeitpläne lösen von den Server-Replikaten in der aktiven Region aus und pausieren, solange kein Replikat läuft; nach der Promotion werden Auslösungen aus dauerhaften Zeitplanzeilen fortgesetzt.
- Sichtbarkeitslesevorgänge sind nur innerhalb der aktiven Region read-after-write; die Engine bietet weder regionsübergreifendes Read-your-Writes noch RPO=0.

Die Grenze der Notfallwiederherstellung ist ausdrücklich: Dieser Kandidatenentwurf ersetzt weder Sicherungen noch Nachweise. Das im [Operator Operating Envelope](/docs/operator-operating-envelope) dokumentierte Wiederherstellungspaket bleibt erforderlich, ergänzt um das SLO für die Replikationsverzögerung, die Latenz des Promotions-Runbooks, das Datum der letzten erfolgreichen Failover-Probe und das Abschottungsverfahren für den wiederhergestellten Primärknoten.

Für selbst gehostete Bereitstellungen bleiben Aktiv/Passiv und Aktiv/Aktiv über mehrere Regionen, automatisches regionales Failover, synchrone regionsübergreifende Replikation (RPO=0), aktive regionsübergreifende Sichtbarkeit und regionsgebundene Aufgabenwarteschlangen als von der Engine erzwungene Routingachse [supportbegleitet](/docs/support), weil die Topologie selbst Teil des Produktrisikos ist.

## Bereitschaftsvertrag {#readiness-contract}

Verwenden Sie Zustands- und Bereitschaftsprüfungen:

- `GET /api/health` belegt HTTP-Bedienung durch den Prozess.
- `GET /api/ready` meldet konfigurierte Abhängigkeitsprüfungen einschließlich Datenbankverbindung, Migrationen und Bereitschaft des Standard-Namespace. Es beweist weder jede Workflow-SQL-Operation noch verfügbare Schreibkapazität.
- `GET /api/cluster/info` belegt, dass ein authentifizierter Client Build-Identität, Control-Plane-Protokoll, Worker-Protokoll, Nutzdaten-Codecs und Serverfähigkeiten ermitteln kann.
- `POST /api/worker/register` belegt, dass Worker sich im erwarteten Namespace und in der erwarteten Aufgabenwarteschlange authentifizieren können.

Wechseln Sie Verkehr nicht allein auf Grundlage von `/api/health`.
