---
sidebar_position: 2
title: Server
description: Eigenständigen Durable Workflow Server mit Workern, Aufbewahrung und Gesundheitsprüfungen bereitstellen und konfigurieren.
tags:
  - server
  - control-plane
  - operations
  - polyglot
keywords:
  - Durable Workflow Server
  - eigenständiger Server
  - Steuerungs-API
  - mehrsprachige Workflows
---

# Server {#server}

Der Server speichert den Zustand Ihrer Workflows und verteilt Arbeit an Ihre
Worker. Er ist ein einzelnes Programm, das als Container-Image veröffentlicht
wird, und legt alles in einer Datenbank ab. Ihre Clients und Worker sprechen über
HTTP mit ihm, in [Go](./go.md), [PHP](./php.md), [Python](./python.md),
[Rust](./rust.md), [TypeScript](./typescript.md) oder einer beliebigen Mischung
davon.

Haben Sie noch keinen Workflow ausgeführt, beginnen Sie mit dem
[Schnellstart](/docs/quickstart/). Für den Umstieg vom Laravel-Paket
`durable-workflow/workflow` lesen Sie
[Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/),
für den Umstieg von PHP Server 2.x
[Workloads zwischen Laufzeiten verschieben](./runtime-migration.md#php-server-2).

## Schnellstart {#quick-start}

| Sie möchten | Verwenden Sie |
| --- | --- |
| ihn auf Ihrem Rechner ausprobieren | [SQLite](#published-image--sqlite) |
| einen Server mit PostgreSQL | [PostgreSQL](#published-image-postgresql) |
| einen Server mit MySQL | [MySQL](#published-image-mysql) oder die [Compose-Datei](#published-image--compose) |
| Produktion | die [Bereitstellungsanleitung](/docs/deployment/) |

Beim ersten Start legt der Server seine Tabellen und den Namespace `default` an.
Ohne `DW_AUTH_TOKEN` startet er nicht. Ihre Clients und Worker senden dieses
Token. In diesen Beispielen lautet es `dev-token`, und der Server ist nur von
Ihrem eigenen Rechner aus erreichbar.

### Veröffentlichtes Image und SQLite {#published-image--sqlite}

```bash
docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-quickstart:/app/database \
  -e DW_AUTH_TOKEN=dev-token \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

Die Datenbank ist eine Datei im Volume und bleibt deshalb auch mit einem neuen
Container erhalten. Ist der Server nach einer Minute nicht bereit, zeigt
`docker logs durable-workflow-server` den Grund.

### Veröffentlichtes Image und PostgreSQL {#published-image-postgresql}

```bash
docker network create durable-workflow

docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/postgresql/data \
  -e POSTGRES_DB=durable_workflow \
  -e POSTGRES_USER=durable_workflow \
  -e POSTGRES_PASSWORD=change-me \
  postgres:17

docker run -d --name durable-workflow-server --network durable-workflow \
  -p 127.0.0.1:8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DB_CONNECTION=pgsql \
  -e DB_HOST=durable-workflow-db \
  -e DB_DATABASE=durable_workflow \
  -e DB_USERNAME=durable_workflow \
  -e DB_PASSWORD=change-me \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

Das funktioniert auch mit PostgreSQL 18. Dessen Image speichert die Daten an
einem anderen Ort, verwenden Sie dafür also
`-v durable-workflow-db:/var/lib/postgresql`. Haben Sie bereits eine Datenbank,
lassen Sie den zweiten Befehl weg und setzen die `DB_`-Werte auf Ihre eigenen.

### Veröffentlichtes Image und MySQL {#published-image-mysql}

Verwenden Sie die Befehle für PostgreSQL, aber mit dieser Datenbank und mit
`DB_CONNECTION=mysql` für den Server:

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

Der Server legt in seiner Datenbank Trigger an. Wenn MySQL ein Binärlog schreibt,
was MySQL 8 standardmäßig tut, darf ein gewöhnlicher Benutzer das nur mit
`log_bin_trust_function_creators=1`. Ohne diese Einstellung bricht der Server
seinen ersten Start mit `native_child_checkpoint_trigger_privilege_required` ab.
Bei einem verwalteten MySQL setzen Sie `log_bin_trust_function_creators` in der
Parametergruppe.

### Veröffentlichtes Image und Compose {#published-image--compose}

Die veröffentlichte Compose-Datei startet den Server mit MySQL 8.0:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

Die [Bereitstellungsanleitung](/docs/deployment#single-node-production)
beschreibt die Einstellungen für die Produktion, Sicherungen und Upgrades. Lesen
Sie vor dem Upgrade eines bestehenden Servers den Abschnitt
[Schema-Upgrades](../deployment.md#native-schema-upgrade-3-10).

### Aufräumen {#clean-up}

Das entfernt den Server und die Datenbank aus diesen Beispielen samt allen Daten:

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

### Ports {#ports}

| Dienst | Port | Zweck |
|---------|------|---------|
| Server-API und Waterline | 8080 | Clients, Worker und die Weboberfläche. Die Compose-Datei veröffentlicht den Port auf `127.0.0.1` (`SERVER_BIND_ADDRESS`, `SERVER_PORT`) |
| Datenbank | 3306 oder 5432 | In den obigen Beispielen nur aus dem Docker-Netzwerk erreichbar |

## Konfiguration {#configuration}

Den Server konfigurieren Sie über Umgebungsvariablen. Die wichtigsten Einstellungen folgen hier; alle `DW_*`-Einstellungen für Betreiber stehen in der [Konfigurationsreferenz](/docs/polyglot/server-config-reference).

### Datenbank {#database}

```bash
DB_CONNECTION=mysql
DB_HOST=mysql
DB_PORT=3306
DB_DATABASE=workflow
DB_USERNAME=workflow
DB_PASSWORD=secret
```

`DB_CONNECTION` ist `sqlite` (Standard), `mysql`, `mariadb` oder `pgsql`.
`DB_PORT` brauchen Sie nur, wenn Ihre Datenbank nicht den üblichen Port verwendet.
Nimmt die Datenbank noch keine Verbindungen an, wartet der Server auf sie. Die
Versionen stehen unter [Datenbankkompatibilität](./database-support.md).

### Authentifizierung {#authentication}

Der native Server verwendet Token-Authentifizierung. Ein gemeinsames `DW_AUTH_TOKEN` ist
erforderlich, ohne es verweigert der Server den Start. Solange es das einzige Token ist,
darf es alles.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=your-secret-token-here
```

Jede Anfrage muss `Authorization: Bearer your-secret-token-here` senden.

Für Clients mit minimalen Berechtigungen ergänzen Sie rollenbezogene Tokens und geben Workern und Anwendungen das enger gefasste Token. Das gemeinsame Token wirkt dann als Admin-Token und kann keine Arbeit mehr abholen. Halten Sie es geheim.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Worker-Tokens erlauben Registrierung, Polling, Heartbeats und Aufgabenabschluss. Operator-Tokens können Workflows starten, auflisten, signalisieren, abfragen, aktualisieren, reparieren, abbrechen, terminieren, archivieren und beobachten. Admin-Tokens erlauben administrative Endpunkte wie Namespace- und Aufbewahrungsverwaltung.

Ein Release-Image lehnt `DW_AUTH_DRIVER=none` ab, das jede Anfrage als Administrator zulassen würde.

### Aufbewahrung {#retention}

Welche Historie geschlossener Läufe der Server bereinigt, bestimmt die Aufbewahrungsregel des Namespace. Die begrenzte Standarddauer legen Sie so fest:

```bash
DW_HISTORY_RETENTION_DAYS=30
```

Jeder Suchlauf verwendet die **aktuelle** Namespace-Regel. Eine geänderte Dauer gilt auch für Läufe, die schon vorher geschlossen waren. Die Frist beginnt für sie am Änderungstag nicht von vorn.

| Regeländerung | Auswirkung auf erhaltene geschlossene Läufe |
| --- | --- |
| Begrenzte Aufbewahrung verkürzen | Ältere Läufe können beim nächsten Suchlauf bereinigbar werden. |
| Begrenzte Aufbewahrung verlängern | Noch vorhandene Läufe sind eventuell nicht mehr bereinigbar. Bereits entfernte Historie wird nicht wiederhergestellt. |
| Zu `forever` wechseln | Suchläufe wählen keine Läufe aus; auch explizite Durchläufe überspringen sie. |
| Von `forever` zu `bounded` wechseln | `retention_days` angeben; bestehende geschlossene Historie wird nach dieser Dauer bewertet. |

Am **19. Oktober um 12:00 UTC** ist ein am **1. Oktober um 12:00 UTC** geschlossener Lauf 18 Tage alt. Er liegt außerhalb einer 7-Tage- und innerhalb einer 90-Tage-Frist. Eine Verkürzung von 90 auf 7 Tage macht ihn sofort bereinigbar; ein späterer Durchlauf kann ihn entfernen. Ein genau an der Grenze geschlossener Lauf wird in diesem Suchlauf nicht ausgewählt, denn ausgewählt werden nur Läufe, die davor geschlossen wurden.

#### Änderung der Aufbewahrung prüfen {#review-a-retention-change}

Prüfen Sie vor einer Verkürzung, wann Ihre Läufe geschlossen wurden, und sichern Sie die Historie, die Sie noch brauchen. Exportieren Sie wichtige Läufe über die [Historienexport-API](./server-api-reference.md#workflow-control-plane) und halten Sie wiederherstellbare Datenbank- und Payload-Sicherungen vor. Ein Replay-Export benötigt seine referenzierten Objekte und ersetzt keine Datenbank- und Speichersicherung.

##### Aufbewahrungsänderung prüfen und anwenden {#preview-and-apply-a-retention-change}

Der native Server ab 3.30.0 zeigt die Auswirkung einer vorgeschlagenen Regel, bevor sie wirksam wird, und wendet sie nur an, solange diese Vorschau noch gilt. Beide Routen benötigen Admin-Zugangsdaten. `PUT /api/namespaces/{namespace}`, unten beschrieben, bleibt unverändert. Es aktiviert eine Regel weiterhin sofort, ohne Plan oder Bestätigung, sodass bestehende Clients weiter funktionieren.

Fordern Sie einen Plan mit dem vorgeschlagenen `retention_mode` und `retention_days` an. Die Felder folgen den Regeln der Namespace-Aktualisierung, und ein weggelassenes Feld behält seinen aktuellen Wert. Das optionale `scan_limit` (Standard 1000, höchstens 10000) begrenzt jede Zählung. Das optionale `hold_scan_limit` (Standard 100, höchstens 1000) begrenzt, wie viele Läufe auf Sperren geprüft werden.

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

Der Plan schreibt nichts. Er ändert keine Regel, markiert keinen Lauf, ruft kein Payload-Objekt ab und bereinigt nichts. Prüfen Sie vor dem Anwenden diese Felder der Antwort `durable-workflow.v2.retention-plan.v1`:

| Feld | Bedeutung |
| --- | --- |
| `current_policy`, `proposed_policy` | Jede Regel mit ihrem Stichtag. |
| `retroactive` | `true`, wenn der Vorschlag abgeschlossene Läufe zur Bereinigung freigibt, die die aktuelle Regel behält, etwa durch weniger Tage oder eine begrenzte Regel anstelle von `forever`. |
| `changes` | Abgeschlossene, nicht archivierte Läufe, die bereinigbar werden (`newly_eligible`), es nicht mehr sind (`no_longer_eligible`), es bleiben (`unchanged_eligible`) oder aufbewahrt bleiben (`unchanged_retained`). Jede Gruppe nennt bis zu fünf Beispielläufe, die ältesten zuerst. |
| `exclusions` | Archivierte Läufe jenseits des vorgeschlagenen Stichtags (`archived`), abgeschlossene Läufe, die ein `forever`-Vorschlag behält (`forever`), und offene Läufe (`not_terminal`). Außerdem bereinigbare Läufe, die eine Bereinigung derzeit überspringen würde, wegen einer offenen verwaisten Aktivität (`detached_activity_hold`), einer Payload-Referenz, die der Server nicht abschließend klären kann (`external_payload_cleanup_unavailable`), oder einer aktiven Online-Sicherungssperre (`backup_hold`). |
| `policy_revision`, `plan_revision` | Die Werte, die Sie beim Anwenden zurücksenden müssen. `policy_revision` kennzeichnet die aktuelle Regel des Namespace. `plan_revision` bindet den Plan an diese Regel und genau diesen Vorschlag. |

Jede Zählung enthält `count`, `lower_bound` und `complete`. Erreicht eine Zählung ihre Suchgrenze, hat sie `count: null` und `complete: false`, und die Liste `incomplete` des Plans nennt sie. Behandeln Sie eine solche Zählung als Mindestwert, nicht als genaue Zahl. Jede Änderung von Aufbewahrungsmodus oder -tagen erzeugt eine neue `policy_revision`. Andere Namespace-Aktualisierungen, etwa eine geänderte Beschreibung, verändern ebenfalls `updated_at` und erzeugen daher meist eine neue Revision, aber nur in der gespeicherten Genauigkeit. PostgreSQL und MySQL runden `updated_at` auf die nächste volle Sekunde, MariaDB schneidet es auf die Sekunde ab. Eine Aktualisierung, die dieselbe Sekunde speichert wie der vorige Namespace-Schreibvorgang, lässt die Revision daher unverändert. Der Server schreibt SQLite-Zeiten mit Millisekunden.

Der Plan ist eine Momentaufnahme, keine Löschmenge. Er liest einen einzigen Datenstand und beschreibt nur diesen Moment. Bis zum nächsten Aufbewahrungsdurchlauf können Läufe abgeschlossen werden, den Stichtag überschreiten, archiviert werden oder Sperren erhalten und verlieren, und die Regel selbst kann sich ändern. Der Plan ist keine feste Liste der Läufe, die eine spätere Bereinigung löscht.

Um den Plan anzuwenden, senden Sie denselben Vorschlag mit `policy_revision` und `plan_revision` des Plans. Ein rückwirkender Vorschlag benötigt zusätzlich `"confirm_retroactive_pruning": true`, weil die Bereinigung unumkehrbar ist. Ersetzen Sie die beiden Revisionen in diesem Beispiel durch die Werte Ihres Plans:

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan/apply" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7,"policy_revision":"sha256:…","plan_revision":"sha256:…","confirm_retroactive_pruning":true}'
```

Die Prüfungen und die Regeländerung laufen in einer Schreibtransaktion, sodass keine andere Regeländerung dazwischen eintreffen kann. In diesen Fällen lehnt der Server das Anwenden ab und ändert nichts:

| Status und Grund | Ursache | Nächster Schritt |
| --- | --- | --- |
| `409 retention_policy_revision_stale` | Der Namespace hat sich nach dem Plan geändert. Die Antwort enthält die aktuelle `policy_revision`. | Einen neuen Plan anfordern und prüfen. |
| `409 retention_plan_revision_mismatch` | Die gesendete Regel ist nicht die geplante Regel. | Die geplante Regel senden oder diese Regel zuerst planen. |
| `422 retention_pruning_confirmation_required` | Der Vorschlag ist rückwirkend und `confirm_retroactive_pruning` ist nicht `true`. | Die neu bereinigbaren Läufe und Ihre Sicherungen prüfen, dann bestätigen. |
| `422`-Validierungsfehler, `422 invalid_namespace_definition` | Eine Revision fehlt, oder der Vorschlag verletzt die Regeln der Namespace-Aktualisierung. | Die Anfrage korrigieren und neu planen, falls sich der Vorschlag ändert. |

Wird der Plan angewendet, hat die Antwort das Schema `durable-workflow.v2.retention-apply.v1`. Sie meldet `applied_at`, `retroactive`, `confirmed_retroactive_pruning`, die `previous_policy` mit ihrer `previous_policy_revision` und die angewendete `policy` mit ihrer neuen `policy_revision`. Ein Plan, der Aufbewahrungsmodus oder -tage ändert, kann nicht zweimal angewendet werden, weil das Anwenden die Revision ändert. Ein Plan, der den aktuellen Modus und die aktuellen Tage vorschlägt, lässt die Regel unverändert, verändert aber trotzdem `updated_at`, wodurch andere offene Pläne für den Namespace veraltet sein können. Ein erneutes Anwenden wird nur angenommen, wenn sich das gespeicherte `updated_at` nicht geändert hat (bei PostgreSQL, MySQL und MariaDB dieselbe gespeicherte Sekunde), und schreibt dann dieselbe Regel noch einmal. Andernfalls wird es als veraltet abgelehnt.

Das Anwenden ändert nur die Regel des Namespace. Es markiert, archiviert und bereinigt keinen Lauf, und es startet keine Schonfrist. Die Regel gilt ab `applied_at`. Jeder spätere Aufbewahrungsdurchlauf bereinigt die abgeschlossenen, nicht archivierten Läufe jenseits des Stichtags, wie er bei diesem Durchlauf gilt. Das kann Läufe einschließen, die nach dem Plan abgeschlossen wurden oder älter geworden sind, und überspringt Läufe, die zu diesem Zeitpunkt archiviert oder gesperrt sind.

##### Regel direkt aktualisieren {#update-the-retention-policy-directly}

Ohne Plan aktualisieren Sie den Namespace mit Admin-Zugangsdaten. Die neue Regel gilt sofort:

```bash
curl -sS -X PUT "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

Senden Sie für `forever` den Wert `{"retention_mode":"forever","retention_days":null}`. Die Rückkehr zu begrenzter Aufbewahrung verlangt eine ausdrückliche Dauer von 1 bis 365 Tagen.

So sehen Sie die aktuelle Namespace-Regel und die begrenzte Liste der bereinigbaren Läufe:

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/retention?limit=100" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`cutoff` beschreibt den aktuellen Suchlauf. `expired_run_count` zählt zurückgegebene Kennungen bis `scan_limit`, nicht den gesamten Rückstand. `scan_pressure: true` bedeutet, dass die Grenze erreicht wurde. Dieser Lesezugriff löscht keine Historie.

Die Änderung zeigt keine Vorschau und gewährt keine Schonfrist: Gewöhnliche Worker-Heartbeats können danach bereits eine kleine gedrosselte Bereinigung auslösen. Die Wartungsschleife des Servers, die jede Minute läuft, und ausdrückliche Systemdurchläufe können bereinigbare Läufe ebenfalls bearbeiten. Sichern und prüfen Sie, **bevor** Sie die Aufbewahrung verkürzen.

#### Bereinigung und Schutz {#retention-cleanup-and-protections}

`POST /api/system/retention/pass` ohne `run_ids` wählt abgelaufene Läufe nach aktueller Regel bis zur Grenze aus. Prüfen Sie `pruned`, `skipped`, `failed` und laufbezogene Gründe, um Auswahl und abgeschlossene Löschung zu unterscheiden.

:::warning Explizite Laufkennungen umgehen die altersbasierte Auswahl

Die Angabe von `run_ids` zielt unmittelbar auf die angegebenen geschlossenen Läufe, auch auf jüngere als die aktuelle begrenzte Aufbewahrung. Ob diese Läufe abgelaufen sind, wird nicht geprüft. Prüfen Sie jeden angegebenen Lauf, denn das Löschen ist endgültig. Für die gewöhnliche Bereinigung nach Alter lassen Sie `run_ids` weg.

:::

Aufbewahrungsdurchläufe überspringen archivierte Läufe und `forever`-Namespaces. Archivierung erhält Historie in derselben Datenbank und ist keine unabhängige Sicherung. Weitere Sperren, etwa unvollendete abgekoppelte Aktivitäten, können Löschung ebenfalls verhindern. Prüfen Sie den gemeldeten Grund, statt einen ausgewählten Lauf als entfernt anzusehen.

Brauchen Sie die Historie länger als die möglichen 1 bis 365 Tage, behalten Sie sie entweder in der Datenbank oder pflegen unabhängige, geprüfte Exporte. Das [Verfahren für langfristige Historie](../retention.md#keeping-history-beyond-database-retention) beschreibt die Auswahl nach `CloseTime`, die Paginierung, externe Bytes und den Abgleich der Exporte vor der Bereinigung. Die veröffentlichte API kann Archivierung nicht aufheben. Archivierte Läufe können somit später nicht durch Server-Aufbewahrungsdurchläufe gelöscht werden.

Bereinigung entfernt Historie, zugehörige Details und geeignete externe Payloads. Eine spätere Verlängerung stellt sie nicht wieder her.

Ein Historienexport erhält externe Referenzen, keine unabhängigen Kopien der Objekte. Auf nativem Server 3.0.3 oder neuer schreibt `dw workflow:history-archive` (dw 2.13.0 oder neuer, Admin-Zugangsdaten) ein eigenständiges, verifiziertes Archiv. Es enthält den Export, die exakten Bytes jedes referenzierten externen Objekts, ein Manifest ihrer Digests und eine Quittung. Das Archiv bleibt lesbar, nachdem die Aufbewahrung den Lauf bereinigt hat, und auch ohne den Server oder dessen Payload-Speicher. Siehe die [Befehle für Historienarchive](./cli-reference.md#history-archives) und den [Leitfaden zum Archivformat](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md) des Servers. Der native Server 3.30.0 ergänzt nur den Offline-Prüfer `durable-workflow-server history-archive verify`. Lehnen Sie auch bereits bereinigte Historie ab, statt ihrem Merkmal `history_complete` zu vertrauen. Der bekannte falsche Vollständigkeitsnachweis bleibt unter [Workflow #856](https://github.com/durable-workflow/workflow/issues/856) offen.

### Namespaces {#namespaces}

Der native Server legt den Namespace `default` an, wenn er beim Start sein Schema erstellt, und eine Anfrage ohne Namespace-Header verwendet `default`.

Erstellen Sie Namespaces über die API:

```bash
curl -X POST http://localhost:8080/api/namespaces \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "production",
    "description": "Production workflows",
    "retention_days": 90
  }'
```

## Gesundheitsprüfungen {#health-checks}

Der native Server veröffentlicht drei Erkennungsendpunkte. `GET /api/health` und
`GET /api/ready` benötigen keine Anmeldedaten. `GET /api/cluster/info` benötigt ein
Worker-, Operator- oder Admin-Token. Keiner der drei Endpunkte verlangt den
Versionsheader der Steuerungsebene.

### API-Gesundheit {#api-health}

```bash
curl http://localhost:8080/api/health
```

Gibt `200 OK` zurück, wenn der Server eine triviale Abfrage gegen seine Datenbank ausführen kann:

```json
{"status":"serving","checks":{"database":true}}
```

Schlägt diese Abfrage fehl, liefert der Endpunkt `503 Service Unavailable` mit
`"status":"degraded"` und `"database":false`. Weil ein Datenbankausfall diese
Prüfung scheitern lässt, verwenden Sie sie nicht als Liveness-Probe, die Neustarts
auslöst. Das Helm-Chart verwendet eine TCP-Liveness-Probe und legt die
Bereitschaftsprüfung auf `/api/ready`.

### Bereitschaft {#readiness}

```bash
curl http://localhost:8080/api/ready
```

`/api/ready` entscheidet, ob ein Deployment weitergehen darf. Der Endpunkt
liefert `200 OK` nur, wenn die prozessinterne Timer- und Wartungsschleife läuft
und fehlerfrei arbeitet und der Server jede Tabelle lesen kann, die sein Schema
benötigt:

```json
{
  "status": "ready",
  "development": false,
  "checks": {
    "database": {
      "status": "ok",
      "mode": "schema_read",
      "write_capacity_verified": false,
      "tls": {
        "mode": null,
        "encrypted": null,
        "ca_verified": null,
        "hostname_verified": null,
        "evidence": "not_verified",
        "scope": "rust_to_configured_database_endpoint"
      }
    }
  },
  "qualification": "release"
}
```

Andernfalls liefert er `503 Service Unavailable` mit `"status":"not_ready"` und
`checks.database.status: "failed"`, ohne den `tls`-Block.

- `checks.database.mode: "schema_read"` und `write_capacity_verified: false`
  bedeuten, dass die Bereitschaft nur die Lesbarkeit des Schemas belegt, nicht die
  Schreibkapazität der Datenbank.
- `checks.database.tls` meldet, was die Einstellungen für [Datenbank-TLS](/docs/polyglot/server-config-reference#database-tls)
  für die Verbindung garantieren. Das Beispiel zeigt SQLite, wo kein TLS greift.
- `development` ist `false` und `qualification` ist `"release"` bei einem
  veröffentlichten Image. Ein Quell-Build ohne Release-Version meldet `true` und
  `"unpublished_execution_slice"`.

Der Server legt sein Schema beim Start an oder prüft es, und er verweigert den
Start gegen eine Datenbank, die er nicht kennt.

### Server-Fähigkeiten {#server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

Liefert Build-Identität, Fähigkeitsflags, Protokollmanifeste, Limits und
Erkennungsdaten für den Namespace aus `X-Namespace` (oder dem Abfrageparameter
`namespace`, sonst `default`). Gekürzte Ausgabe des Images 3.5.0:

```json
{
  "version": "3.5.0",
  "implementation": "rust",
  "development": false,
  "server_id": "2145ce2abb12",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "php": ">=3.8.1,<4.0.0",
    "python": ">=2.13.0,<3.0.0",
    "rust": ">=4.10.3,<5.0.0",
    "cli": ">=2.0.0,<3.0.0"
  },
  "client_compatibility": {
    "schema": "durable-workflow.v2.client-compatibility",
    "version": 2,
    "authority": "protocol_manifests",
    "fail_closed": true,
    "...": "..."
  },
  "capabilities": {
    "workflow_tasks": true,
    "activity_tasks": true,
    "signals": true,
    "queries": true,
    "updates": true,
    "schedules": true,
    "child_workflow_start_turn": true,
    "condition_wait_occurrence_deadline": true,
    "timer_runtime_contract": false,
    "payload_codecs": ["avro"],
    "response_compression": []
  },
  "control_plane": {
    "version": "2",
    "request_contract": { "schema": "durable-workflow.v2.control-plane-request.contract", "version": 1, "...": "..." }
  },
  "worker_protocol": {
    "version": "1.20",
    "server_capabilities": {
      "supported_workflow_task_commands": ["schedule_activity", "start_timer", "complete_workflow", "..."],
      "query_tasks": true,
      "workflow_updates": true,
      "sticky_execution": { "supported": true, "...": "..." },
      "sticky_history_suffix": { "supported": true, "version": 1 },
      "activity_workflow_continuation": { "version": 1, "...": "..." },
      "...": "..."
    }
  },
  "namespace": { "name": "default", "exists": true, "status": "active", "...": "..." },
  "limits": { "max_payload_bytes": 2097152, "...": "..." },
  "structural_limits": { "...": "..." },
  "discovery": {
    "mode": "compatibility",
    "operator_metrics_path": "/api/system/operator-metrics",
    "task_repair_path": "/api/system/repair"
  },
  "native_unqualified": {
    "topology": "Native runs as one process role and publishes no topology manifest.",
    "...": "..."
  },
  "payload_codec": "avro",
  "qualified_for_php_takeover": false
}
```

Wichtige Feldhinweise für Client-Code:

- Die Build-Version steht in `version`, nicht in `server_version`.
  `implementation` ist auf dem nativen Server `"rust"`.
- Prüfen Sie `control_plane.version` und `worker_protocol.version`, bevor Sie die
  API aufrufen. Der native Server 3.5.0 bedient Steuerungsebene `2` und Worker-Protokoll
  `1.20` und akzeptiert Worker-Anfragen mit jeder Protokollversion von `1.0` bis
  `1.20`.
- Workflow-Aufgabenbefehle stehen unter
  `worker_protocol.server_capabilities.supported_workflow_task_commands`.
- Seit 3.5.0 meldet `worker_protocol.server_capabilities` `sticky_execution` und `sticky_history_suffix`. Seit 3.4.0 meldet es `activity_workflow_continuation`. Seit 3.31.2 enthält dieses Objekt außerdem `2` in `supported_versions` und ein `v2`-Mitglied. Worker ab PHP SDK 3.38.0 verwenden Version 2 standardmäßig, wenn der Server sie meldet, und schließen Activities sonst auf dem gewöhnlichen Weg ab. Ältere PHP-SDK-Worker verwenden die Fähigkeit nur nach ihrem eigenen Opt-in. In unserem Benchmark mit 200 Workflows zu je fünf Schritten senkte Version 2 die mediane Laufzeit um 27–29 % ([Messung](https://github.com/durable-workflow/server/issues/1181#issuecomment-7236357754)).
- Ein auf `false` gesetztes Fähigkeitsflag benennt eine Funktion oder einen
  veröffentlichten Vertrag, den der native Server nicht bedient.
  `response_compression` ist leer, weil der native Server Antworten
  unkomprimiert sendet.
- `native_unqualified` listet Teile der Antwort, die dieser Server auslässt,
  jeweils mit Begründung.
- Seit 3.1.0 bedient der native Server auch `supported_sdk_versions` und
  `client_compatibility`, die `server:info` und `doctor` der CLI lesen.
  `client_compatibility.authority` ist `"protocol_manifests"`: Prüfen Sie die
  Protokollmanifeste, nicht die SDK-Bereiche, bevor Sie die API aufrufen.
- Der einzige Payload-Codec ist Avro: `capabilities.payload_codecs` ist genau
  `["avro"]`.
- Die Antwort enthält außerdem die Manifeste `auth_composition_contract`,
  `principal_attribution_contract`, `service_catalog_read_contract` und
  `message_streams_contract`.
- `worker_protocol` enthält nur `version`, `server_capabilities` und seit 3.31.5
  `negotiation`, das die standardmäßige Zulassung von Worker-Headern beschreibt.
## Worker verbinden {#connecting-workers}

Worker pollen Server nach Aufgaben und führen Workflow-Code oder Aktivitäten aus. Siehe [Worker-Protokoll](/docs/polyglot/worker-protocol) für den vollständigen Vertrag. Rollenmatrix, Namespace-Auflösung und genauen Registrierungs-Payload beschreibt [Namespace, Authentifizierung und Registrierung](/docs/polyglot/namespace-auth-workers).

### PHP-Worker {#php-workers}

Frameworkunabhängige PHP-Anwendungen und entfernte Worker verwenden das Server-SDK. Sie benötigen kein Laravel:

<!-- docs-example id="server.php-sdk.install" -->
```bash
composer require %%artifact.phpSdkComposerPackage%%
```

Erstellen Sie einen Client und registrieren Sie Workflow- oder Aktivitätsfunktionen beim Worker:

```php
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client(
    'http://localhost:8080',
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN') ?: null,
    namespace: 'default',
);

$worker = new Worker($client, taskQueue: 'polyglot-php');
$worker->registerWorkflow(
    'invoice',
    static function (WorkflowContext $context, string $invoiceId): array {
        $context->activity('charge-card', [$invoiceId]);

        return ['invoice_id' => $invoiceId, 'status' => 'paid'];
    },
);
$worker->run();
```

Der [PHP-SDK-Leitfaden](/docs/polyglot/php/) behandelt Client, Authentifizierung, Payloads und Worker-Lebenszyklus sowie die Laravel-Brücke für Laravel-Anwendungen.

### Python-Worker {#python-workers}

Python-Worker verwenden das SDK `durable-workflow`:

```bash
pip install %%artifact.pythonPackagePin%%
```

Siehe [Python-SDK-Leitfaden](/docs/polyglot/python) zur Worker-Einrichtung.

### Worker in anderen Sprachen {#custom-language-workers}

Jede Sprache kann einen Worker implementieren:
1. Mit `POST /api/worker/register` registrieren
2. Aufgaben über `POST /api/worker/workflow-tasks/poll`, `POST /api/worker/activity-tasks/poll` oder `POST /api/worker/query-tasks/poll` per Long Poll abfragen
3. Aufgaben über `POST /api/worker/workflow-tasks/{id}/complete`, `POST /api/worker/activity-tasks/{id}/complete` oder `POST /api/worker/query-tasks/{id}/complete` abschließen

Alle Anfragen benötigen:
- `Authorization: Bearer $TOKEN`
- `X-Namespace: your-namespace`
- `X-Durable-Workflow-Protocol-Version: 1.0`

Server prüft die Existenz des Namespace. Legen Sie ihn vor Worker-/Client-Zugriff über `POST /api/namespaces` an, sonst antwortet Server `404` mit `reason: "namespace_not_found"`.

Eine curl-Anleitung steht im [Server-README](https://github.com/durable-workflow/server#getting-started-end-to-end-workflow).

Siehe [Queue-Zulassung](/docs/polyglot/task-queue-admission) für Worker-Plätze, serverseitige Lease-Grenzen, Minutenzustellbudgets und Abfrage-Gegendruck.

## CLI {#cli}

Die [Durable Workflow CLI](/docs/polyglot/cli) bietet eine Shell-Oberfläche für Server:

```bash
# Install — Linux and macOS
curl -fsSL https://durable-workflow.com/install.sh | sh

# Install — macOS (Homebrew alternative)
brew install durable-workflow/tap/dw

# Install — Windows (PowerShell)
# irm https://durable-workflow.com/install.ps1 | iex

# Configure
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=your-token
export DURABLE_WORKFLOW_NAMESPACE=default

# Use
dw server:health
dw workflow:list
dw workflow:start --type=my-workflow --input='["value"]'
dw workflow:start --type=my-workflow --input-file=input.json
```

Die [CLI-Installationsseite](/docs/polyglot/cli#install) bietet einen plattformerkennenden Installer und direkte Binärdownloads.

Queue-Befehle enthalten die Zulassungslage für Workflow-, Aktivitäts- und Abfrageaufgaben. Unterscheiden Sie damit fehlende Worker, belegte Plätze, serverseitige Lease-/Ratenbegrenzung und Abfrageüberlauf.

## Operatoroberfläche (Waterline) {#operator-ui-waterline}

Waterline ist die Weboberfläche des Servers. Sie listet Ihre Workflows auf und
zeigt jeden Schritt eines Laufs. Standardmäßig ist sie ausgeschaltet. Schalten
Sie sie beim Start des Servers ein:

```dotenv
DW_WATERLINE_ENABLED=true
```

Öffnen Sie dann `/waterline/` unter der Adresse des Servers, zum Beispiel
`https://server.example.com/waterline/`, und melden Sie sich mit einem
`viewer`-, `operator`- oder `admin`-Token oder mit `DW_AUTH_TOKEN` an. Solange
Waterline ausgeschaltet ist, antwortet diese Adresse nur mit
`Invalid or missing authentication token.`

Auf Ihrem eigenen Rechner ohne HTTPS setzen Sie zusätzlich
`DW_WATERLINE_COOKIE_SECURE=false`, sonst verwerfen manche Browser die Anmeldung.
Öffnen Sie dann `http://localhost:8080/waterline/`.

`DW_WATERLINE_PATH` verlegt die Seite auf einen anderen absoluten Pfad. Sie ist nur auf Englisch verfügbar, lädt nichts von anderen Hosts und sendet keine Telemetrie. Sitzungen und Proxys beschreibt die Seite [Überwachung](/docs/monitoring#built-in-waterline).

Das separate Dienst-Image `durableworkflow/waterline` ist seit 3.52.1 abgekündigt und erhält Sicherheitskorrekturen bis 2027-06-30. Wechseln Sie mit [Wechsel zum in den Server integrierten Waterline](/docs/waterline-migration/) davon weg.

## Bereitstellung {#deployment}

Wählen Sie mit dem [Leitfaden für Selbsthosting-Bereitstellungen](/docs/deployment) eine unterstützte Topologie, bevor Sie Produktionsverkehr bereitstellen. Er unterscheidet lokale Entwicklung, Einzelknotenproduktion, kleine Clusterbereitstellungen, das Helm-Chart für Kubernetes und supportbegleitete Topologien.

Der selbstständig nutzbare Vertrag für kleine Cluster ist bewusst eng gefasst: 2–3 native Server-Replikate hinter einem zustandslosen Load Balancer, eine gemeinsame externe MySQL- oder PostgreSQL-Datenbank, ein gemeinsames Volume für externe Payload-Objekte und unabhängig skalierte Worker. Jedes Replikat führt die API und seine Wartung aus, daher gibt es kein Redis, keinen Queue-Worker und keinen Scheduler. Tauschen Sie Replikate innerhalb einer nativen Minor-Reihe einzeln nach dem [Vertrag für rollierende Upgrades](/docs/rolling-upgrades) aus, und stoppen Sie alle Replikate für eine Veröffentlichung, die `schema-upgrade` benötigt. SQLite-Clustering, Aktiv/Aktiv über mehrere Regionen und providerspezifisches Failover liegen außerhalb dieses Vertrags, bis sie gesondert validiert sind. Der Abschnitt [Kleine Clusterbereitstellungen](/docs/deployment#small-clustered-deployments) enthält den vollständigen Vertrag, und das Helm-Chart deckt Kubernetes ab. Material zu Aktiv/Passiv über mehrere Regionen im [Selbsthosting-Leitfaden](/docs/deployment#activepassive-multi-region) ist ein supportbegleiteter Evaluierungsleitfaden, kein nachgewiesener selbstständig nutzbarer Vertrag; jede Kandidatenregion muss weiterhin mit der dokumentierten Einregionen- oder Kleinclusterform beginnen.

Beginnen Sie bei selbst gehosteten Serverbereitstellungen mit veröffentlichten Images statt mit Builds aus dem Quellbaum:

- Docker Hub: `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry: `%%artifact.serverGhcrImage%%`
- Compose mit veröffentlichtem Image: [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%)
- Helm-Chart: `%%artifact.helmChartInstallIdentity%%`

Produktionsbereitstellungen sollten einen Versionstag oder Image-Digest festlegen, rollenbezogene Zugangsdaten verwenden, den nativen Server vor der Annahme von Verkehr sein Schema beim Start prüfen lassen und die Bereitschaft mit `/api/ready`, `/api/cluster/info` und der Worker-Registrierung nachweisen. Wechseln Sie Produktionsverkehr nicht allein anhand von `/api/health`.

## API-Referenz {#api-reference}

Die [Server-API-Referenz](/docs/polyglot/server-api-reference) beschreibt jeden Endpunkt einschließlich Headern, Rollen, Worker-Routen, externem Payload-Speicher und benannten Fehlergründen.

Server bietet drei API-Oberflächen:

### Steuerungsebene {#control-plane}

Starten, beschreiben, signalisieren, abfragen, aktualisieren, abbrechen und terminieren Sie Workflows; verwalten Sie Namespaces, Queues, Schedules, Suchattribute und Worker. Jede Steuerungsanfrage benötigt `X-Durable-Workflow-Control-Plane-Version: 2`; andernfalls folgt `missing_control_plane_version`.

Wichtige Endpunkte:
- `POST /api/workflows`: Workflow starten
- `GET /api/workflows/{id}`: Workflow beschreiben
- `POST /api/workflows/{id}/signal/{name}`: Signal senden
- `POST /api/workflows/{id}/query/{name}`: Abfrage ausführen
- `POST /api/workflows/{id}/update/{name}`: Update ausführen
- `POST /api/workflows/{id}/cancel`: Lauf sofort abgebrochen schließen
- `POST /api/workflows/{id}/terminate`: sofort terminieren
- `GET /api/workflows/{id}/runs/{runId}/history`: Historie auflisten
- `GET /api/workflows/{id}/runs/{runId}/history/export`: Replay-Paket exportieren
- `GET /api/namespaces`, `POST /api/namespaces`, `GET|PUT /api/namespaces/{namespace}`: Namespaces verwalten
- `GET /api/workers`, `GET|DELETE /api/workers/{id}`: Worker-Flotte verwalten
- `GET /api/task-queues`, `GET /api/task-queues/{taskQueue}`: Rückstand, Poller, Leases und Zulassung prüfen
- `GET|POST /api/schedules`, `GET|PUT|DELETE /api/schedules/{id}`, `POST /api/schedules/{id}/{pause|resume|trigger|backfill}`: Schedules verwalten
- `GET|POST|DELETE /api/search-attributes`: Suchattribute verwalten
- `GET|POST|PUT|DELETE /api/service-endpoints...`: rein administrativer Service-Katalog, verschachtelte Dienste, Vorgangsbindungen und dauerhafte Aufruf-Snapshots
- `POST /api/system/repair/pass`, `POST /api/system/activity-timeouts/pass`, `POST /api/system/retention/pass`: Betriebsdurchläufe

Steuerungsantworten einschließlich Historienlisten enthalten verschachtelte `control_plane`-Metadaten für Vorgang und Antwortvertragsversion. Historienexport wird bewusst nicht umhüllt: Das Replay-Paket bleibt unverändert, damit Prüfsumme und optionale Signatur genau das empfangene Artefakt abdecken.

Validierungsfehler liefern HTTP 422 mit `reason: validation_failed`, `errors` und `validation_errors`. Workflow-Routen projizieren dies auch nach `control_plane.reason` und `control_plane.validation_errors`. Laufbezogene Befehlsrouten geben die URL-`run_id` in Antwort und `control_plane.run_id` zurück, um Instanzbefehle von ausdrücklich gewählten Läufen zu unterscheiden.

Queue-Sichtbarkeit unterscheidet wachsenden dauerhaften Rückstand, fehlende Worker-Plätze und Server-Zulassungsgrenzen. `GET /api/task-queues` liefert je Queue eine Übersicht; `GET /api/task-queues/{taskQueue}` ergänzt `pollers` und `current_leases`. Beide bieten `stats.approximate_backlog_count`, `stats.approximate_backlog_age_seconds`, `stats.workflow_tasks.*` und `stats.activity_tasks.*`. Das Detailobjekt `admission` trennt Worker-Kapazität von serverseitiger Queue-/Abfragedrosselung. Flottenweiter Zufluss und Versand stehen unter `operator_metrics.backlog.tasks_added_last_minute` und `operator_metrics.backlog.tasks_dispatched_last_minute`; die Queue-Routen bieten denselben Vergleich als `stats.tasks_added_last_minute` und `stats.tasks_dispatched_last_minute`.

### Worker-Protokoll {#worker-protocol}

Worker registrieren sich, pollen Aufgaben, senden Heartbeats und schließen Aufgaben ab. Erforderlich ist `X-Durable-Workflow-Protocol-Version: 1.0`.

Wichtige Endpunkte:
- `POST /api/worker/register`: Worker registrieren
- `POST /api/worker/workflow-tasks/poll`: Workflow-Aufgaben per Long Poll abrufen
- `POST /api/worker/workflow-tasks/{id}/complete`: Workflow-Aufgabe abschließen
- `POST /api/worker/query-tasks/poll`: von Server geroutete Workflow-Abfragen per Long Poll abrufen
- `POST /api/worker/query-tasks/{id}/complete`: Abfrage abschließen
- `POST /api/worker/query-tasks/{id}/fail`: Abfrage fehlschlagen lassen oder ablehnen
- `POST /api/worker/activity-tasks/poll`: Aktivitätsaufgaben per Long Poll abrufen
- `POST /api/worker/activity-tasks/{id}/complete`: Aktivitätsaufgabe abschließen

Einzelheiten stehen im [Worker-Protokoll](/docs/polyglot/worker-protocol).

### Erkennung ohne Versionierung {#discovery-unversioned}

Nur Erkennungs- und Gesundheitsendpunkte benötigen **kein** `X-Durable-Workflow-Control-Plane-Version`:

- `GET /api/health`: Liveness-Prüfung der Datenbank ohne Authentifizierung
- `GET /api/ready`: Bereitschaftsschranke ohne Authentifizierung
- `GET /api/cluster/info`: Fähigkeiten, Protokollversionen und einziger Avro-Codec. Clients fragen dies zuerst ab, um unterstützte Steuerungs- und Worker-Versionen zu erkennen.

## Fehlersuche {#troubleshooting}

### Worker erhalten keine Aufgaben {#workers-not-receiving-tasks}

**Prüfen:**
1. Sind Worker registriert? `curl http://localhost:8080/api/workers -H "Authorization: Bearer $TOKEN" -H "X-Durable-Workflow-Control-Plane-Version: 2" -H "X-Namespace: default"`
2. Pollen sie die richtige Queue?
3. Startete der Workflow mit passender Queue?

### Long-Poll-Verbindungen laufen sofort ab {#long-poll-connections-timing-out-immediately}

**Prüfen:**
1. Liegt das Load-Balancer-Zeitlimit über dem Long-Poll-Zeitlimit, standardmäßig 60 s?

### Datenbankverbindungsfehler {#database-connection-errors}

**Prüfen:**
1. Datenbankhost und Port richtig?
2. Zugangsdaten gültig?
3. Datenbank vorhanden?
4. Meldet der Server `native_child_checkpoint_trigger_privilege_required` im Log?
   Dann braucht MySQL [eine weitere Einstellung](#published-image-mysql).
5. Meldet der Server beim Start im Log eine Schema-Ablehnung? Er lehnt eine
   Datenbank ab, die er nicht kennt. Stammt sie von Server 2.x, siehe
   [Workloads zwischen Laufzeiten verschieben](./runtime-migration.md#php-server-2).

### Authentifizierungsfehler {#auth-failures}

**Prüfen:**
1. Entspricht `DW_AUTH_DRIVER` dem Client-Verfahren?
2. Stimmt das Token zwischen Server und Client überein?
3. Ist der Authentifizierungsheader vorhanden? `Authorization: Bearer $TOKEN`

## Weitere Informationen {#learn-more}

- [Worker-Protokollreferenz](/docs/polyglot/worker-protocol): vollständiger Worker-API-Vertrag
- [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/): Eine eingebettete oder v1-Laravel-Anwendung auf den Server umstellen
- [Python-SDK](/docs/polyglot/python): Python-Worker entwickeln
- [CLI](/docs/polyglot/cli): Befehlszeilenschnittstelle
- [Server-Repository](https://github.com/durable-workflow/server): Quellcode, Issues und Releases
