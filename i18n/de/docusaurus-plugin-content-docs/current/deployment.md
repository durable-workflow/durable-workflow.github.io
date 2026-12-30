---
title: Den Server in Produktion betreiben
description: Den Server für die Produktion auf einem Rechner, auf mehreren oder auf Kubernetes installieren, mit Tokens, HTTPS, Backups und Upgrades.
tags:
  - deployment
  - operations
  - kubernetes
  - docker
keywords:
  - Produktion
  - Docker Compose
  - Helm
  - Backup
  - Upgrade
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Den Server in Produktion betreiben {#self-hosting-deployments}

Der Server besteht aus einem Programm und einer Datenbank. Einen Scheduler, eine
Queue oder Redis braucht er nicht, und seine Tabellen legt er beim ersten Start
selbst an. Ihre Worker sind eigene Programme, die sich mit ihm verbinden.

Wählen Sie, wo er laufen soll:

| Sie haben | Verwenden Sie |
| --- | --- |
| Einen Rechner | [Docker Compose](#single-node-production) mit MySQL. Damit fangen die meisten an |
| Kubernetes | [Das Helm-Chart](#helm-chart-for-kubernetes) mit Ihrer eigenen Datenbank |
| Mehrere Rechner, weil die API erreichbar bleiben muss, wenn einer ausfällt | [Mehrere Server](#small-clustered-deployments) hinter einem Load Balancer |

Wenn Sie den Server nur auf Ihrem eigenen Rechner ausprobieren möchten, finden
Sie auf der [Server-Seite](./polyglot/server.md) kürzere Befehle.

## Eine Datenbank wählen {#database}

| Datenbank | Getestete Versionen | Geeignet für |
| --- | --- | --- |
| SQLite | eingebaut | Einen einzelnen Server, zum Ausprobieren |
| PostgreSQL | 17 und 18 | Produktion |
| MySQL | 8.0 und 8.4 | Produktion |
| MariaDB | 10.11 | Wenn Sie MariaDB bereits betreiben. Testen Sie sie vorher mit Ihrer Last |

Nehmen Sie eine Version, die der Hersteller noch pflegt. TiDB, Vitess,
PlanetScale und andere verteilte Datenbanken testen wir nicht.

## Ein Rechner {#single-node-production}

1. Laden Sie die Compose-Datei herunter:

   ```bash
   curl -fsSLO %%artifact.serverComposeUrl%%
   ```

2. Speichern Sie Ihre Einstellungen als `durable-workflow.prod.env`, aber nicht
   in der Versionsverwaltung. Ersetzen Sie jeden Wert, der mit `replace`
   beginnt, zum Beispiel durch die Ausgabe von `openssl rand -hex 32`:

   ```env
   %%artifact.serverImageEnv%%

   DB_DATABASE=durable_workflow
   DB_USERNAME=workflow
   DB_PASSWORD=replace-with-random-password
   DB_ROOT_PASSWORD=replace-with-random-root-password

   DW_AUTH_TOKEN=replace-with-random-shared-token
   DW_WORKER_TOKEN=replace-with-worker-token
   DW_OPERATOR_TOKEN=replace-with-operator-token
   DW_ADMIN_TOKEN=replace-with-admin-token
   ```

3. Starten Sie den Server:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml up -d --wait
   ```

4. Prüfen Sie, ob er antwortet:

   ```bash
   curl http://localhost:8080/api/ready
   ```

Der Server ist nur unter `127.0.0.1:8080` erreichbar, und MySQL ist von außen
gar nicht erreichbar. Erledigen Sie jetzt, was in den nächsten beiden
Abschnitten steht, bevor andere den Server benutzen.

## Tokens und HTTPS {#security}

- **Stellen Sie einen Reverse Proxy mit HTTPS vor den Server.** Er selbst kann
  kein HTTPS. Geben Sie dem Proxy genug Zeit für die [langen
  Anfragen](#worker-long-poll-timeout-budgets) der Worker.
- **Geben Sie jedem Programm nur das Token, das es braucht:**

  | Token | Für |
  | --- | --- |
  | `DW_WORKER_TOKEN` | Worker |
  | `DW_OPERATOR_TOKEN` | Ihre Anwendung, `dw` und Personen, die Workflows starten, ihnen Signale senden oder sie abbrechen |
  | `DW_ADMIN_TOKEN` | Namespaces und Einstellungen |
  | `DW_AUTH_TOKEN` | Niemanden. Es darf alles, was ein Admin-Token darf. Halten Sie es geheim |

- **Verschlüsseln Sie die Verbindung zur Datenbank,** wenn diese auf einem
  anderen Rechner läuft, siehe
  [Datenbank-TLS](./polyglot/server-config-reference.md#database-tls).
- **Argumente, Ergebnisse und Fehlermeldungen werden unverändert gespeichert.**
  Wenn sie personenbezogene Daten enthalten, [verschlüsseln Sie sie im
  SDK](./polyglot/payload-protection.md) und legen Sie fest, wie lange beendete
  Workflows [aufbewahrt](./retention.md) werden. Workflow-IDs und Suchattribute
  werden nie verschlüsselt.

## Backups {#backups}

Sichern Sie zwei Dinge gemeinsam, vor jedem Upgrade und nach einem festen
Zeitplan:

- **Die Datenbank.** Sie enthält alle Workflows.
- **Das Volume `server_storage`,** eingebunden unter `/app/storage`. Es enthält
  [große Werte](./features/external-payload-storage.md), falls Sie diese
  außerhalb der Datenbank speichern.

Bewahren Sie die Datei mit den Einstellungen und die Version des Images beim
Backup auf. Alle Schritte stehen in der [Anleitung zum Sichern und
Wiederherstellen](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md).
Proben Sie die Wiederherstellung einmal, bevor Sie sie brauchen.

## Den Server aktualisieren {#upgrading}

Lesen Sie die [Release
Notes](https://github.com/durable-workflow/server/releases) aller Versionen
zwischen Ihrer und der neuen. Dort steht, ob sich das Datenbankschema ändert.

**Aktualisieren Sie den Server und die Worker zusammen:** Halten Sie die Worker an, aktualisieren
Sie den Server, und starten Sie die neuen Worker.

**Das Schema bleibt gleich:** Machen Sie ein Backup, ändern Sie
`DW_SERVER_IMAGE` in den Einstellungen und führen Sie diesen Befehl aus:

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

Bei mehreren Servern [ersetzen Sie einen nach dem
anderen](./polyglot/worker-build-id-rollout.md#replace-servers).

**Das Schema ändert sich:** Alle Server müssen anhalten.

1. Halten Sie den Server an und lassen Sie die Datenbank laufen:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```

2. Machen Sie ein Backup. Nur damit kommen Sie zurück, denn ein älterer Server
   lehnt das neue Schema ab.
3. Ändern Sie `DW_SERVER_IMAGE` in den Einstellungen und starten Sie den Server
   wie oben. Er aktualisiert das Schema selbst.

Sie können Versionen überspringen, wenn kein Lauf offen ist. Nur eine Version vor 3.59.0 braucht zuerst
[einen Schritt mit Server 3.75.1](https://github.com/durable-workflow/server/blob/main/docs/upgrading.md#from-358-or-older).

## Workflows, die monatelang warten {#long-waits}

Wenn Ihre Workflows Wochen oder Monate warten, suchen Sie nach alten Läufen, bevor
Sie den Server oder ein SDK auf eine neue Minor-Version aktualisieren.

**Ein offener Lauf geht nach dem Update auf die nächste Minor-Version weiter,**
zum Beispiel von 3.77 auf 3.78, und zwar mit jedem SDK. Ein Lauf, der zwei
Minor-Versionen früher begonnen hat, kann mit einem Fehler stehen bleiben.
Patch-Versionen wie 3.77.1 auf 3.77.2 zählen nicht.

Suchen Sie also Läufe, die vor Ihrem letzten Update auf eine Minor-Version
begonnen haben. Setzen Sie dessen Zeitpunkt ein, und tun Sie das in jedem Namespace:

```bash
dw workflow:list --status=running --query='StartTime < "2026-12-24T18:00:00Z"'
```

Ist die Liste leer, aktualisieren Sie. Wenn nicht, haben Sie zwei Möglichkeiten:

- **Warten Sie mit dem Update,** bis diese Läufe beendet sind.
- **Lassen Sie sie als neue Läufe weitergehen (Continue-as-new).** Der neue Lauf hat eine frische
  Historie von der Version, die Sie jetzt verwenden. Also geht er auch nach dem
  nächsten Update weiter.

Für die zweite Möglichkeit muss der Workflow vorbereitet sein. Lassen Sie ihn auf
sein Datum oder auf ein Signal warten, je nachdem, was zuerst kommt, und
[als neuer Lauf weitergehen](./features/continue-as-new.md), wenn das Signal eintrifft.
Übergeben Sie das Datum als Argument, nicht die Anzahl der Tage. Senden Sie dann
das Signal an die Läufe in der Liste:

```bash
dw batch:signal renew --manifest=renew.jsonl \
  --query='StartTime < "2026-12-24T18:00:00Z"'
```

Führen Sie den ersten Befehl noch einmal aus. Zeigt er noch Läufe, wiederholen Sie
das Signal mit einer neuen Manifest-Datei. Ist die Liste leer, können Sie aktualisieren.

### Wenn ein Lauf nach einem Update stehen bleibt {#stopped-after-upgrade}

Der Lauf bleibt offen, und Sie finden den Fehler im Log des Workers und in
[Waterline](./monitoring.md#built-in-waterline). Der Worker vergleicht jeden Schritt
mit der Historie. Deshalb bleibt er stehen, statt einen anderen Weg zu nehmen. Gehen Sie
auf die SDK-Version zurück, die Sie vorher verwendet haben, dann geht der Lauf dort
weiter, wo er war. Das geht, solange der Server diese Version annimmt.

## Kubernetes {#helm-chart-for-kubernetes}

Sie brauchen eine Datenbank außerhalb des Charts und zwei Secrets: eines mit
`DB_USERNAME` und `DB_PASSWORD`, eines mit den [Tokens](#security).

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

Eine vollständige `my-values.yaml` steht im [README des
Charts](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow).
Gut zu wissen:

- Chart %%artifact.helmChartVersion%% installiert Server
  %%artifact.helmChartAppVersion%%. Beide haben eigene Versionsnummern.
- Standardmäßig läuft ein Server. Für mehrere verlangt das Chart ein Volume, das
  mehrere Pods gemeinsam nutzen können, also `ReadWriteMany`.
- Lesen Sie vor einem Upgrade die
  [Upgrade-Hinweise](%%artifact.helmChartUpgradeUrl%%) aller Chart-Versionen
  dazwischen. Wenn sich das Schema ändert, skalieren Sie den Server auf null,
  machen Sie ein Backup und führen Sie das Upgrade mit
  `native.schemaUpgrade.enabled=true` aus.

### Ihre Worker auf Kubernetes {#sdk-workers-on-kubernetes}

Ein Worker ist ein gewöhnliches Deployment mit Ihrem eigenen Image. Legen Sie
zuerst das Secret an:

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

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

`Client.from_env()` in Python und die Laravel-Integrationen lesen
[diese Variablen](./polyglot/sdk-environment.md) selbst. Überall sonst liest Ihr
Programm sie und übergibt sie dem SDK.
Ein Worker hat keinen
HTTP-Port und deshalb auch keinen Health Check. Ob er arbeitet, zeigt
`dw task-queue:describe orders`.

### Einen Worker ohne Verlust von Arbeit anhalten {#sdk-worker-pod-shutdown}

Docker und Kubernetes senden SIGTERM, warten und beenden den Container dann
zwangsweise. Nach dem Signal fragt der Worker nicht mehr nach neuen Tasks und schließt
die laufenden mit ihren lokalen Aktivitäten ab. Ein Task, der schon zu ihm unterwegs war,
geht nicht verloren: Dieser Worker erledigt ihn noch, oder ein anderer bekommt ihn.

| SDK | Was Sie tun | Zeit zum Abschließen (Standard) |
| --- | --- | --- |
| Go | Übergeben Sie `Run` einen Kontext aus `signal.NotifyContext(ctx, syscall.SIGTERM)` | 20 Sekunden |
| PHP | Nichts. Die Erweiterung `pcntl` muss installiert sein | Bis die Aktivität endet |
| Python | Nichts, `await worker.run()` erledigt das | 30 Sekunden |
| Rust | `worker.run_until(stop_signal())` | 25 Sekunden |
| TypeScript | Übergeben Sie `run({ signal })` ein `AbortSignal`, das bei SIGTERM auslöst | 25 Sekunden |

- **Geben Sie dem Container mehr Zeit als dem Worker.** Docker beendet ihn nach
  10 Sekunden, Kubernetes nach 30. Setzen Sie `stop_grace_period` in Ihrer
  Compose-Datei oder `terminationGracePeriodSeconds` wie im Beispiel oben.
- Starten Sie Ihr Programm direkt und nicht über eine Shell, sonst kommt das
  Signal nie bei ihm an: `ENTRYPOINT ["python", "worker.py"]`.
- Eine Aktivität, die länger als diese Zeit braucht, wird mittendrin beendet
  und [läuft dann erneut](./defining-workflows/activities.md#options).

### Worker auf null skalieren {#sdk-workers-from-zero}

KEDA kann Worker starten, sobald Tasks eintreffen. Setzen Sie `DW_METRICS_TOKEN`
am Server, lassen Sie Prometheus `/metrics?namespace=default` lesen und
skalieren Sie nach dieser Abfrage:

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

Alles Nötige enthalten die
[Beispieldateien](https://github.com/durable-workflow/server/tree/main/k8s/helm/examples/autoscaling).

## Mehrere Server {#small-clustered-deployments}

Mit mehreren Servern bleibt die API erreichbar, wenn einer ausfällt. Ein
einzelner Workflow wird dadurch nicht schneller, und auch
[Zeitpläne](./features/schedules.md#pass-size-and-bursts) starten nicht
schneller.

| Alle Server brauchen | Sonst passiert das |
| --- | --- |
| Dieselbe PostgreSQL- oder MySQL-Datenbank. SQLite funktioniert nur mit einem Server | Sie können sich die Arbeit nicht teilen |
| Dasselbe Volume unter `/app/storage` | Ein Server kann die großen Werte nicht lesen, die ein anderer gespeichert hat |
| Dieselben Tokens und denselben `DW_SERVER_KEY` | Ein Token funktioniert auf einem Server und auf einem anderen nicht |
| Jeweils eine eigene `DW_SERVER_ID`, standardmäßig der Hostname | Sie sehen nicht, welcher Server geantwortet hat |
| Einen Load Balancer, der `GET /api/ready` abfragt | Anfragen gehen an einen Server, der seine Datenbank verloren hat |
| Jeweils vier [Datenbankverbindungen](#sql-connection-budgets) | Einige können sich nicht verbinden |

Der Load Balancer darf jede Anfrage an einen beliebigen Server schicken. Legen
Sie das Schema an, bevor Sie den ersten Server starten: Führen Sie dazu das
Image einmal mit dem Befehl `schema-bootstrap` aus.

**Prüfen Sie das Volume selbst,** denn `dw storage:test` testet nur den Server,
der antwortet:

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

Diese Grenzen gelten pro Server, die Summe wächst also mit ihrer Zahl:
`DW_WORKER_LONG_POLL_MAX_CONCURRENT`, `DW_QUERY_TASK_POLL_MAX_CONCURRENT` und
`DW_AUTH_FAILURE_LIMIT`. Setzen Sie `DW_TRUSTED_PROXIES` auf Ihren Load
Balancer, sonst teilen sich alle Clients einen Zähler für fehlgeschlagene
Anmeldungen.

Wir testen das mit zwei und drei Servern. Während eines Failovers der Datenbank
selbst schlägt `/api/ready` fehl, und Clients bekommen Fehler, bis sie wieder da
ist. **Einen vollständigen Failover-Test haben wir nicht veröffentlicht.**
Proben Sie Ihren also, bevor Sie sich darauf verlassen. Eine Installation kann
nicht in mehreren Regionen gleichzeitig laufen. Bei weitergehenden Plänen hilft
der [Support](./support.md).

## Zeitlimits von Proxys {#worker-long-poll-timeout-budgets}

Die Anfrage eines Workers nach Arbeit bleibt bis zu 60 Sekunden offen, wenn es
nichts zu tun gibt. Schließt ein Proxy, ein Load Balancer oder eine Firewall sie
früher, stehen im Log des Workers 502- und 504-Fehler, und Tasks starten später.

**Erlauben Sie mindestens 75 Sekunden ohne Daten,** und zwar auf jeder Station.
In Nginx:

```nginx
proxy_read_timeout 75s;
```

## Datenbankverbindungen {#sql-connection-budgets}

Jeder Server öffnet höchstens vier. Während Sie Server nacheinander ersetzen,
läuft einer mehr. Auch Backups und andere Werkzeuge brauchen welche. Worker und
Clients verbinden sich nicht mit der Datenbank.

Ein Connection Pooler wie PgBouncer zwischen dem Server und PostgreSQL kann
Transaktionen und Prepared Statements stören. Verbinden Sie den Server direkt
oder testen Sie vorher Ihren Pooler und dessen Modus.

## Health Checks {#readiness-contract}

| Adresse | Wofür |
| --- | --- |
| `GET /api/ready` | Für Load Balancer und um auf einen neuen Server zu warten. Antwortet mit 200, wenn die Datenbank lesbar ist und ihr Schema passt |
| `GET /api/health` | Für einen schnellen Blick. Schlägt fehl, wenn die Datenbank weg ist. Starten Sie den Server deswegen also nicht neu |

Beide brauchen kein Token. Metriken und Alarme beschreibt
[Überwachung](./monitoring.md).
