---
sidebar_position: 14
title: Wechsel zum in den Server integrierten Waterline
description: Wechseln Sie vom abgekündigten Waterline-Dienst-Image zur in den Server integrierten Operatoroberfläche; jede WATERLINE_*-Einstellung ist ihrem Ersatz zugeordnet.
tags:
  - Waterline
  - operations
  - migration
keywords:
  - Waterline-Migration
  - Abkündigung des Waterline-Dienst-Images
  - DW_WATERLINE_ENABLED
  - integrierte Operatoroberfläche
  - WATERLINE_-Einstellungen
---

# Wechsel zum in den Server integrierten Waterline {#moving-to-the-servers-built-in-waterline}

Ab Server 3.52.1 liefert der Server Waterline, die Operatoroberfläche, über seinen eigenen Port aus. Sie betreiben keinen separaten Waterline-Container mehr neben dem Server. Dieser Leitfaden überführt eine Bereitstellung des Waterline-Dienst-Images in die integrierte Oberfläche.

| Distribution | Status | Unterstützung |
| --- | --- | --- |
| In den Server integriertes Waterline (3.52.1 und neuer) | Aktuell | Mit jeder Server-Version unterstützt. |
| Dienst-Image `durableworkflow/waterline` (letzte Version 2.25.12) | **Abgekündigt** seit Server 3.52.1. Angekündigt am 2026-12-11. | Sicherheitskorrekturen bis **2027-06-30**. Nach diesem Datum nicht mehr unterstützt. |
| Composer-Paket `durable-workflow/waterline` 2.x (eingebettetes Laravel) | Eingefroren | Unterstützt. Sicherheitskorrekturen werden fortgesetzt. Keine neuen Funktionen, und für bestehende Nutzer wird nichts entfernt. |

Abgekündigt ist nur das Dienst-Image. Wenn Sie das Composer-Paket in einer Laravel-Anwendung installieren, ist nichts in diesem Leitfaden erforderlich: Das Paket funktioniert weiter wie bisher. Das gilt auch für den in Laravel gehosteten Dienstadapter des Pakets (`WATERLINE_BACKEND=service` in Ihrer eigenen Laravel-Anwendung), den Sie auf dieselbe Weise zur integrierten Oberfläche überführen können, sobald Sie bereit sind.

Die Abkündigung gibt bestehenden Nutzern sechs Monate, bis 2027-06-30, für den Wechsel. Während des Wechsels können Sie das Image und die integrierte Oberfläche parallel betreiben, weil das Image den Server nur über dessen öffentliche API erreicht.

Bis zum Umstieg betreiben Sie das Image 2.16.0 oder neuer. 2.14.0 und 2.15.0 enthalten eine Symfony-Version mit bekannten Sicherheitslücken (CVE-2026-118514 und CVE-2026-118516).

## Was sich ändert {#what-changes}

