---
sidebar_position: 3
title: Konfigurationsreferenz für Server
description: Umgebungsvariablen, Standardwerte, alte Aliasse und Infrastruktureinstellungen von Durable Workflow Server.
tags:
  - server
  - config
  - reference
  - operations
keywords:
  - Durable Workflow Server-Konfiguration
  - DW-Umgebungsvariablen
  - Server-Umgebungsprüfung
  - Workflow-Server-Umgebung
---

# Konfigurationsreferenz für Server {#server-config-reference}

Diese Seite beschreibt den Vertrag der Umgebungsvariablen `DW_*` für Betreiber des Durable Workflow Server-Images. Nutzen Sie sie für Bereitstellungsvorlagen, die Prüfung der Produktionskonfiguration und die Umstellung älterer Namen `WORKFLOW_*` / `ACTIVITY_*` auf den Server-v2-Vertrag. Der aktuelle Server ist der native 3.x-Server; [Nativer Server 3.x](#native-server-3x) führt auf, welche Einstellungen er berücksichtigt, ignoriert oder ablehnt. PHP Server 2.x ist bei 2.11.8 eingefroren.

## Nativer Server 3.x {#native-server-3x}

Der native Server liest seine Umgebung einmal beim Prozessstart und hält keinen Konfigurationscache. Um eine Einstellung zu ändern, starten oder ersetzen Sie den Server-Prozess. Wie `env:audit` unter PHP warnt die native Prüfung vor unbekannten `DW_*`-Namen und alten Namen; `DW_ENV_AUDIT_STRICT=1` macht aus diesen Warnungen eine Startverweigerung.

Native 3.68.0 und neuer liest `DW_INVOCABLE_CARRIERS_PATH`, den Pfad zu einer Datei `durable-workflow.invocable-carriers.config`. Die Datei führt die einzigen Endpunkte auf, die an einen aufrufbaren Transportadapter (`invocable_http`) gebundene Service-Aufrufe erreichen dürfen. Native liest sie einmal beim Start, und eine ungültige Datei verhindert den Start mit einer Meldung, die den Transportadapter und die Regel benennt. Sie ist keine Konfiguration des externen Executors: Native lehnt weiterhin `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` und `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` ab, die unter PHP 2.x Aktivitäts-Tasks Transportadaptern zuordneten. Siehe [aufrufbare Transportadapter für Service-Aufrufe](./invocable-carrier.md#service-call-invocable-carriers) und [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers) in der Server-Referenz.

Native 3.9.1 unterstützt optionale Storage-Admission anhand einer vom Betreiber veröffentlichten lokalen Beobachtung. Setzen Sie `DW_STORAGE_ADMISSION_FILE` auf den absoluten Pfad und `DW_STORAGE_ADMISSION_SOURCE` auf die erwartete Quellidentität. `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` ist standardmäßig 15 (Bereich 1–300). Sind Pfad und Quelle beide nicht gesetzt, ist die Funktion deaktiviert. Fehlende, ungültige oder veraltete Beobachtungen verweigern neue Arbeit mit `503 storage_admission_unavailable`; `draining` oder `fenced` verweigern sie mit `503 storage_pressure`. Readiness liefert ebenfalls 503, während der Datenbankzustand 200 bleiben kann. Die [veröffentlichten Dateiverbraucher-Kontrollen für 3.9.1](https://github.com/durable-workflow/server/issues/951#issuecomment-6853859351) prüfen diese Fälle und die Erholung nach atomarem Dateiaustausch. Sie qualifizieren keine physische Kontingentmessung. Dies ist Admission-Control, keine Schreibsperre oder Byte-Reservierung.

Native 3.9.2 verlangt zusätzlich, dass der bereits geöffnete Beobachtungsdeskriptor root oder der effektiven Server-UID gehört. Ein fremder Eigentümer wird mit `storage_admission_unavailable` abgewiesen; Eigentümer-, Typ-, Modus- und Inhaltsprüfungen verwenden denselben Deskriptor. Betreiber müssen weiterhin vertrauenswürdige Vorfahren und die vorgesehene schreibgeschützte Container-Zuordnung bereitstellen: Die Laufzeit erzwingt keine Eigentümerschaft der Vorfahren. Die [veröffentlichte Korrektur in 3.9.2](https://github.com/durable-workflow/server/releases/tag/3.9.2#storage-admission-observation-ownership) belegt keine Abnahme eines physischen Collectors und fügt keine Ausnahme für Abschluss-Uploads während `draining` hinzu.

Der native Server hat keine serverseitigen Lease- oder Zustellungsgrenzen für Task-Warteschlangen, keine Budgetgruppen, keine Anfragezulassung pro Namespace, keine Kontingente für dauerhaften Namespace-Zustand und keine Grenzen für gehaltene Polls pro Namespace; ein natives Gegenstück gibt es dafür noch nicht. Seine Grenzen für gehaltene Polls sind die knotenweiten oben. Jeder native Server-Prozess öffnet höchstens vier Datenbankverbindungen. Abfrageaufgaben haben eine feste Grenze von 16 ausstehenden oder geleasten Aufgaben pro Namespace; darüber hinaus werden neue Abfragen wie bei PHP mit HTTP `429` und `query_task_queue_full` abgelehnt. Diese Grenze ist nicht konfigurierbar. Um die Task-Nebenläufigkeit auf dem nativen Server zu begrenzen, dimensionieren Sie die Slots jedes SDK-Workers und die Anzahl der Worker. [Task-Warteschlangenzulassung](/docs/polyglot/task-queue-admission) beschreibt die Steuerungen von PHP 2.x.

Der native Server liest außerdem Einstellungen außerhalb des PHP-Vertrags:

- `DW_BIND_ADDRESS`: die Lauschadresse. Das Binary verwendet standardmäßig `127.0.0.1:8080`; das veröffentlichte Image setzt `0.0.0.0:8080`.
- `DW_RUST_MAINTENANCE_LOOP`: `1` oder `true` ergänzt die prozessinterne Timer- und Schedule-Schleife um den Reparaturdurchlauf (Aufgabenreparatur und Aktivitäts-Timeouts). Das veröffentlichte Image setzt `1`, weil es keinen separaten Scheduler hat.
- `DW_RUST_EXPERIMENTAL`: nur von Entwicklungs-Builds ohne Release-Version als `1` verlangt. Release-Images benötigen die Einstellung nicht.
- `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` (alter Name `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`): wird berücksichtigt, bevor die Einstellung in den PHP-Vertrag aufgenommen ist.
- Nur native Einstellungen wie `DW_WORKER_LEASE_CREDENTIAL`, `DW_WORKER_REGISTRATION_RETENTION_SECONDS`, `DW_HTTP_ACCESS_LOG`, `DW_HTTP_BODY_READ_TIMEOUT_SECONDS`, `DW_TRANSITION_RUN_SNAPSHOT` sowie die Warn- und Fan-out-Schwellen für den Verlauf. Die [Umgebungsvariablen-Referenz des Servers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#environment-variable-reference) nennt jede Einstellung, die der native Server liest, ablehnt oder ignoriert.
- `DW_VIEWER_TOKEN`: ein schreibgeschütztes `viewer`-Token. Es muss sich von jedem anderen Token unterscheiden.
- `DW_WATERLINE_ENABLED` (Standard `false`), `DW_WATERLINE_PATH` (Standard `/waterline`), `DW_WATERLINE_COOKIE_SECURE` (Standard `true`), `DW_WATERLINE_SESSION_TTL_SECONDS` (Standard `28800`), `DW_WATERLINE_SESSION_IDLE_SECONDS` (Standard `1800`), `DW_WATERLINE_ENV_NAME` und `DW_WATERLINE_ENV_COLOR` (alte Namen `WATERLINE_ENV_NAME` und `WATERLINE_ENV_COLOR`): die [integrierte Waterline-Oberfläche](/docs/monitoring#built-in-waterline), ab 3.52.1.
- `DW_ACTIVITY_FAILURE_CAUSES_ENABLED` (Standard `false`, ab 3.54.0): `true` oder `1` lässt eine Ursachenkette in Berichten über entfernte Aktivitätsfehler zu und kündigt die Fähigkeit `activity_failure_cause_chain` an. Jeder andere Wert als `true`, `false`, `1` oder `0` verhindert den Start. Beim Ausschalten bleiben gespeicherte Ketten und ihre Leserbeschränkung erhalten. Die Einführungsreihenfolge beschreibt [Ursachenketten von Aktivitätsfehlern](/docs/failures-and-recovery#activity-failure-cause-chains).
- Die Avro-JSON-Schalter, jeweils mit Standard `false`: `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` (ab 3.43.0), `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` (ab 3.53.0), `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` und `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` (ab 3.54.0) sowie ab 3.55.0 `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` und `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`, und ab 3.56.0 `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` und `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED`. Jeder akzeptiert `true`, `false`, `1` oder `0`. Jeder andere Wert und jeder eingeschaltete Schalter, dessen benötigte Schalter aus sind, verhindert den Start. Was jeder Schalter bewirkt und in welcher Reihenfolge sie eingeführt werden, beschreibt [Avro-JSON- und strikte reine JSON-Worker](/docs/polyglot/avro-json-workers/).

## Wann Änderungen wirksam werden {#how-changes-take-effect}

Bei einer schrittweisen Änderung setzt jeder Knoten seine eigenen geladenen Grenzen durch. Gemeinsame Zulassungszähler gleichen unterschiedlich konfigurierte Grenzen nicht an. Daher kann ein API-Replikat eine Anfrage annehmen, die ein anderes ablehnt. Wenn eine neue Grenze einheitlich gelten muss:

1. Pausieren Sie neue Anfragen der Aufrufer und nehmen Sie betroffene API-Replikate aus dem Ingress. Lassen Sie laufende Anfragen abschließen. Beenden Sie betroffene Queue- und Scheduler-Rollen innerhalb ihrer Abschaltbudgets geordnet.
2. Wenden Sie dieselbe Konfiguration auf alle betroffenen Rollen an und starten oder ersetzen Sie sie. Das Einstiegsskript jedes Containers baut dessen Konfigurationscache neu auf.
3. Prüfen Sie Startprotokolle auf Konfigurationsfehler, prüfen Sie die Bereitschaft und testen Sie die geänderte Grenze, bevor Sie Ingress und neue Aufruferanfragen wieder freigeben. Siehe den [Leitfaden zu Bereitstellung und Bereitschaft](/docs/deployment#readiness-contract).

In der Datenbank gespeicherte Betriebseinstellungen haben einen anderen Lebenszyklus. Erfolgreiche Änderungen in der folgenden Tabelle stehen nachfolgenden Vorgängen ohne Server-Neustart zur Verfügung:

| Einstellung | Änderung ohne Neustart | Geltung und Grenzen |
| --- | --- | --- |
| Namespace-Beschreibung und Aufbewahrung | [`PUT /api/namespaces/{namespace}`](/docs/polyglot/server-api-reference#namespace-and-storage) oder [`dw namespace:update`](/docs/polyglot/cli-reference#namespace-and-search-attribute-commands) | Die Regel steuert spätere Aufbewahrungsdurchläufe. Ihre Änderung stellt bereits entfernte Daten nicht wieder her. Siehe [Server-Aufbewahrung](/docs/polyglot/server#retention). |
| Externe Payload-Speicherregel des Namespace | [`PUT /api/namespaces/{namespace}/external-storage`](/docs/features/external-payload-storage#configuring-a-namespace) | Ändert die gespeicherte Namespace-Regel. Anbieterzugangsdaten, konfigurierte Dateisystemlaufwerke und andere Prozesseinstellungen erfordern weiterhin den oben beschriebenen Neustart. Erhalten Sie den Zugriff auf Objekte, auf die bestehende Läufe verweisen. |
| Suchattributdefinitionen des Namespace | [`POST` / `DELETE /api/search-attributes`](/docs/polyglot/server-api-reference#schedules-and-search-attributes) | Aktualisiert die Registrierung für nachfolgende Anfragen. Ändert weder die Workflow-Historie noch umgebungsbasierte Größen- und Anzahlgrenzen. |

Die `DW_*`-Standardwerte und Obergrenzen dieser Referenz bleiben Prozesskonfiguration, sofern ein dokumentierter Steuerungsvorgang nicht ausdrücklich gespeicherten Zustand ändert. Server fragt Konfigurationsdateien nicht regelmäßig auf Änderungen ab.

## Prüfung des Vertrags {#how-the-contract-is-enforced}

Im Server-Repository liegt der maßgebliche Vertrag in `config/dw-contract.php`. Der native 3.x-Server führt die entsprechende Prüfung beim Start aus, wie unter [Nativer Server 3.x](#native-server-3x) beschrieben. Unter PHP 2.x warnt beim Containerstart `php artisan env:audit` vor unbekannten `DW_*`-Variablen und alten Namen. Mit `DW_ENV_AUDIT_STRICT=1` schlägt das Einstiegsskript fehl, anstatt mit Warnungen zu starten.

```bash
DW_ENV_AUDIT_STRICT=1
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN="${DW_AUTH_TOKEN}"
DW_ADMIN_TOKEN="${DW_ADMIN_TOKEN}"
DW_OPERATOR_TOKEN="${DW_OPERATOR_TOKEN}"
DW_WORKER_TOKEN="${DW_WORKER_TOKEN}"
```

Alte Namen dienen nur als Rückfalloption. Verwenden Sie bei neuen Bereitstellungen den Namen `DW_*`. Eine Warnung über einen alten Namen bedeutet eine noch nicht abgeschlossene Migration, auch wenn Server den Wert weiterhin berücksichtigt.

## Server-Identität und Betriebsmodus {#server-identity-and-mode}

| Variable | Standardwert | Zweck | Alter Alias |
| --- | --- | --- | --- |
| `DW_SERVER_ID` | `gethostname()` | Eindeutige Server-Instanzkennung für Lease-Inhaberschaft und Worker-Registrierung. | `WORKFLOW_SERVER_ID` |
| `DW_SERVER_KEY` | beim Containerstart erzeugt | Optionaler interner Laufzeitschlüssel von Server. Docker-Images erzeugen bei fehlendem Wert automatisch einen Schlüssel. | - |

## Authentifizierung {#authentication}

| Variable | Standardwert | Zweck | Alter Alias |
| --- | --- | --- | --- |
| `DW_AUTH_DRIVER` | `token` | Authentifizierungstreiber unter PHP 2.x: `none`, `token` oder `signature`. Native 3.x akzeptiert nur `token`. | `WORKFLOW_SERVER_AUTH_DRIVER` |
| `DW_AUTH_TOKEN` | nicht gesetzt | PHP 2.x: gemeinsames Bearer-Token, wenn kein rollenbezogenes Token konfiguriert ist. Native 3.x: erforderlich und für jede Rolle akzeptiert. | `WORKFLOW_SERVER_AUTH_TOKEN` |
| `DW_WORKER_TOKEN` | nicht gesetzt | Bearer-Token für Worker-Registrierung, Polling, Heartbeats und Abschlüsse. | `WORKFLOW_SERVER_WORKER_TOKEN` |
| `DW_OPERATOR_TOKEN` | nicht gesetzt | Bearer-Token für Lesezugriffe und Betriebsaktionen der Steuerungsebene. | `WORKFLOW_SERVER_OPERATOR_TOKEN` |
| `DW_ADMIN_TOKEN` | nicht gesetzt | Bearer-Token für Namespace-, Aufbewahrungs- und andere administrative Änderungen. | `WORKFLOW_SERVER_ADMIN_TOKEN` |

Verwenden Sie in Produktion rollenbezogene Zugangsdaten. Unter PHP 2.x ist `DW_AUTH_DRIVER=none` nur für lokale Funktionstests vorgesehen, weil dann alle Endpunkte ohne Bearer-Token oder Signatur erreichbar sind; native Release-Images lehnen diesen Wert ab.

## Worker-Polling und Zulassung {#worker-polling-and-admission}

Diese Werte steuern Long-Poll-Zeitbudgets, die Koordination von Wecksignalen, serverseitige Zulassungsgrenzen und begrenzte Budgets für die Aufgabenzustellung.

| Variable | Standardwert | Zweck | Alter Alias |
| --- | --- | --- | --- |
| `DW_WORKER_POLL_TIMEOUT` | `30` | Standardwartezeit ohne `timeout_seconds` in der Poll-Anfrage. SDK-Werte überschreiben sie; sie ist nicht deren Maximum. Siehe [Timeout-Budgets des gesamten Wegs](../deployment.md#worker-long-poll-timeout-budgets). | `WORKFLOW_SERVER_WORKER_POLL_TIMEOUT` |
| `DW_WORKER_LONG_POLL_MAX_CONCURRENT` | nicht gesetzt; für `PHP_CLI_SERVER_WORKERS` abgeleitet | Optionale Grenze gleichzeitig wartender Workflow-/Aktivitäts-Long-Polls auf diesem Server-Knoten. Abfrage-Polls haben ein eigenes Wartebudget. Der native 3.x-Server wendet sie als knotenweite Grenze ohne abgeleiteten Standardwert an; siehe [Nativer Server 3.x](#native-server-3x). | `WORKFLOW_SERVER_WORKER_LONG_POLL_MAX_CONCURRENT` |
| `DW_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` | `2` | Für Gesundheit und Steuerung reservierte PHP-CLI-Server-Worker bei der Ableitung der Workflow-/Aktivitäts-Long-Poll-Grenze. Der native 3.x-Server reserviert stattdessen Datenbankverbindungen im Anfrage-Pool, standardmäßig keine; siehe [Nativer Server 3.x](#native-server-3x). | `WORKFLOW_SERVER_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` |
| `DW_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` | `5` | Höchstzahl abgelaufener Workflow-Aufgaben, die je Durchlauf wieder aufgenommen werden. | `WORKFLOW_SERVER_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` |

Sticky Execution hat keine eigenen Umgebungsvariablen im Server-Image. Zur Sticky Execution in den einzelnen SDKs siehe die [Unterstützungsmatrix für den Dienstmodus](/docs/polyglot/portable-worker-affinity/).

## Worker-Protokoll und Abfragetransport {#worker-protocol-and-query-transport}

| Variable | Standardwert | Zweck | Alter Alias |
| --- | --- | --- | --- |
| `DW_HISTORY_PAGE_SIZE_DEFAULT` | `WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` | Standardseitengröße für Historienlesezugriffe der Worker. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_DEFAULT` |
| `DW_HISTORY_PAGE_SIZE_MAX` | `WorkerProtocolVersion::MAX_HISTORY_PAGE_SIZE` | Maximal berücksichtigte Seitengröße für Historienlesezugriffe der Worker. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_MAX` |
| `DW_UPDATE_VALIDATION_TIMEOUT` | `10` | Sekunden, die die Steuerung auf das Ergebnis einer synchronen Update-Validierung vor der Annahme wartet. | `WORKFLOW_SERVER_UPDATE_VALIDATION_TIMEOUT` |
| `DW_UPDATE_VALIDATION_LEASE_TIMEOUT` | `5` | Sekunden, die eine Update-Validierungsaufgabe geleast bleibt, bevor ein anderer validierungsfähiger Worker sie erneut versuchen darf. | `WORKFLOW_SERVER_UPDATE_VALIDATION_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TIMEOUT` | `DW_WORKER_POLL_TIMEOUT` | Sekunden, die die Steuerung auf die Antwort des Workers auf eine Abfrage wartet. | `WORKFLOW_SERVER_QUERY_TASK_TIMEOUT` |
| `DW_QUERY_TASK_LEASE_TIMEOUT` | `DW_WORKFLOW_TASK_TIMEOUT` | Lease-Zeitlimit für kurzlebige Abfrageaufgaben an Worker. | `WORKFLOW_SERVER_QUERY_TASK_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TTL_SECONDS` | `180` | Aufbewahrungsdauer der Ergebniszeilen von Abfrageaufgaben vor der Bereinigung. | `WORKFLOW_SERVER_QUERY_TASK_TTL_SECONDS` |
| `DW_QUERY_TASK_POLL_TIMEOUT` | `5` | Maximale Wartezeit eines untätigen Abfrage-Worker-Polls in Sekunden, bevor Workflow-Aufgabendruck und Verfügbarkeit der Steuerung erneut geprüft werden. | `WORKFLOW_SERVER_QUERY_TASK_POLL_TIMEOUT` |
| `DW_QUERY_TASK_POLL_MAX_CONCURRENT` | nicht gesetzt; für `PHP_CLI_SERVER_WORKERS` abgeleitet | Optionale Grenze gleichzeitig wartender untätiger Abfrage-Long-Polls auf diesem Knoten. Wartende Aufgaben können vor Beginn der Leerlaufwartezeit weiterhin sofort beansprucht werden. Der native 3.x-Server wendet sie als knotenweite Grenze ohne abgeleiteten Standardwert an; siehe [Nativer Server 3.x](#native-server-3x). | `WORKFLOW_SERVER_QUERY_TASK_POLL_MAX_CONCURRENT` |
| `DW_WORKFLOW_TASK_TIMEOUT` | `60` | Standard-Lease-Zeitlimit einer Workflow-Aufgabe in Sekunden. | `WORKFLOW_TASK_TIMEOUT` |
| `DW_ACTIVITY_TASK_TIMEOUT` | `300` | Standard-Lease-Zeitlimit einer Aktivitätsaufgabe in Sekunden. | `ACTIVITY_TASK_TIMEOUT` |
| `DW_WORKER_STALE_AFTER_SECONDS` | `max(DW_WORKER_HEARTBEAT_INTERVAL_SECONDS * 3, 30)` | Sekunden nach einem Worker-Heartbeat, nach denen die Registrierung als veraltet gilt. | `WORKFLOW_SERVER_WORKER_STALE_AFTER_SECONDS` |
| `DW_WORKER_HEARTBEAT_INTERVAL_SECONDS` | `10` | Den SDKs bei Registrierung und Heartbeat bestätigtes Intervall in Sekunden. | `WORKFLOW_SERVER_WORKER_HEARTBEAT_INTERVAL_SECONDS` |

## Grenzen, Aufbewahrung und Metriken {#limits-retention-and-metrics}

Diese Einstellungen begrenzen Anfragen und Zustandswachstum. Wenn eine Anwendung die Werte regelmäßig erreicht, bevorzugen Sie kleinere Payloads, externen Payload-Speicher oder Continue-as-new, anstatt standardmäßig Grenzen anzuheben.

| Variable | Standardwert | Zweck | Alter Alias |
| --- | --- | --- | --- |
| `DW_HISTORY_RETENTION_DAYS` | `30` | Standard-Aufbewahrungsdauer der Historie abgeschlossener Läufe in Tagen, sofern der Namespace nichts anderes vorgibt. | `WORKFLOW_HISTORY_RETENTION_DAYS` |
| `DW_MAX_PAYLOAD_BYTES` | `2097152` | Höchstzahl serialisierter Bytes eines Payloads. | `WORKFLOW_MAX_PAYLOAD_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES` | `67108864` | Maximale kodierte Größe in Bytes (64 MiB) für authentifiziertes Hochladen und Abrufen externer Payloads. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` | `30` | Von Server gemeldetes Zeitbudget für clientseitiges Hochladen und Abrufen in Sekunden. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` |
| `DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` | `3600` | Sekunden, die ein hochgeladener externer Payload unbeansprucht bleiben darf, bevor seine undurchsichtige Referenz abläuft. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` |
| `DW_MAX_MEMO_BYTES` | `262144` | Höchstzahl serialisierter Bytes eines Workflow-Memos. | `WORKFLOW_MAX_MEMO_BYTES` |
| `DW_MAX_SEARCH_ATTRIBUTES` | `100` | Höchstzahl von Suchattributen eines Workflows. | `WORKFLOW_MAX_SEARCH_ATTRIBUTES` |
| `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | `128` | Maximale Bytelänge eines Suchattributschlüssels. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` |
| `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | `2048` | Maximale Bytegröße eines Suchattributwertes vom Typ Zeichenfolge. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` |
| `DW_MAX_PENDING_ACTIVITIES` | `2000` | Höchstzahl wartender Aktivitäten je Workflow-Lauf vor Ablehnung eines Befehlsstapels. | `WORKFLOW_MAX_PENDING_ACTIVITIES` |
| `DW_MAX_PENDING_CHILDREN` | `2000` | Höchstzahl wartender Kind-Workflows je Lauf vor Ablehnung eines Befehlsstapels. | `WORKFLOW_MAX_PENDING_CHILDREN` |
| `DW_COMPRESSION_ENABLED` | `true` | Aktiviert die Komprimierung von JSON-Antworten oberhalb der Mindestgröße. | `WORKFLOW_SERVER_COMPRESSION_ENABLED` |

## Grenzen an der Server-Anfragegrenze {#server-request-boundary-limits}

Beim eigenständigen Server werden separate Grenzen an der
HTTP-Anfragegrenze durchgesetzt, bevor Workflow-Aufgabe, Signal, Update oder
Abfrage die Steuerungsebene erreichen. Diese Grenzen liefern sofort
`422 validation_failed` (oder `413 payload_too_large` bei Prüfung des gesamten
Anfragetexts). Clients erfahren so den Ablehnungsgrund, ohne dass der Server
eine Datenbankzeile schreibt.

| Grenze | Standard | Konfigurationsschlüssel | Was sie begrenzt |
|---|---|---|---|
| Anfragetextgröße | 2 MiB | `server.limits.max_payload_bytes` | Gesamtzahl der Bytes im HTTP-Anfragetext, außer bei einem Workflow-Task-Abschluss auf nativem Server 3.6.0 oder neuer (nächste Zeile) |
| Größe eines Workflow-Task-Abschlusses | 32 MiB (16 × Anfragetextgröße) | abgeleitet von `server.limits.max_payload_bytes` | Nativer Server 3.6.0 oder neuer: eine Anfrage, die einen Workflow-Task mit Befehlen abschließt. Die Argumente jedes Befehls müssen weiterhin die Grenze pro Payload einhalten |
| Memo-Größe | 256 KiB | `server.limits.max_memo_bytes` | Serialisiertes Memo auf `POST /workflows` und `POST /schedules` |
| Anzahl der Suchattribute | 100 | `server.limits.max_search_attributes` | Registrierte eigene Suchattribute pro Namespace |
| Suchattribut-Schlüssellänge | 128 Bytes | `server.limits.max_search_attribute_key_length` | Länge eines einzelnen SA-Schlüssels beim Start |
| Suchattribut-Wertgröße | 2 KiB | `server.limits.max_search_attribute_value_bytes` | Jeder Zeichenfolgenwert und jedes Element eines Array-Werts beim Start |
| Signal-/Update-/Abfragename | 256 Bytes | `server.limits.max_operation_name_length` | URL-Pfadsegment für Signal-/Update-/Abfragenamen |
| Länge von `workflow_id` | 128 Zeichen | Controller-Validator | Workflow-ID auf `POST /workflows` |
| `workflow_type` / `task_queue` / `business_key` | 255 Zeichen | Controller-Validator | Zeichenfolgenfelder auf `POST /workflows` |
| `request_id` | 255 Zeichen | Controller-Validator | Deduplizierungstoken für Signale/Updates/Abbrechen/Beenden |
| `reason` | 1.000 Zeichen | Controller-Validator | Begründungstext für Abbrechen/Beenden/Archivieren |

Verwenden Sie die dokumentierten `DW_*`-Einstellungen für konfigurierbare
Grenzen von PHP Server 2.x. Grenzen der Controller-Validierung sind fest.
Native Server 3.x unterstützt die in seinen [Implementierungshinweisen](#native-server-3x)
genannten Einstellungen. Bei native 3.8.0 setzt `DW_MAX_PAYLOAD_BYTES=0` die
Grenze für gewöhnliche Anfragen und Workflow-Task-Completions auf null Bytes,
sodass nichtleere Bodys abgelehnt werden. Die Grenze für Operationsnamen ist
fest auf 256 Bytes gesetzt.

Native 3.9.2 wendet die bestehende Grenze von 255 Unicode-Codepunkten auf Signal- und Update-Command-Keys durchgehend bei der Annahme an. Ein mehrbyteiges `request_id` mit 255 Zeichen wird akzeptiert, 256 Zeichen werden ohne Annahme abgewiesen. Das korrigiert die [UTF-8-Byte-Ablehnung aus 3.9.1](https://github.com/durable-workflow/server/issues/934#issuecomment-6853943056). Verwenden Sie das `request_id` im Body als Retry-Key; der HTTP-Header `X-Request-Id` ist kein Command-Key.

Neue Signal-Belege mit Schlüssel und Belege akzeptierter Updates in 3.9.2 geben das literale `request_id` mit `retained:false` und `intent_verified:true` zurück. Aufbewahrte Belege geben den Schlüssel mit `retained:true` zurück und behalten ursprüngliche Command-, Run- und Update-Identitäten. Moderner Intent-Nachweis meldet `intent_verified:true`, kompatibles Legacy-Readback ohne Intent meldet `intent_verified:false`. Belege ohne Schlüssel und Bridge-Belege bleiben unverändert. Konflikt- und Mehrdeutigkeitsablehnungen sowie die Client-Releases, die sie unterstützen, beschreiben die [veröffentlichte Korrektur](https://github.com/durable-workflow/server/releases/tag/3.9.2#command-keys-and-receipts) und [Befehlsschlüssel für Signale und Updates](./server-api-reference.md#command-keys).

Die aktuell konfigurierten Werte werden unter `limits` in der Antwort von
`GET /api/cluster/info` veröffentlicht. Clients können sie dadurch zur Laufzeit
ermitteln:

```json
{
  "limits": {
    "max_payload_bytes": 2097152,
    "max_memo_bytes": 262144,
    "max_search_attributes": 100,
    "max_search_attribute_key_length": 128,
    "max_search_attribute_value_bytes": 2048,
    "max_operation_name_length": 256,
    "max_pending_activities": 2000,
    "max_pending_children": 2000
  }
}
```

Validierungsfehler werden im Standard-Fehlerumschlag der Steuerungsebene mit
`reason: "validation_failed"` und einer Zuordnung `validation_errors`
zurückgegeben. Deren Schlüssel sind die betroffenen Felder (`signal_name`,
`update_name`, `query_name`, `search_attributes`, `memo` usw.). Ablehnungen wegen
der Payload-Größe verwenden `reason: "payload_too_large"` und Statuscode `413`.

### Namen und IDs nativer Worker-Befehle {#native-worker-command-name-limits}

Die Tabelle zeigt Speichergrenzen in Zeichen. Zusätzlich gelten die unten
beschriebenen Byte-Prüfungen der Laufzeit. Die Workflow-ID-Zeile betrifft die
separate Start-API; Felder von Child-Aufrufen haben engere Grenzen als andere Befehle.

| Feld | Maximale Zeichenanzahl | Geltungsbereich |
|---|---|---|
| `workflow_id` | 128 | `POST /api/workflows` |
| `activity_type` | 191 | Activity-Befehle |
| `signal_name` | 191 | `open_signal_wait` |
| `condition_key` / `condition_definition_fingerprint` | 191 | `open_condition_wait` |
| `connection` | 255 | Worker-Befehle |
| `queue` | 255 | Worker-Befehle außer `start_child_workflow` |
| `workflow_type` | 255 | `continue_as_new` |
| `workflow_type` / `queue` | 191 | `start_child_workflow` |

Native 3.8.0 und 3.9.1 behalten außerdem UTF-8-Byte-Prüfungen bei. Für `activity_type`, `open_signal_wait.signal_name`, eine explizite
`schedule_activity.queue` und `continue_as_new.workflow_type` / `queue`
gilt eine Parsergrenze von 255 Bytes (`422 invalid_request`). Für Child-
`workflow_type` und `queue` gilt zusätzlich eine 191-Byte-Prüfung, die
`422 unsupported_child_options` zurückgeben kann. Ein Activity-Typ aus
128 Wiederholungen von `é` hat beispielsweise 256 Bytes und wird trotz nur
128 Zeichen abgelehnt. Die neuen Zeichenprüfungen heben diese Byte-Prüfungen nicht auf.

Native Server 3.9.1 enthält die [veröffentlichte Korrektur](https://github.com/durable-workflow/server/releases/tag/3.9.1#other-changes): feldspezifische `422 validation_failed`-Ablehnungen, etwa für `commands.0.activity_type`, vor Schreibvorgängen. Native 3.8.0 prüfte diese Zeichengrenzen nicht konsistent; SQLite konnte überlange Namen stillschweigend speichern, während andere Backends Datenbankfehler zurückgaben. Prüfen Sie vor dem Upgrade vorhandene Activity-Typen und Signal-Waits mit Namen über 191 Zeichen: Neue Befehle mit diesen Namen werden nun abgelehnt. Die übrige Kennungsprüfung wird in [Server #607](https://github.com/durable-workflow/server/issues/607) verfolgt. Die obige HTTP-Grenze von 256 Bytes für Operationsnamen ist separat.

### Größe eines Workflow-Task-Abschlusses {#workflow-task-completion-size}

Auf nativem Server 3.6.0 und neuer darf eine Anfrage, die einen Workflow-Task mit Befehlen abschließt (`POST /api/worker/workflow-tasks/{id}/complete` und `POST /api/worker/activity-tasks/{id}/continuation/complete`), bis zum 16-Fachen von `max_payload_bytes` groß sein: 32 MiB beim Standardwert von 2 MiB. Sie folgt `DW_MAX_PAYLOAD_BYTES` und hat keine eigene Einstellung. Die Argumente jedes Befehls müssen innerhalb des Abschlusses weiterhin die Grenze pro Payload einhalten. PHP-Server 2.x und frühere native Versionen begrenzen einen Abschluss wie jede andere Anfrage auf eine Payload-Grenze.

Native 3.9.1 veröffentlicht das tatsächliche Budget als `limits.max_workflow_task_completion_bytes` in Cluster-Info. Es misst für beide Completion-Routen den vollständig kodierten JSON-Anfragekörper einschließlich Envelopes, Metadaten und Befehlen. Verwenden Sie diesen Wert, statt einen Multiplikator aus der Server-Version abzuleiten oder dekodierte Argumentgrößen zu addieren. Die Grenzen pro Wert und für gewöhnliche Routen bleiben unverändert. Das Feld erteilt keine zusätzliche Berechtigung zum Hochladen externer Payloads oder Platzieren von Referenzen.

Der Completion-Planer von Rust SDK 4.16 beachtet eine positive veröffentlichte Grenze auch unterhalb der gewöhnlichen Grenze. Fehlt das Feld, bleibt der konservative Fallback erhalten. Ein explizit fehlerhafter Wert, ein Nullwert (null), die Zahl Null, ein negativer oder nicht ganzzahliger Wert verweigert die Completion-Planung vor dem Upload. Gewöhnliche Routen ignorieren dieses ungenutzte Completion-Feld.

Ein größerer Abschluss wird mit `413 payload_too_large` und `limit_kind: workflow_task_completion_bytes` abgelehnt, bevor etwas aufgezeichnet wird. Eine erneute Ausführung des Tasks erzeugt dieselben Befehle, daher führt erneutes Senden zur selben Ablehnung. Erhält PHP SDK 3.17.0 oder neuer diese typisierte Ablehnung, sendet es die Completion nicht erneut: Der Worker lässt den Lauf einmal mit einem `fail_workflow`-Befehl fehlschlagen, dessen Nachricht mit `Structural limit exceeded: workflow_task_completion_bytes:` beginnt und beide Größen nennt, und der Server zeichnet den Fehler mit `failure_category = structural_limit` auf.

Python SDK 2.17 und Rust SDK 4.15 behandeln die typisierte Ablehnung. Auf Server 3.8.0 traf ein veröffentlichter Python-Kontrolllauf vor HTTP 413 auf `httpx.ReadError` und ließ den Workflow offen. Native 3.9.1 korrigiert diesen Antwortpfad durch begrenztes Verwerfen der Anfrage: höchstens 64 MiB verbleibende Upload-Daten und höchstens zwei Sekunden, bevor die ursprüngliche Ablehnung zurückgegeben und die Verbindung geschlossen wird. Außerhalb dieser Grenzen können weiterhin Transportfehler auftreten.

Das veröffentlichte Python SDK 2.17.1 mit qualifiziertem nativem Server 3.9.1 (linux/amd64, SQLite) besteht nun die [Kontrollen mit tatsächlich installiertem Worker](https://github.com/durable-workflow/.github/issues/228#issuecomment-6853834512): Fan-out von 300 × 10 KB innerhalb der Grenze, genau ein typisiertes 413 und ein struktureller Fehler ohne teilweise gestartete Aktivitäten bei übergroßer Completion, danach eine erfolgreiche Aufgabe auf demselben Worker. Dies qualifiziert genau dieses Python/Server-Paar.

[Kontrollen für veröffentlichtes PHP SDK 3.18.1 / nativen Server 3.9.1](https://github.com/durable-workflow/.github/issues/228#issuecomment-6855610551) (PHP 8.3.36, linux/amd64, SQLite) bestehen ebenfalls 300 × 10 KB ohne externen Speicher, genau ein typisiertes 413 und einen strukturellen Fehler ohne teilweise gestartete Aktivitäten für eine Completion von 60 × 450 KB, danach neue Arbeit auf demselben Worker. Dies qualifiziert genau dieses PHP/Server-Paar; Rust 4.16 ist unten qualifiziert. Der produktübergreifende Abschluss unter dem gemeinsamen #228 und die Request-Key-Akzeptanz unter dem gemeinsamen #216 bleiben separat.

So bleibt ein Abschluss innerhalb der Grenze:

- Teilen Sie ein großes Fan-out in kleinere Stapel über mehrere Workflow-Tasks auf.
- Verlagern Sie Arbeit in Child-Workflows, oder verwenden Sie Continue-as-New.
- Verwenden Sie externen Payload-Speicher nur für unterstützte Payload-Positionen. Befehlsargumente einer Activity-Continuation bleiben inline; eine Upload-Berechtigung für Activity oder Ergebnis erlaubt dort keine Referenzen.

#### Rust-Befehlsplanung {#rust-completion-planning}

Rust SDK 4.16 verwendet das positive explizite Completion-Budget des Producers. Die [Kontrollen mit veröffentlichtem 4.16/native 3.9.1](https://github.com/durable-workflow/sdk-rust/pull/258#issuecomment-6854288671) (linux/amd64, SQLite) bestehen einen Inline-Fan-out von 300 × 10 KB ohne externen Speicher, einen strukturell fehlschlagenden übergroßen Batch von 60 × 450 KB ohne teilweise gestartete Aktivitäten und eine erfolgreiche Folgeaufgabe auf demselben Worker. Fehlt das explizite Feld, behalten ältere Producer die konservative gewöhnliche Grenze. Das größere Budget gewährt keine neue Upload- oder Referenzplatzierungsberechtigung; Argumente von Activity-Continuation-Befehlen bleiben inline. Diese Kontrollen qualifizieren weder Request-Key-Retries unter dem gemeinsamen #216 noch natives Timeout-Cleanup.

## Docker-Initialisierung {#startup-audit}

| Variable | Standardwert | Zweck | Alter Alias |
| --- | --- | --- | --- |
| `DW_ENV_AUDIT_STRICT` | `0` | Lässt den Containerstart fehlschlagen, wenn `env:audit` unbekannte oder alte `DW_*`-Variablen findet. | - |

## Einstellungen des Workflow-Pakets {#workflow-engine-settings}

| Variable | Standardwert | Zweck | Alter Alias |
| --- | --- | --- | --- |
| `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` | `10000` | Historienereigniszahl, bei der das Paket dem Workflow-Autor Continue-as-new empfiehlt. | `WORKFLOW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` |
| `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` | `5242880` | Bytegröße der serialisierten Historie, bei der das Paket Continue-as-new empfiehlt. | `WORKFLOW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY` | nicht gesetzt | Optionaler HMAC-Schlüssel zur Authentifizierung exportierter Historienarchive. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` | nicht gesetzt | Zusammen mit signierten Historienexporten gespeicherte Schlüsselkennung. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` |
| `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` | `10` | Sekunden Wartezeit auf einen terminalen Update-Zustand. | `WORKFLOW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` |
| `DW_V2_LIMIT_PENDING_ACTIVITIES` | `2000` | Paketgrenze wartender Aktivitäten. | `WORKFLOW_V2_LIMIT_PENDING_ACTIVITIES` |
| `DW_V2_LIMIT_PENDING_CHILDREN` | `1000` | Paketgrenze wartender Kind-Workflows. | `WORKFLOW_V2_LIMIT_PENDING_CHILDREN` |
| `DW_V2_LIMIT_PENDING_TIMERS` | `2000` | Paketgrenze wartender Timer. | `WORKFLOW_V2_LIMIT_PENDING_TIMERS` |
| `DW_V2_LIMIT_PENDING_SIGNALS` | `5000` | Paketgrenze wartender Signale. | `WORKFLOW_V2_LIMIT_PENDING_SIGNALS` |
| `DW_V2_LIMIT_PENDING_UPDATES` | `500` | Paketgrenze wartender Updates. | `WORKFLOW_V2_LIMIT_PENDING_UPDATES` |
| `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | `2097152` | Paketgrenze eines einzelnen Payloads in Bytes. | `WORKFLOW_V2_LIMIT_PAYLOAD_SIZE_BYTES` |
| `DW_V2_LIMIT_MEMO_SIZE_BYTES` | `262144` | Paketgrenze eines Workflow-Memos in Bytes. | `WORKFLOW_V2_LIMIT_MEMO_SIZE_BYTES` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | `5000` | Paketgrenze der Ereigniszahl einer Historientransaktion. | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` |
| `DW_V2_MATCHING_ROLE_QUEUE_WAKE` | `true` | Legt fest, ob Queue-Worker bei jedem Looping-Ereignis die interne Zuordnungsrolle wecken. Mit `false` nehmen reine Ausführungsknoten nicht an dieser allgemeinen Poll-Weckprüfung teil, wenn ein eigener `php artisan workflow:v2:repair-pass --loop`-Daemon die Suche übernimmt. | `WORKFLOW_V2_MATCHING_ROLE_QUEUE_WAKE` |
| `DW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` | `5` | Mindestabstand zwischen Aufgabenreparaturen je Warteschlange in Sekunden. | `WORKFLOW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` |

## Externe Payload-Kontingente und S3-Einstellungen {#external-payload-quotas-and-s3}

| Variable | Vorgabe | Zweck | Alter Alias |
| --- | --- | --- | --- |
| `DW_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` | `unset` | Unterschiedliche Bytes in unveränderlichen Upload-Slots eines geleasten Completions; ohne Wert gilt `DW_EXTERNAL_PAYLOAD_MAX_BYTES`. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` | `unset` | Kumulierte Bytes externer Payloads pro Namespace. Fertige und laufende Objekte zählen; ohne Wert unbegrenzt. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | Anzahl externer Payload-Objekte pro Namespace. Fertige und laufende Objekte zählen; ohne Wert unbegrenzt. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` | `unset` | Unübergehbare Obergrenze kumulierter externer Payload-Bytes pro Namespace einschließlich Overrides. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | Unübergehbare Obergrenze externer Payload-Objekte pro Namespace einschließlich Overrides. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` | `{}` | JSON-Objekt nach Namespace mit Kontingent-Overrides für `max_bytes` und `max_objects`. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` |

## Koordination, Speicher und Laufzeit {#coordination-storage-and-runtime-controls}

| Variable | Vorgabe | Zweck | Alter Alias |
| --- | --- | --- | --- |
| `DW_OBSERVABILITY_CONTEXT_ENABLED` | `false` | Begrenzte Speicherung und Übertragung von Trace-Kontext sowie Discovery aktivieren, wenn optionale API und Schema installiert sind. | - |
| `DW_STORAGE_ADMISSION_FILE` | `unset` | Optionale lokale, schreibgeschützte Datei zur Beobachtung von Speicherdruck; ungültige oder veraltete Beobachtungen sperren Schreibvorgänge. | - |
| `DW_STORAGE_ADMISSION_SOURCE` | `unset` | Erwartete Identität der Speicherressource in der Zulassungsbeobachtung. | - |
| `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` | `15` | Maximales Alter einer Speicherbeobachtung in Sekunden, von 1 bis 300. | - |
| `DW_RUNTIME_CREDENTIALS_ENABLED` | `false` | Dauerhafte, datenbankgestützte und Namespace-gebundene Runtime-Bearer-Zugangsdaten über die Admin-API aktivieren. | `WORKFLOW_SERVER_RUNTIME_CREDENTIALS_ENABLED` |

## Infrastrukturvariablen der Laufzeitumgebung {#runtime-infrastructure-variables}

| Gruppe | Variablen | Verwendung |
| --- | --- | --- |
| Datenbank | `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_SOCKET`, `DB_URL`, `DB_SSLMODE` (`DB_SSL_MODE`), `DB_SSLROOTCERT` (`DB_SSL_ROOT_CERT`), `MYSQL_ATTR_SSL_CA`, Zeichensatz-, Sortier- und Fremdschlüsseleinstellungen | SQL-Zustandsspeicher für Workflow-, Namespace-, Worker- und Projektionstabellen. Siehe [Datenbank-TLS](#database-tls). |

## Datenbank-TLS {#database-tls}

Der native 3.x-Server löst diese Einstellungen wie PHP 2.x auf: mit denselben
Eingaben, Aliasen, Modusnamen und Ablehnungen. Zu konfigurieren sind ein
Server-Prozess sowie jeder Befehl `schema-upgrade` oder jede Übernahme, die gegen
dieselbe Datenbank läuft. Unter PHP 2.x setzen Sie dieselben TLS-Einstellungen
für API-Server, Queue-Worker, Bootstrap-/Migrationsjob und Scheduler. PostgreSQL verwendet standardmäßig
`prefer`; MySQL/MariaDB behalten ohne Modus ihre Verbindungsstandards. Keiner
dieser Standards garantiert eine authentifizierte, verschlüsselte Verbindung.

| `DB_SSLMODE` | PostgreSQL | MySQL / MariaDB |
| --- | --- | --- |
| `disable` | Kein TLS. | Kein TLS; widersprüchliche TLS-Optionen werden abgelehnt. |
| `allow`, `prefer` | Opportunistisches TLS ohne Verschlüsselungs- oder Identitätsgarantie. | Abgelehnt. |
| `require` | Verschlüsselung erforderlich. | Verschlüsselung mit mysqlnd und OpenSSL erforderlich. |
| `verify-ca` | Verschlüsselung und vertrauenswürdige Zertifikatskette erforderlich. | Abgelehnt: PDO mysqlnd kann die Kette nicht unabhängig vom Hostnamen prüfen. |
| `verify-full` | Verschlüsselung, vertrauenswürdige Kette und passender Hostname erforderlich. | Verschlüsselung, vertrauenswürdige Kette und passender Hostname erforderlich. |

`DB_SSL_MODE` ist ein Alias für `DB_SSLMODE`, `DB_SSL_ROOT_CERT` für
`DB_SSLROOTCERT`. Mounten Sie zur Zertifikatsprüfung ein lesbares CA-Bundle am
konfigurierten Pfad in **jeder Rolle**, auch für Migrationen. `MYSQL_ATTR_SSL_CA`
kann die CA für explizites MySQL-/MariaDB-`verify-full` liefern. Widersprüche
zwischen kanonischen Einstellungen, Aliasen oder URL verhindern den Start.
Erforderliches TLS braucht einen expliziten TCP-Hostnamen; Unix-Sockets werden
abgelehnt. Explizite MySQL-/MariaDB-TLS-Modi benötigen PDO MySQL mit mysqlnd und
OpenSSL.

```dotenv
DB_CONNECTION=pgsql
DB_HOST=database.example.com
DB_SSLMODE=verify-full
DB_SSLROOTCERT=/run/database-ca/ca.pem
```

Verwenden Sie den DNS-Hostnamen des Zertifikats. Konfigurieren Sie in Helm
`externalDatabase.sslMode` und `externalDatabase.tls.existingSecret` / `caKey`.
Erstellen Sie das Secret vor Installation oder Upgrade; das Chart mountet die
CA in allen vier Rollen einschließlich Bootstrap-Hook. Starten Sie dauerhafte
Rollen nach Umgebungsänderungen neu, da die Konfiguration beim Start gecacht wird.

## Container-Protokolle {#container-logs}

## Hinweise zur Migration {#migration-notes}

Stellen Sie bei der Migration einer älteren Bereitstellung auf den öffentlichen Namen um und lassen Sie den alten Namen ungesetzt. Falls beide vorhanden sind, ist der `DW_*`-Wert für die Betriebsplanung maßgeblich; entfernen Sie den alten Namen.

```bash
# Before
WORKFLOW_SERVER_AUTH_DRIVER=token
WORKFLOW_SERVER_OPERATOR_TOKEN=operator-secret

# After
DW_AUTH_DRIVER=token
DW_OPERATOR_TOKEN=operator-secret
```

Führen Sie das Server-Image nach der Migration mit `DW_ENV_AUDIT_STRICT=1` aus, um Tippfehler, veraltete Aliasse und aus alten Betriebshandbüchern übernommene Einstellungen zu erkennen.
