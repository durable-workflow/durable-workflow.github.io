---
sidebar_position: 2
title: Den Server installieren
description: Den Durable Workflow Server mit SQLite, PostgreSQL oder MySQL starten, seine Tokens und Namespaces einrichten, seine Weboberfläche einschalten und Probleme beim Start lösen.
tags:
  - server
  - docker
keywords:
  - Durable Workflow Server
  - Docker
  - PostgreSQL
  - MySQL
---

# Den Server installieren {#server}

Der Server speichert den Zustand Ihrer Workflows und verteilt Arbeit an Ihre
Worker. Er ist ein einzelnes Programm, wird als Container-Image veröffentlicht
und legt alles in einer Datenbank ab.

Wenn Sie noch keinen Workflow ausgeführt haben, beginnen Sie mit dem
[Schnellstart](/docs/quickstart/). Für die Produktion lesen Sie [Den Server in
Produktion betreiben](../deployment.md).

## Den Server starten {#quick-start}

| Sie möchten | Verwenden Sie |
| --- | --- |
| ihn auf Ihrem Rechner ausprobieren | [SQLite](#published-image--sqlite) |
| einen Server mit PostgreSQL | [PostgreSQL](#published-image-postgresql) |
| einen Server mit MySQL | [MySQL](#published-image-mysql) oder die [Compose-Datei](#published-image--compose) |

In diesen Beispielen lautet das Token `dev-token`, und der Server ist nur von
Ihrem eigenen Rechner aus erreichbar, unter `http://localhost:8080`.

### Mit SQLite {#published-image--sqlite}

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

Die Datenbank ist eine Datei im Volume und bleibt deshalb erhalten, wenn Sie den
Container ersetzen.

### Mit PostgreSQL {#published-image-postgresql}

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

Das funktioniert auch mit PostgreSQL 18. Dessen Image legt die Daten woanders
ab, verwenden Sie dafür also `-v durable-workflow-db:/var/lib/postgresql`. Wenn
Sie schon eine Datenbank haben, lassen Sie den zweiten Befehl weg und tragen Sie
bei den `DB_`-Werten Ihre eigenen ein.

### Mit MySQL {#published-image-mysql}

Verwenden Sie die Befehle für PostgreSQL, aber mit dieser Datenbank und mit
`DB_CONNECTION=mysql` für den Server. Wenn Sie vorher PostgreSQL ausprobiert
haben, [entfernen Sie es](#clean-up) zuerst, denn beide verwenden dieselben
Namen:

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

Die letzte Einstellung ist nötig, weil der Server in seiner Datenbank Trigger
anlegt. Bei einem verwalteten MySQL setzen Sie `log_bin_trust_function_creators`
in dessen Parametergruppe.

### Mit Compose {#published-image--compose}

Damit startet der Server mit MySQL:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

### Alles wieder entfernen {#clean-up}

Damit entfernen Sie den Server und die Datenbank aus diesen Beispielen, samt
allen Daten:

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

## Einstellungen {#configuration}

Alle Einstellungen sind Umgebungsvariablen. Diese brauchen die meisten
Installationen:

| Einstellung | Bedeutung |
| --- | --- |
| `DW_AUTH_TOKEN` | Erforderlich. Das Token, das alles darf, bis Sie [Tokens für einzelne Rollen](#authentication) setzen |
| `DB_CONNECTION` | `sqlite`, `mysql`, `mariadb` oder `pgsql` |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | Ihre Datenbank |
| `DW_WATERLINE_ENABLED` | `true` schaltet die [Weboberfläche](#operator-ui-waterline) ein |
| `DW_HISTORY_RETENTION_DAYS` | Wie lange neue Namespaces beendete Workflows aufbewahren, ohne Angabe 30 Tage |

Alle weiteren stehen in der
[Konfigurationsreferenz](./server-config-reference.md).

## Tokens {#authentication}

Jeder Client und jeder Worker sendet ein Token als
`Authorization: Bearer <token>`. `dw` und die SDKs für Go, PHP und Python lesen
es aus `DURABLE_WORKFLOW_AUTH_TOKEN`; ihre Worker sehen zuerst in
`DURABLE_WORKFLOW_WORKER_TOKEN` nach. In Rust und TypeScript übergibt Ihr
Programm das Token.

Mit `DW_AUTH_TOKEN` allein darf jeder alles. Bevor andere den Server benutzen,
geben Sie jedem Programm [nur das Token, das es
braucht](../deployment.md#security):

```bash
DW_WORKER_TOKEN=worker-secret      # run tasks
DW_OPERATOR_TOKEN=operator-secret  # start, signal and cancel workflows
DW_ADMIN_TOKEN=admin-secret        # namespaces and settings
```

Sobald Sie eines davon setzen, lassen sich mit `DW_AUTH_TOKEN` keine Worker mehr
betreiben.

## Namespaces {#namespaces}

Ein Namespace trennt die Workflows eines Teams oder einer Anwendung von allen
anderen. Der Server legt `default` an, und alles verwendet diesen Namespace,
solange Sie nichts anderes angeben. So legen Sie einen weiteren an:

```bash
dw namespace:create production --description="Production workflows" --retention=90
export DURABLE_WORKFLOW_NAMESPACE=production
```

Legen Sie ihn an, bevor ein Worker oder Client ihn verwendet, sonst antwortet
der Server mit `namespace_not_found`. Einzelheiten stehen in [Namespaces und
Tokens](./namespace-auth-workers.md).

## Die Weboberfläche {#operator-ui-waterline}

Waterline ist die Weboberfläche des Servers. Sie listet Ihre Workflows auf und
zeigt jeden Schritt eines Laufs. Schalten Sie sie beim Start des Servers ein:

```dotenv
DW_WATERLINE_ENABLED=true
```

Öffnen Sie dann `/waterline/` unter der Adresse des Servers und melden Sie sich
mit einem seiner Tokens an.

Auf Ihrem eigenen Rechner ohne HTTPS setzen Sie außerdem
`DW_WATERLINE_COOKIE_SECURE=false`, sonst vergessen manche Browser die Anmeldung
sofort wieder. Die Seite ist dann unter `http://localhost:8080/waterline/`
erreichbar. Weitere Einstellungen stehen unter
[Überwachung](../monitoring.md#built-in-waterline).

## Wenn etwas nicht funktioniert {#troubleshooting}

Sehen Sie zuerst im Log des Servers nach, zum Beispiel mit
`docker logs durable-workflow-server`.

| Problem | Grund |
| --- | --- |
| Der Server hält beim ersten Start mit `native_child_checkpoint_trigger_privilege_required` an | MySQL braucht [eine weitere Einstellung](#published-image-mysql) |
| Er hält mit `native_schema_upgrade_required` an | Die Datenbank stammt von einer älteren Version. [Aktualisieren Sie das Schema](../deployment.md#upgrading) |
| Er hält an, weil er die Datenbank nicht kennt | Die Datenbank stammt von Server 2.x oder gehört zu etwas anderem. Siehe [Workloads zwischen Laufzeiten verschieben](./runtime-migration.md#php-server-2) |
| Jede Anfrage wird mit 401 beantwortet | Das Token fehlt oder ist nicht das des Servers |
| Ein Worker bekommt 403 | Er verwendet `DW_AUTH_TOKEN`, obwohl Sie eines der [Tokens für einzelne Rollen](#authentication) gesetzt haben |
| Ein Workflow läuft nicht an | Kein Worker hört auf seine Task-Queue. Vergleichen Sie die Queue in `dw workflow:list` mit `dw worker:list` |
| Worker melden ab und zu 502 oder 504 | Ein [Proxy](../deployment.md#worker-long-poll-timeout-budgets) schließt ihre Anfragen zu früh |