- **Ein Prozess.** Die Oberfläche ist in das Server-Binary kompiliert. Es gibt keinen Waterline-Container, keine Datenbank, kein `/data`-Volume, keinen `APP_KEY` und keinen Umweg über das PHP-SDK. Die eingebettete Oberfläche vergrößert das Server-Binary um etwa 283 KiB.
- **Standardmäßig deaktiviert.** Eine Einstellung aktiviert sie: `DW_WATERLINE_ENABLED=true`. Sie wird unter `/waterline` ausgeliefert, sofern Sie nicht `DW_WATERLINE_PATH` setzen.
- **Persönliche Anmeldung.** Jede Person meldet sich mit ihrem eigenen Server-Token an. Der Server tauscht es gegen ein `HttpOnly`-Sitzungscookie und speichert das Token nie. Es gibt kein gemeinsames Bereitstellungstoken und keinen anonymen Zugriff.
- **Rollen vom Server.** Ein `viewer`-Token liest jede Seite und führt Workflow-Abfragen aus. Ein `operator`- oder `admin`-Token kann zusätzlich Signale senden, Updates ausführen, abbrechen, terminieren, reparieren, erneut zustellen (Redrive), archivieren und Zeitpläne ändern. Die Oberfläche blendet Steuerelemente aus, die die Sitzung nicht verwenden darf, und der Server prüft jede Anfrage.
- **Namespaces in der Oberfläche.** Sie wählen den Namespace in der Oberfläche, statt ihn mit `WATERLINE_NAMESPACE` festzulegen.
- **Gespeicherte Ansichten und Einstellungen im Browser.** Sie liegen im lokalen Speicher des Browsers und enthalten nie ein Token. In der Datenbank des Images gespeicherte Ansichten werden nicht übernommen; eine Ansicht ist jetzt die URL der Liste, teilen Sie also stattdessen den Link.
- **Cursor-basiertes Blättern.** Lauf- und Zeitplanlisten blättern mit Weiter und Zurück. Die nummerierten Seiten des Images, seine Grenze von 100 Seiten und die Ablehnung `504 page_replay_budget_exceeded` entfallen. Eine Liste kann eine begrenzte Trefferzahl von bis zu 10.000 Läufen anzeigen.
- **Nur Englisch.** Die integrierte Oberfläche hat keine weiteren Oberflächensprachen.
- **In sich geschlossen.** Sie lädt nichts von einem CDN oder einem anderen Host, funktioniert daher auch in einem vom Internet getrennten Netzwerk und sendet keine Telemetrie. Jede Antwort unter dem Pfad trägt eine strikte Content-Security-Policy.
- **Gleiche Seiten, gleiche Lesezeichen.** Dashboard, Worker und Warteschlangen, Zeitpläne, Dienste, Versionsnutzung, die Lauflisten und die Laufdetails behalten ihre Pfade unter dem Basispfad, zum Beispiel `/waterline/flows/instances/{id}`.

## Eine Bereitstellung umstellen {#move-a-deployment}

1. **Aktualisieren Sie den Server auf 3.52.1 oder neuer.** 3.52.1 fügt die Tabelle `dw_waterline_sessions` hinzu; führen Sie daher zuerst `schema-upgrade` des neuen Images aus, wie in dessen Versionshinweisen beschrieben.
2. **Aktivieren Sie die Oberfläche.** Fügen Sie `DW_WATERLINE_ENABLED=true` zur Umgebung des Servers hinzu. Setzen Sie `DW_WATERLINE_PATH` nur, wenn sie an einem anderen Ort als `/waterline` ausgeliefert werden soll. Übernehmen Sie das Umgebungsbanner mit `DW_WATERLINE_ENV_NAME` und `DW_WATERLINE_ENV_COLOR`.
3. **Geben Sie Personen Tokens.** Verwenden Sie `DW_VIEWER_TOKEN` dort, wo das Image mit `WATERLINE_ACCESS_MODE=read_only` lief. Operatoren melden sich mit `DW_OPERATOR_TOKEN` oder `DW_ADMIN_TOKEN` an. Um jeder Person eigene Zugangsdaten zu geben, aktivieren Sie Runtime-Zugangsdaten und stellen Sie pro Person welche mit der Rolle `viewer` oder `operator` aus.
4. **Leiten Sie den Browser zum Server.** Richten Sie den Hostnamen, den Personen für das Image verwendet haben, auf den Server aus, vorzugsweise auf einem eigenen Origin. Siehe [Reverse Proxys und Basispfad](#reverse-proxy-and-base-path).
5. **Melden Sie sich an und prüfen Sie die Seiten**, auf die Sie sich verlassen, in jedem Namespace, den Sie verwenden.
6. **Legen Sie gespeicherte Ansichten neu an**, indem Sie jede gefilterte Liste öffnen und sie als Lesezeichen setzen oder im Browser speichern.
7. **Entfernen Sie das Image.** Stoppen Sie den Waterline-Container, löschen Sie sein `/data`-Volume oder seine Datenbank und entfernen Sie jede `WATERLINE_*`-Einstellung. Entfernen Sie außerdem alle Namen `DW_WATERLINE_DB_*` oder `DW_WV_WATERLINE_DB_*` aus der Umgebung des Servers: Der Server liest sie nicht, warnt vor ihnen als unbekannten `DW_*`-Namen und verweigert mit ihnen den Start, wenn `DW_ENV_AUDIT_STRICT=1` gesetzt ist.

## Docker Compose {#docker-compose}

Vorher, mit der [Compose-Dienstdefinition](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml) des Images:

```yaml
services:
  waterline:
    image: durableworkflow/waterline:2.25.12
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    environment:
      APP_URL: https://waterline.example.com
      WATERLINE_SERVER_ENDPOINT: https://workflow.example.com
      WATERLINE_SERVER_TOKEN: ${DURABLE_WORKFLOW_SERVER_TOKEN}
      WATERLINE_NAMESPACE: orders
      WATERLINE_ACCESS_MODE: read_only
      WATERLINE_ALLOW_UNAUTHENTICATED: "true"
      WATERLINE_ENV_NAME: production
      WATERLINE_ENV_COLOR: "#dc3545"
      DB_CONNECTION: sqlite
      DB_DATABASE: /data/waterline.sqlite
    volumes:
      - waterline-data:/data

volumes:
  waterline-data:
```

Nachher entfallen der Dienst `waterline` und sein Volume, und der Server-Dienst erhält diese Einstellungen:

```yaml
services:
  server:
    image: durableworkflow/server:3.52.1
    environment:
      # ...the Server's existing settings...
      DW_WATERLINE_ENABLED: "true"
      DW_WATERLINE_ENV_NAME: production
      DW_WATERLINE_ENV_COLOR: red
      DW_VIEWER_TOKEN: ${DW_VIEWER_TOKEN}
      DW_OPERATOR_TOKEN: ${DW_OPERATOR_TOKEN}
```

Öffnen Sie `https://<server>/waterline/` und melden Sie sich mit einem dieser Tokens an. Wenn Sie es auf einem Entwicklungsrechner über unverschlüsseltes `http://` ausprobieren, setzen Sie zusätzlich `DW_WATERLINE_COOKIE_SECURE: "false"`; hinter HTTPS behalten Sie `true` bei.

## Kubernetes {#kubernetes}

Vorher, ein Deployment des Images mit eigenem Service und eigenem Speicher:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: waterline
spec:
  replicas: 1
  selector:
    matchLabels:
      app: waterline
  template:
    metadata:
      labels:
        app: waterline
    spec:
      containers:
        - name: waterline
          image: durableworkflow/waterline:2.25.12
          ports:
            - containerPort: 8080
          env:
            - name: WATERLINE_SERVER_ENDPOINT
              value: http://durable-workflow-server:8080
            - name: WATERLINE_SERVER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: waterline
                  key: server-token
            - name: WATERLINE_NAMESPACE
              value: orders
            - name: WATERLINE_ACCESS_MODE
              value: read_only
          volumeMounts:
            - name: data
              mountPath: /data
      volumes:
        - name: data
          persistentVolumeClaim:
            claimName: waterline-data
```

Nachher löschen Sie dieses Deployment, seinen Service, seinen PersistentVolumeClaim und sein Secret und fügen die Einstellungen zum Server hinzu.

Verwenden Sie mit dem Helm-Chart des Servers eine Chart-Version, die Server 3.52.1 oder neuer ausführt. Das Chart benötigt keine eigenen Waterline-Werte: `config.extraEnv` erreicht über die gemeinsame ConfigMap jeden Server-Pod, und `auth.extra` fügt dem Secret des Charts Einträge hinzu. Mit `auth.existingSecret` fügen Sie stattdessen einen Schlüssel `DW_VIEWER_TOKEN` zu Ihrem eigenen Secret hinzu.

```yaml
config:
  extraEnv:
    DW_WATERLINE_ENABLED: "true"
    DW_WATERLINE_ENV_NAME: production
    DW_WATERLINE_ENV_COLOR: red
auth:
  extra:
    DW_VIEWER_TOKEN: replace-with-a-long-random-token
server:
  ingress:
    enabled: true
    hosts:
      # Keep your existing API host entries next to this one.
      - host: waterline.example.com
        paths:
          - path: /waterline
            pathType: Prefix
    tls:
      - secretName: waterline-tls
        hosts:
          - waterline.example.com
```

Ohne das Chart fügen Sie dieselben Variablen zu `env` des Server-Containers oder zu der ConfigMap und dem Secret hinzu, die er liest:

```yaml
env:
  - name: DW_WATERLINE_ENABLED
    value: "true"
  - name: DW_VIEWER_TOKEN
    valueFrom:
      secretKeyRef:
        name: durable-workflow
        key: DW_VIEWER_TOKEN
```

Sitzungen liegen in der Datenbank des Servers, daher akzeptiert jedes Replikat eine Sitzung, die ein anderes Replikat erstellt hat. Liveness- und Readiness-Prüfungen bleiben auf `/api/health` und `/api/ready` des Servers; die Route `/up` des Images entfällt.

## Reverse Proxy und Basispfad {#reverse-proxy-and-base-path}

- **Pfadformat.** `DW_WATERLINE_PATH` ist ein absoluter Pfad mit führendem und ohne abschließenden Schrägstrich, etwa `/waterline` oder `/ops/waterline`. `WATERLINE_PATH` des Images hatte keinen führenden Schrägstrich (`waterline`). Der Pfad darf nicht unter `/api` oder `/metrics` liegen.
- **Entfernen Sie das Präfix nicht.** Der Server schreibt den Pfad in die Seite, die Asset-URLs und den `Path` des Cookies. Um Waterline unter `https://ops.example.com/ops/waterline/` auszuliefern, setzen Sie `DW_WATERLINE_PATH=/ops/waterline` und leiten diesen Pfad unverändert weiter:

  ```nginx
  location /ops/waterline/ {
      proxy_pass http://durable-workflow-server:8080;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-Proto $scheme;
  }
  ```

  Mit Traefik routen Sie `PathPrefix(/ops/waterline)` ohne Strip-Prefix-Middleware.
- **Ein eigener Hostname.** `WATERLINE_DOMAIN` entfällt. Geben Sie der Oberfläche einen eigenen Hostnamen über eine Proxy- oder Ingress-Regel, die diesen Host an den Server sendet. Bevorzugen Sie für Waterline einen eigenen Origin (Schema, Host und Port), der nicht mit anderen Webanwendungen geteilt wird: Jede Seite auf demselben Origin kann das Sitzungscookie des Browsers verwenden.
- **TLS am Proxy.** Der Server terminiert kein TLS. Behalten Sie hinter einem HTTPS-Proxy `DW_WATERLINE_COOKIE_SECURE=true` (den Standard) bei.
- **Nur der Oberflächenpfad.** Die Oberfläche ruft nur `{path}/session` und `{path}/api/*` auf. Der Proxy muss dafür die `/api` des Servers nicht für Browser freigeben.
- **Behalten Sie die Richtlinie bei.** Ein Proxy darf Header wie `Strict-Transport-Security` hinzufügen, sollte die vom Server gesendete Content-Security-Policy aber nicht lockern.

Die [Server-Referenz](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline) beschreibt alles, was unter dem Pfad ausgeliefert wird.

## Anmeldung und Rollen {#sign-in-and-roles}

Das Image rief den Server mit einem gemeinsamen `WATERLINE_SERVER_TOKEN` auf und beschränkte Schreibzugriffe selbst mit `WATERLINE_ACCESS_MODE`. Die integrierte Oberfläche verzichtet auf beides:

- Jede Person fügt auf der Anmeldeseite ein Server-Token ein: ein `viewer`-, `operator`- oder `admin`-Token, Runtime-Zugangsdaten mit einer dieser Rollen oder `DW_AUTH_TOKEN`. Worker- und Metrik-Zugangsdaten können sich nicht anmelden.
- Der Server tauscht das Token gegen ein Sitzungscookie (`__Secure-dw_waterline_session`, `HttpOnly`, `SameSite=Strict`). Er speichert nur einen Hash der Sitzungs-ID in `dw_waterline_sessions`. Der Browser behält das Token nie.
- „Read only for this session“ auf der Anmeldeseite meldet unabhängig von der Rolle des Tokens als Viewer an, so wie es `WATERLINE_ACCESS_MODE=read_only` tat.
- Ein Viewer kann Workflow-Abfragen ausführen, wie es der Nur-Lese-Modus des Images erlaubte.
- Eine Sitzung endet nach `DW_WATERLINE_SESSION_TTL_SECONDS` (Standard 8 Stunden), nach `DW_WATERLINE_SESSION_IDLE_SECONDS` ohne Nutzung (Standard 30 Minuten), bei der Abmeldung oder wenn sich die Zugangsdaten ändern, mit denen sie angemeldet wurde. Das Rotieren von `DW_OPERATOR_TOKEN` oder das Widerrufen von Runtime-Zugangsdaten beendet deren Sitzungen bei ihrer nächsten Anfrage.
- An einen Mandanten gebundene Runtime-Zugangsdaten sehen nur ihren eigenen Namespace. Verwenden Sie solche Zugangsdaten, um Personen auf einen Namespace festzulegen, wie es `WATERLINE_NAMESPACE` tat. Sie sehen weder das Dashboard noch die Zustandsseiten, die serverweite Systemrouten lesen; dafür ist ein statisches Rollentoken wie `DW_VIEWER_TOKEN` nötig.
- Anfragen, die etwas ändern, benötigen das CSRF-Token der Sitzung, das die Oberfläche mitsendet. Websiteübergreifende Anfragen werden abgelehnt.

`WATERLINE_ALLOW_UNAUTHENTICATED` hat keinen Ersatz. Wenn ein authentifizierender Proxy das Image geschützt hat, behalten Sie ihn auch vor dem Server bei; Personen melden sich dahinter weiterhin mit einem Server-Token an.

## Einstellungen {#settings}

Das Dienst-Image, seine Compose-Datei und die darin enthaltene Paketkonfiguration lesen 44 `WATERLINE_*`-Einstellungen. Vier haben einen Ersatz im Server. Die übrigen 40 entfallen, die meisten, weil der Prozess, die Datenbank oder der eingebettete Modus, die sie konfigurierten, nicht mehr existiert.

| Einstellung | Ersatz | Grund |
| --- | --- | --- |
| `WATERLINE_PATH` | `DW_WATERLINE_PATH` (Standard `/waterline`) | Gleicher Zweck. Ergänzen Sie den führenden Schrägstrich. Erfordert außerdem `DW_WATERLINE_ENABLED=true`. |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` | Gleiches Banner, höchstens 64 Zeichen. Der alte Name wird mit einer Warnung weiterhin gelesen, wenn der neue nicht gesetzt ist. |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR` | Erwartet einen Farbnamen, keinen Hexwert; siehe [Farben des Umgebungsbanners](#environment-badge-colors). Der alte Name wird mit einer Warnung weiterhin gelesen. |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` | Der Server entscheidet, wann ein Worker als veraltet gilt. Das Image ignorierte diese Einstellung im Dienstmodus bereits. |
| `WATERLINE_BACKEND` | Entfällt | Der Server liefert die Oberfläche selbst aus; es gibt keinen Backend-Adapter zur Auswahl. |
| `WATERLINE_SERVER_ENDPOINT` | Entfällt | Die Oberfläche wird vom Server ausgeliefert, den sie liest, auf demselben Origin. |
| `WATERLINE_SERVER_TOKEN` | Entfällt | Kein gemeinsames Token. Jede Person meldet sich mit ihrem eigenen `DW_VIEWER_TOKEN`, `DW_OPERATOR_TOKEN`, `DW_ADMIN_TOKEN` oder mit Runtime-Zugangsdaten an. |
| `WATERLINE_NAMESPACE` | Entfällt | Wird pro Sitzung in der Oberfläche gewählt. An einen Mandanten gebundene Runtime-Zugangsdaten legen einen Namespace fest. |
| `WATERLINE_ACCESS_MODE` | Entfällt | Die Rolle des Tokens entscheidet. Verwenden Sie für `read_only` ein `viewer`-Token oder „Read only for this session“, für `operator` ein `operator`- oder `admin`-Token. |
| `WATERLINE_ALLOW_UNAUTHENTICATED` | Entfällt | Es gibt keinen anonymen Zugriff. |
| `WATERLINE_READ_ONLY` | Entfällt | Einstellung des eingebetteten Hosts. Verwenden Sie ein `viewer`-Token. |
| `WATERLINE_DOMAIN` | Entfällt | Die Oberfläche wird auf dem Host des Servers ausgeliefert. Verwenden Sie für einen separaten Hostnamen einen Proxy. |
| `WATERLINE_LOCALE` | Entfällt | Die integrierte Oberfläche ist nur auf Englisch verfügbar. |
| `WATERLINE_SERVER_REQUEST_TIMEOUT` | Entfällt | Es gibt keinen Umweg von PHP zum Server. |
| `WATERLINE_BROWSER_REQUEST_TIMEOUT` | Entfällt | Die Oberfläche verwendet ein festes Anfragebudget. Ein Warten auf ein Update verwendet sein eigenes `wait_timeout_seconds` plus Spielraum. |
| `WATERLINE_MIGRATION_TIMEOUT_SECONDS` | Entfällt | Es gibt keine Waterline-Datenbank zu migrieren. Sitzungen verwenden die Datenbank des Servers und dessen `schema-upgrade`. |
| `WATERLINE_RUNTIME_ENVIRONMENT_OVERRIDES` | Entfällt | Verhalten des Laravel-Konfigurationscaches. |
| `WATERLINE_ENGINE_SOURCE` | Entfällt | Eingebettete Wahl zwischen Tabellen von Workflow 1 und 2. Importieren Sie die Historie von Workflow 1 mit `POST /api/workflows/import/waterline-v1` in den Server. |
| `WATERLINE_HYBRID_MIGRATION_VIEW` | Entfällt | Eingebettete zusammengeführte Liste von Workflow 1 und 2. |
| `WATERLINE_WORKFLOW_SORT_COLUMN` | Entfällt | Eingebettete Listenreihenfolge von Workflow 1. Der Server sortiert Läufe nach Startzeit, dann nach ID. |
| `WATERLINE_HEALTH_TASK_DISPATCH_MODE` | Entfällt | Eingebettete Bereitschaft der Laravel-Queue. |
| `WATERLINE_SOURCE_CONTEXT` | Entfällt | Eingebettete Quellcodeauszüge zu Ausnahmen, die weggefallen sind. |
| `WATERLINE_SAVED_VIEWS_ENABLED` | Entfällt | Gespeicherte Ansichten sind immer verfügbar und werden im Browser gespeichert. |
| `WATERLINE_SAVED_VIEW_SCOPE` | Entfällt | Gespeicherte Ansichten gelten pro Browser. |
| `WATERLINE_PREFERENCES_SCOPE` | Entfällt | Einstellungen gelten pro Browser. |
| `WATERLINE_RUN_DIAGNOSTICS_ACTIVITY_FAILURE_REPEAT_THRESHOLD` | Entfällt | In der Oberfläche fest auf 3 Wiederholungen gesetzt. |
| `WATERLINE_RUN_DIAGNOSTICS_WORKFLOW_TASK_FAILURE_ATTEMPT_THRESHOLD` | Entfällt | In der Oberfläche fest auf 3 Versuche gesetzt. |
| `WATERLINE_RUN_DIAGNOSTICS_HISTORY_BUDGET_WARNING_RATIO` | Entfällt | Der Server meldet Druck auf das Historienbudget. Seine Schwellenwerte folgen `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` und `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`. |
| `WATERLINE_RUN_DIAGNOSTICS_CONDITION_WAIT_SLA_SECONDS` | Entfällt | In der Oberfläche fest auf 300 Sekunden gesetzt. |
| `WATERLINE_CAPACITY_EVIDENCE_TENANT` | Entfällt | Der Endpunkt für Kapazitätsnachweise ist weggefallen. |
| `WATERLINE_CAPACITY_PLAN_VERSION` | Entfällt | Der Endpunkt für Kapazitätsnachweise ist weggefallen. |
| `WATERLINE_WORKFLOW_STORAGE_CONNECTION` | Entfällt | Eingebettete Verbindung zur Workflow-Datenbank. Der Server verwendet seine eigenen Datenbankeinstellungen. |
| `WATERLINE_WORKFLOW_DB_CONNECTION`, `WATERLINE_WORKFLOW_DB_DRIVER`, `WATERLINE_WORKFLOW_DB_HOST`, `WATERLINE_WORKFLOW_DB_PORT`, `WATERLINE_WORKFLOW_DB_DATABASE`, `WATERLINE_WORKFLOW_DB_USERNAME`, `WATERLINE_WORKFLOW_DB_PASSWORD`, `WATERLINE_WORKFLOW_DB_SOCKET` (8 Einstellungen) | Entfällt | Eingebettete Verbindung zur Workflow-Datenbank, wie oben. Ihre Aliasse `DW_WATERLINE_DB_*` und `DW_WV_WATERLINE_DB_*` entfallen ebenfalls; entfernen Sie sie aus der Umgebung des Servers. |
| `WATERLINE_IMAGE`, `WATERLINE_PORT`, `WATERLINE_APP_URL` | Entfällt | Eingaben der Compose-Datei für das Image. Die Oberfläche kommt mit Image und Port des Servers. |
| `WATERLINE_VERSION` | Entfällt | Build-Argument des Images. Die Version des Servers identifiziert die Oberfläche. |

Die übrigen Eingaben des Images entfallen ebenfalls:

- `APP_URL`, `APP_KEY` und die anderen Laravel-Einstellungen (`APP_*`, `CACHE_*`, `LOG_*`, `SESSION_*`).
- `DATABASE_URL`, `DB_CONNECTION` und `DB_*` für Waterlines eigene Datenbank sowie das `/data`-Volume. Verwechseln Sie sie nicht mit den eigenen `DB_*`-Einstellungen des Servers, die bestehen bleiben.
- `PORT`. Die Oberfläche lauscht auf dem Port des Servers.
- `DURABLE_WORKFLOW_SERVER_ENDPOINT`, `DURABLE_WORKFLOW_SERVER_TOKEN` und `DURABLE_WORKFLOW_NAMESPACE` aus der Compose-Datei.
- Konfigurationsschlüssel ohne Umgebungsvariable: `middleware`, `api_middleware`, `authorization.gates.*`, `observability.workflow_types`, `source_context.additional_roots` und `capacity_evidence.*`.

Neue Server-Einstellungen ohne Entsprechung im Image:

| Einstellung | Standard | Bedeutung |
| --- | --- | --- |
| `DW_WATERLINE_ENABLED` | `false` | Die Oberfläche ausliefern. |
| `DW_WATERLINE_COOKIE_SECURE` | `true` | Das Sitzungscookie als `Secure` kennzeichnen. Setzen Sie `false` nur für unverschlüsseltes HTTP auf einem Entwicklungsrechner. |
| `DW_WATERLINE_SESSION_TTL_SECONDS` | `28800` | Absolute Lebensdauer einer Sitzung, von 300 bis 86400 Sekunden. |
| `DW_WATERLINE_SESSION_IDLE_SECONDS` | `1800` | Wie lange eine Sitzung ungenutzt bleiben darf, von 60 Sekunden bis zur Lebensdauer. |
| `DW_VIEWER_TOKEN` | nicht gesetzt | Ein schreibgeschütztes Token für Personen, die nur ansehen. Es muss sich von jedem anderen Token unterscheiden. |

### Farben des Umgebungsbanners {#environment-badge-colors}

Das Image akzeptierte Hexwerte und stellte alles, was es nicht erkannte, neutral grau dar. Der Server akzeptiert nur diese Namen und verweigert den Start, wenn die Oberfläche aktiviert ist und die Farbe einen anderen Wert hat. Das gilt auch für einen Hexwert, der in `WATERLINE_ENV_COLOR` verblieben ist, das der Server weiterhin liest. Wandeln Sie ihn um:

| Wert im Image | Wert im Server |
| --- | --- |
| `#0d6efd` oder `#2563eb` | `blue` |
| `#198754` oder `#28a745` | `green` |
| `#6f42c1` oder `#7746ec` | `purple` |
| `#dc3545` | `red` |
| `#fd7e14` | `orange` |
| `#ffc107` | `yellow` |
| Jeder andere Wert | `neutral` (der Standard) |

Eine Farbe benötigt auch einen Namen: Der Server lehnt `DW_WATERLINE_ENV_COLOR` ohne `DW_WATERLINE_ENV_NAME` ab.

## Was weggefallen ist {#what-was-dropped}

Diese Fähigkeiten des Images sind in der integrierten Oberfläche nicht enthalten:

| Fähigkeit | Grund |
| --- | --- |
| Andere Oberflächensprachen als Englisch | Die integrierte Oberfläche ist nur auf Englisch verfügbar. |
| Quellcodeauszüge zu Ausnahmen | Sie lasen PHP-Quellcode vom eingebetteten Laravel-Host. Der Server hat keinen Anwendungsquellcode. |
| PHP-serialisierte Ausnahmen und Logs von Workflow 1 | Nur eingebettete Tabellen von Workflow 1. Das Image zeigte sie immer leer an. |
| Anwendungskontext und Entitätslinks pro Workflow-Typ | Nur in der PHP-Konfiguration des Hosts konfigurierbar, ohne Umgebungsvariable. Suchattribute bleiben auf der Laufseite sichtbar. |
| Benannte Klassifizierungsgruppen für Workflows | Sie stammten aus der PHP-Konfiguration des Hosts. Filtern Sie stattdessen nach dem genauen Workflow-Typ. |
| Eingebettete Filter für „labels“ und „indexed metadata“ | Nur eingebettet. Filtern Sie mit Suchattributen in der Abfragesprache des Servers. |
| Panel für Namespace-Bereichsablehnungen | Nur sinnvoll für eine eingebettete Namespace-Positivliste pro Anwendung. Der Server lehnt einen falschen Namespace bei jeder Anfrage ab. |
| Clusterweite Ansicht über Namespaces hinweg | Lesezugriffe auf den Server erfolgen pro Namespace. Wechseln Sie den Namespace in der Oberfläche. |
| Endpunkt für Namespace-Kapazitätsnachweise | Keine Seite hat ihn verwendet. Der Server veröffentlicht die Nachweise weiterhin in `GET /api/system/operator-metrics`. |
| Banner für Backend, Wartungsmodus und veraltete Assets | Es gibt ein Backend und kein Bereitstellungstoken, der Laravel-Wartungsmodus gilt nicht, und die Assets sind in das Binary eingebaut. Stattdessen wird die Rolle der Sitzung angezeigt. |
| Serverseitig gespeicherte Ansichten und Einstellungen | Es gibt keine Waterline-Datenbank. Sie werden im Browser gespeichert. |
| Waterlines eigene JSON-API (`/waterline/api/*`) | Siehe [Skripte und API-Nutzer](#scripts-and-api-consumers). |
| Schreiben verschlüsselter Signaleingaben | Das Image verschlüsselte Eingaben mit dem PHP-SDK. Der Browser zeigt geschützte Nutzdaten als geschützt an, kann aber keine verschlüsselten Eingaben schreiben. |

Bis ein späterer Server JSON-Vorschauen hinzufügt, können die Laufseite und der Dienstkatalog kein Aktivitäts- oder Dienstaufrufergebnis anzeigen, das als kodierte Nutzdaten gespeichert ist. Sie weisen darauf hin, statt den Wert anzuzeigen.

## Skripte und API-Nutzer {#scripts-and-api-consumers}

Die eigene JSON-API des Images unter `/waterline/api/*` gehört nicht zur integrierten Oberfläche. Auf dem Server ist `{path}/api/*` die eigene API des Servers, authentifiziert durch die Browsersitzung und geschützt durch das CSRF-Token. Sie antwortet mit Antwortstrukturen des Servers, nicht mit denen von Waterline. Einen `Authorization`-Header lehnt sie ab.

Richten Sie Skripte, Dashboards und Agenten stattdessen mit einem Bearer-Token auf die `/api/*` des Servers aus. [Waterline und die Server-API](./waterline-operator-api.md) nennt die Route hinter jeder Seite und Aktion. Zustandsprüfungen wechseln von `/up` des Images zu `/api/health` und `/api/ready` des Servers.

## Verwandte Leitfäden {#related-guides}

- [Überwachung](./monitoring.md) beschreibt die Waterline-Ansichten und die integrierte Oberfläche.
- [Server](./polyglot/server.md) behandelt den Betrieb des Servers.
- [Kompatibilität](./compatibility.md) listet die unterstützten Waterline-Versionen auf.
