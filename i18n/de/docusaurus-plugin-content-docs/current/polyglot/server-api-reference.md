---
sidebar_position: 3
title: Server-API-Referenz
description: HTTP-Referenz der Control-Plane-, Worker-Plane-, Namespace-, Speicher-, Zeitplan- und Systemendpunkte von Durable Workflow Server.
tags:
  - server
  - API
  - reference
  - control-plane
keywords:
  - Durable Workflow Server-API
  - Control-Plane-Versions-Header
  - Worker-Protokollendpunkte
  - API für externen Nutzlastspeicher
---

# Server-API-Referenz {#server-api-reference}

Der eigenständige Server bietet eine versionierte HTTP+JSON-API. Nutzen Sie
diese Seite beim Erstellen von SDKs, Skripten, Brückenadaptern oder
Betriebsanleitungen mit direktem Server-Zugriff. Bereitstellung und Konfiguration
beschreibt der [Server-Leitfaden](/docs/polyglot/server). Für Aufrufe von `dw`
verwenden Sie die [CLI-Befehlsreferenz](/docs/polyglot/cli-reference).

## Header und Versionierung {#headers-and-versioning}

Alle authentifizierten Anfragen verwenden Bearer-Tokens, sofern kein anderer
Authentifizierungstreiber konfiguriert ist:

```http
Authorization: Bearer <token>
X-Namespace: default
Content-Type: application/json
Accept: application/json
```

Control-Plane-Routen benötigen:

```http
X-Durable-Workflow-Control-Plane-Version: 2
```

Worker-Plane-Routen benötigen:

```http
X-Durable-Workflow-Protocol-Version: 1.0
```

Der Server veröffentlicht unterstützte Versionen und maschinenlesbare Verträge
über `GET /api/cluster/info`. Clients sollten dort vor dem Start langlebiger
Automatisierung Versionen ermitteln. Fehlende oder nicht unterstützte
Control-Plane-Versionen werden strikt mit einem benannten Grund wie
`missing_control_plane_version` oder `unsupported_control_plane_version` abgelehnt.

Verwenden Sie für Validierung, Codeerzeugung und Abweichungsprüfungen den
normativen Katalog [Plattform-Protokollspezifikationen](/docs/platform-protocol-specs)
statt dieser Prosareferenz. Er verlinkt das Control-Plane-OpenAPI-Dokument,
Worker-Protokoll-OpenAPI- und -AsyncAPI-Dokumente, das JSON Schema `cluster_info`
und die zugehörigen Historien-, Waterline- und Reparatur-/Handlungsschemas.

## Erkennung und Zustand {#discovery-and-health}

Diese Routen dienen Load Balancern, SDK-Bootstraps und Kompatibilitätsprüfungen.

| Methode | Pfad | Authentifizierung | Zweck |
| --- | --- | --- | --- |
| `GET` | `/api/health` | nein | Lebendigkeitsprüfung: `status` und eine Datenbankprüfung. |
| `GET` | `/api/ready` | nein | Bereitschaftsprüfung: `status` und die Datenbankprüfungen, die ihn bestimmen. |
| `GET` | `/api/cluster/info` | ja | Server-Identität, unterstützte SDK-Bereiche, Control-Plane-Vertrag, Worker-Protokollvertrag, Nutzlast-Codecs, Grenzen und Fähigkeiten. |

Beispiel:

<!-- docs-example id="server.cluster-info.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" | jq '.control_plane.version, .worker_protocol.version'
```

`/api/cluster/info` benötigt bewusst keinen Control-Plane-Versions-Header, da
es die unterstützten Versionen erst meldet. Wie Sie
anhand der Antwort entscheiden, beschreibt
[Ermitteln, was ein Server unterstützt](./discover-server-support.md).

:::note PHP Server 2.x
Der Rest dieses Abschnitts beschreibt PHP Server 2.x. Der native Server 3.x
sendet weder `topology` noch `coordination_health`, `checks.migrations` oder
`checks.workflow_v2` und antwortet nie mit `topology_role_unavailable`.
:::

### Öffentliche Topologiezusammenfassung {#public-topology-summary}

`GET /api/health` und `GET /api/ready` liefern beide ein oberstes Objekt
`topology` aus dem implementierten Zustandszusammenfassungsvertrag. Ermitteln
Sie damit den antwortenden Knoten, bevor Control-Plane-Authentifizierung,
Namespace-Auflösung oder umfassendere Erkennung über `/api/cluster/info` gelingen.

Die öffentliche Zusammenfassung enthält stets:

- `topology.schema`
- `topology.version`
- `topology.current_shape`
- `topology.current_process_class`
- `topology.current_roles`
- `topology.execution_mode`
- `topology.matching_role.queue_wake_enabled`
- `topology.matching_role.shape`
- `topology.matching_role.wake_owner`
- `topology.matching_role.task_dispatch_mode`
- `topology.matching_role.partition_primitives`
- `topology.matching_role.backpressure_model`
- `topology.matching_role.discovery_limits.poll_batch_cap`
- `topology.matching_role.discovery_limits.availability_ceiling_seconds`
- `topology.matching_role.discovery_limits.wake_signal_ttl_seconds`
- `topology.matching_role.discovery_limits.workflow_task_lease_seconds`
- `topology.matching_role.discovery_limits.activity_task_lease_seconds`

`topology.matching_role.discovery_limits` ist der festgelegte numerische
Matching-Vertrag: `poll_batch_cap` ist die maximale Menge bereiter Task-Zeilen
je Abfrage, `availability_ceiling_seconds` die backendübergreifende Toleranz
für `available_at`, damit gerade verfügbare Tasks Zeitstempelabweichungen unter
einer Sekunde überstehen, `wake_signal_ttl_seconds` die Standard-Signal-TTL
von `CacheLongPollWakeStore` und `workflow_task_lease_seconds` /
`activity_task_lease_seconds` die Standard-Lease-Dauern für Workflow- und
Aktivitäts-Tasks. Jede Verschärfung dieser Werte ist eine Protokolländerung,
da Worker und nachgelagerte Werkzeuge sie als maßgeblichen Matching-Vertrag
lesen. Auch das Umbenennen eines Feldes bricht das Protokoll.

`/api/ready` liefert denselben Block `topology`, auch wenn der oberste
Bereitschafts-`status` `not_ready` ist. Prüfungen können so trotz aktiver
Bootstrap-Blocker Antworten von `server_http_node`, `scheduler_node`,
`matching_node` und `execution_node` unterscheiden.

Beispiel:

<!-- docs-example id="server.health.topology.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/health" | jq '{
  status,
  topology: {
    schema: .topology.schema,
    version: .topology.version,
    current_shape: .topology.current_shape,
    current_process_class: .topology.current_process_class,
    current_roles: .topology.current_roles,
    execution_mode: .topology.execution_mode,
    matching_role: .topology.matching_role
  }
}'
```

### Bereitschaftsblocker {#readiness-blockers}

`GET /api/ready` liefert einen obersten `status` und maschinenlesbare `checks`.
Zwei Prüfungen bestimmen, ob der Server Rollout-Sicherheit sicher bewerten kann:

- `checks.migrations` ist die Bootstrap- und Migrationsschranke. Sie
  veröffentlicht `repository_exists`, `pending_migrations`,
  `adoptable_migrations`, `blocking_migrations`, `missing_tables`,
  `operator_surface` und `readiness_contract`.
- `adoptable_migrations` bedeutet, dass bestehende Workflow-Tabellen nur eine
  Übernahme der Migrationshistorie benötigen. Server bleibt bereit und meldet
  `status: "warning"`, damit der Betrieb die Übernahme vor dem nächsten
  Migrationsdurchlauf planen kann.
- `blocking_migrations` bedeutet, dass noch Migrationsdatensätze für
  Rollout-Sicherheit erforderlich sind. Server lehnt strikt mit
  `status: "pending"` und einer `remediation` ab, statt eine aktuelle Flotte vorzutäuschen.
- `operator_surface.available` und `operator_surface.required_tables` zeigen,
  ob die v2-Betriebsoberfläche die zum Erklären der Rollout-Sicherheit nötigen
  dauerhaften Tabellen besitzt.
- `readiness_contract.version` bindet die Revision des Installations- und
  Übernahmevertrags, die Skripte beim Auswerten dieser Felder erwarten sollen.
- `checks.workflow_v2` spiegelt das Namespace-übergreifende
  Rollout-Sicherheitsurteil. Fehlen Bereitschaftsvoraussetzungen, meldet es
  `status: "blocked"` mit `blocked_by`, `message` und `remediation`, statt
  eine gesunde Flotte vorzutäuschen.

Beispiel:

<!-- docs-example id="server.ready.blockers.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/ready" | jq '{
  status,
  migrations: {
    status: .checks.migrations.status,
    adoptable_migrations: .checks.migrations.adoptable_migrations,
    blocking_migrations: (.checks.migrations.blocking_migrations | map(.migration)),
    missing_tables: .checks.migrations.missing_tables,
    operator_surface: .checks.migrations.operator_surface,
    readiness_contract: .checks.migrations.readiness_contract
  },
  workflow_v2: {
    status: .checks.workflow_v2.status,
    blocked_by: .checks.workflow_v2.blocked_by,
    remediation: .checks.workflow_v2.remediation
  }
}'
```

### Cluster-Topologiemanifest {#cluster-topology-manifest}

`/api/cluster/info` liefert auch das `topology`-Manifest des Knotens mit dem
Schema `durable-workflow.v2.role-topology`. Es ist der unterstützte Weg, um
`standalone_server`, `embedded` oder `split_control_execution`, zugehörige
Rollen und die Server-Erwartungen an `matching_role`, `shape_assignments`,
`authority_boundaries`, `failure_domains`, `scaling_boundaries` und
`migration_path` zu erkennen. Dieselbe Antwort veröffentlicht den aktuellen
Rollout-Sicherheitszustand dieses Knotens.

Lesen Sie das Manifest so:

- `topology.current_shape`, `topology.current_process_class`,
  `topology.current_roles` und `topology.execution_mode` nennen die tatsächlich
  bediente Rollenform des antwortenden Knotens, nicht der gesamten Flotte.
- `topology.role_vocabulary` ist die feste Liste zulässiger v2-Rollennamen.
- `topology.matching_role.queue_wake_enabled`, `topology.matching_role.shape`,
  `topology.matching_role.wake_owner`, `topology.matching_role.task_dispatch_mode`,
  `topology.matching_role.partition_primitives` und
  `topology.matching_role.backpressure_model` zeigen, ob die breite Suche nach
  bereiten Tasks im Worker oder durch einen dedizierten Matching-Suchlauf
  erfolgt, welcher Prozess ihn verantwortet, welche Routing-Achsen stabil
  bleiben und welche dauerhafte Zulassungsgrenze v2 heute erzwingt.
- `topology.matching_role.discovery_limits` veröffentlicht die festen numerischen
  Vertragswerte `poll_batch_cap`, `availability_ceiling_seconds`,
  `wake_signal_ttl_seconds`, `workflow_task_lease_seconds` und
  `activity_task_lease_seconds`. Prüfen Sie damit den dokumentierten Vertrag
  der Bereitstellung. Das Paket gibt dieselben Kennungen in `dw server:info`,
  dem Betriebsmetrik-Snapshot und der Namespace-bezogenen Zustandsoberfläche aus.
- `topology.role_catalog` und `topology.authority_surfaces` ordnen Rollennamen
  den Schnittstellen, dauerhaften Schreiboberflächen und Lesepfaden zu, die
  Automatisierung auf dem antwortenden Knoten erwarten sollte.
- `topology.shape_assignments` ist das maschinenlesbare Prozessklasseninventar
  je unterstützter Form. Vergleichen Sie das aktuelle Rollenbündel damit, um
  den antwortenden Knoten einer dokumentierten Prozessklasse zuzuordnen.
- `topology.supported_topologies` fasst unterstützte Bereitstellungsfamilien
  und deren erwartete Knotenklassen zusammen.
- `coordination_health` fasst flottenweites Rollout- und Kompatibilitätsrisiko
  maschinenlesbar zusammen. Neben `status` und `http_status` kann es
  `blocked_by`, `message` und `remediation` melden, wenn vorgelagerte
  Bereitschaftsprobleme wie fehlende Migrationen oder Datenbankerreichbarkeit
  die Rollout-Sicherheitsbewertung blockieren.
- `coordination_health.checks[]` enthält stets die feste Prüfung `activity_path`
  neben `worker_compatibility`, `task_transport`, `routing_health`,
  `durable_resume_paths` und den Projektions-/Scheduler-Prüfungen.
  `activity_path` ist das Aktivitätsgegenstück zu `task_transport`: Es zeigt
  Aktivitätsausführungen mit überschrittener, aber nicht durchgesetzter
  Schedule-to-start-, Start-to-close-, Schedule-to-close- oder Heartbeat-Frist
  (`timeout_overdue`, `oldest_timeout_overdue_at`, `max_timeout_overdue_age_ms`)
  sowie anhaltenden Aktivitätswiederholungsrückstau (`retrying`,
  `oldest_retrying_started_at`, `max_retrying_age_ms`). Eine Umbenennung ist
  eine Protokolländerung.
- `coordination_health.routing_drains` fasst auslaufende Build-ID-Kohorten über
  Namespaces und Warteschlangen zusammen. `queues_with_drains` und die
  warteschlangenbezogenen `build_ids` zeigen, wo Verkehr bewusst von
  auslaufenden Workern ferngehalten wird.
- `execution_mode` unterscheidet eingebettete `local_queue_worker`-Ausführung
  von `remote_worker_protocol`-Ausführung.
- `split_control_execution` ist eine unterstützte Produkttopologie, kein
  zweites Server-Produkt und keine andere API.

Beispiel:

<!-- docs-example id="server.cluster-info.topology.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  | jq '{
    current_shape: .topology.current_shape,
    current_roles: .topology.current_roles,
    execution_mode: .topology.execution_mode,
    matching_role: .topology.matching_role,
    coordination_health: {
      status: .coordination_health.status,
      http_status: .coordination_health.http_status,
      blocked_by: .coordination_health.blocked_by,
      queues_with_drains: .coordination_health.routing_drains.queues_with_drains
    }
  }'
```

Den konzeptionellen Vertrag hinter diesen Feldern, einschließlich
Rollenvokabular und Migrationspfad, erklärt
[Server-Rollentopologie](/docs/polyglot/server-role-topology).

### Topologieablehnung bei falschem Knoten {#wrong-node-topology-rejections}

Authentifizierte gehostete Routen lehnen strikt ab, wenn der antwortende
Knoten nicht die für den Endpunkt erforderliche HTTP-Steuerungsoberfläche
hostet. Die Schranke läuft nach Rollen- und Protokollversionsprüfung, aber vor
Namespace-Auflösung. Anfragen an falsche Knoten verraten daher keine Namespace-Existenz.

Blockiert die Schranke, liefert Server `503` mit
`reason: "topology_role_unavailable"` sowie:

- `current_shape`: gemeldete Topologieform des antwortenden Knotens.
- `current_process_class`: deklarierte Prozessklasse, etwa `scheduler_node` oder `execution_node`.
- `current_roles`: tatsächlich auf diesem Knoten gehostete Rollen.
- `required_roles`: benötigte Rollen der gehosteten Route.
- `missing_roles`: die auf dem antwortenden Knoten fehlende Teilmenge von `required_roles`.

Control-Plane-Routen liefern diese Nutzlast in ihrer Envelope.
Worker-Protokollrouten liefern dieselben Felder in ihrer Envelope und behalten
den normalen Worker-Protokollversions-Header.

Beispiel einer falschen Knotenantwort auf `GET /api/workflows`, wenn die Anfrage
auf einem reinen Scheduler-Knoten landet:

```json
{
  "reason": "topology_role_unavailable",
  "message": "This node does not host the topology roles required for this endpoint.",
  "current_shape": "standalone_server",
  "current_process_class": "scheduler_node",
  "current_roles": ["scheduler"],
  "required_roles": ["api_ingress", "control_plane"],
  "missing_roles": ["api_ingress", "control_plane"]
}
```

`GET /api/health`, `GET /api/ready` und authentifiziertes `GET /api/cluster/info`
bleiben auch ohne aktuelle HTTP-Steuerungsoberfläche für Lebendigkeit und
Erkennung verfügbar.

### Workflow-Bootstrap-Schranke {#workflow-bootstrap-gate}

Authentifizierte Routen, die Workflow-v2-Verkehr ändern oder bedienen, lehnen
ebenfalls strikt ab, wenn `checks.workflow_v2.status` des antwortenden Knotens
`blocked` ist. Die Schranke läuft nach Rollen- und Protokollversionsprüfung,
aber vor Namespace-Auflösung. Eine Anfrage während eines blockierten Rollouts
erfährt niemals die Namespace-Existenz.

Die Schranke liefert `503` mit `reason: "workflow_v2_blocked"` sowie:

- `blocked_by`: geordnete Liste vorgelagerter Bereitschaftsblocker (etwa
  `migrations`), die sicheren Workflow-v2-Betrieb verhindern.
- `remediation`: kurze Betriebsanweisung zur Behebung, gespiegelt aus
  `/api/ready` `checks.workflow_v2.remediation`.

Die Bootstrap-geschützten Routenfamilien sind:

- **Workflow-Start und -Änderung**: jede `/api/workflows`-Route der Start-,
  Beschreibungs-, Befehls- und laufbezogenen Befehlsgruppen (etwa
  `POST /api/workflows`, `POST /api/workflows/{workflowId}/signal/{signalName}`,
  `POST /api/workflows/{workflowId}/runs/{runId}/cancel`).
- **Zeitplanänderung**: `POST /api/schedules`, `PUT /api/schedules/{scheduleId}`,
  `DELETE /api/schedules/{scheduleId}`, `POST /api/schedules/{scheduleId}/pause`,
  `POST /api/schedules/{scheduleId}/resume`,
  `POST /api/schedules/{scheduleId}/trigger` und
  `POST /api/schedules/{scheduleId}/backfill`.
- **Brückenadapter**: `POST /api/bridge-adapters/webhook/{adapter}`.
- **Worker-Protokoll**: jede Route `/api/worker` und `/api/worker/*`,
  einschließlich Registrierung, Heartbeat und Abfrage-/Abschluss-/Fehler-/Heartbeat-Operationen
  für Workflow-, Abfrage- und Aktivitäts-Tasks.

Zeitplan-**Lesezugriffe** sind bewusst ausgenommen, damit der Betrieb während
Wiederherstellung Zeitplanzustand prüfen kann: `GET /api/schedules`,
`GET /api/schedules/{scheduleId}` und `GET /api/schedules/{scheduleId}/history`
bleiben verfügbar, während die Bootstrap-Schranke andere Routen blockiert.

Control-Plane-Routen liefern die Schranken-Nutzlast in der Control-Plane-Envelope
mit `X-Durable-Workflow-Control-Plane-Version`. Worker-Protokollrouten liefern
dieselben Felder `reason`, `blocked_by` und `remediation` in ihrer Envelope und
behalten `X-Durable-Workflow-Protocol-Version`. Worker können so anhand des
maschinenlesbaren Grunds verzweigen, statt aus einem bloßen `503` auf
Warteschlangenzustand zu schließen.

Beispiel einer Bootstrap-Schranken-Antwort auf `POST /api/workflows` bei
fehlender Rollout-Sicherheitsmigration:

```json
{
  "reason": "workflow_v2_blocked",
  "message": "This node is not ready to serve workflow v2 traffic until bootstrap blockers are cleared.",
  "blocked_by": ["migrations"],
  "remediation": "Restore database connectivity and migrate the workflow tables before relying on workflow v2 rollout-safety health."
}
```

Dieselbe Nutzlast wird für `/api/worker/*` in der Worker-Protokoll-Envelope
geliefert. Worker-SDKs können weiter nach `reason` verzweigen und nach Behebung
des vorgelagerten Blockers erneut versuchen.

### Namespace-bezogener Systemzustand {#namespace-scoped-system-health}

`GET /api/system/health` ist die authentifizierte Rollout-Sicherheits- und
Koordinationszustandsoberfläche eines Namespace. Sie benötigt Admin-Authentifizierung
und `X-Durable-Workflow-Control-Plane-Version: 2`, löst den Namespace nach den
normalen Control-Plane-Regeln auf und liefert den tatsächlich bewerteten
Namespace mit aktuellem `health`-Snapshot:

<!-- docs-example id="server.system-health.curl" -->
```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/health" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  | jq '{namespace, status: .health.status, healthy: .health.healthy}'
```

Interpretieren Sie die Nutzlast so:

- `namespace`: Namespace, dessen Rollout-/Koordinationszustand bewertet wurde.
- `health.status` und `health.healthy`: oberstes maschinenlesbares Zustandsurteil dieses Namespace.
- `health.checks` und `health.categories`: Bereitschafts-, Kompatibilitäts-, Projektions- und Koordinationsangaben je Oberfläche.
- `health.operator_metrics`: aktueller Namespace-bezogener Warteschlangen-, Worker- und Reparaturmetrik-Snapshot.
- `health.structural_limits`: wirksame strukturelle Grenzen und zugehörige Diagnosen, die Server für diesen Namespace erzwingt.

## Workflow-Control-Plane {#workflow-control-plane}

Workflow-Routen sind Betriebs-/Control-Plane-Routen. Sie benötigen die Rolle
Operator oder Admin und `X-Durable-Workflow-Control-Plane-Version: 2`.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `GET` | `/api/workflows` | Workflow-Ausführungen im Namespace mit Status, Typ, Visibility-Abfrage, `page_size` und `next_page_token` auflisten. |
| `POST` | `/api/workflows` | Workflow-Instanz starten. |
| `GET` | `/api/workflows/{workflowId}` | Aktuellen Lauf einer Workflow-ID beschreiben. |
| `GET` | `/api/workflows/{workflowId}/debug` | Begrenzte Diagnoseangaben für festhängende Läufe liefern. |
| `GET` | `/api/workflows/{workflowId}/runs` | Läufe einer Workflow-ID auflisten. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}` | Bestimmten Lauf beschreiben. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/debug` | Begrenzte Diagnoseangaben für ausgewählten Lauf liefern. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/history` | Laufhistorienereignisse seitenweise lesen. |
| `GET` | `/api/workflows/{workflowId}/runs/{runId}/history/export` | Replay-Archivpaket eines Laufs exportieren. |

Felder, typisierte Vergleiche, Anführungszeichen, Rangfolge, Fehler und Seitenbeispiele beschreibt die [Visibility-Abfragesprache](./visibility-query-language.md). Diese Listengrammatik unterscheidet sich von benannten Workflow-Abfrage-Handlern und Schedule-Listenfiltern.

Startanfragen verwenden die sprachneutrale Control-Plane-Struktur:

<!-- docs-example id="server.workflow-start.curl" -->
```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_type": "orders.fulfillment",
    "workflow_id": "order-1001",
    "task_queue": "orders",
    "input": ["order-1001"],
    "memo": {"source": "api-reference"},
    "search_attributes": {"CustomerId": "cust-42"},
    "duplicate_policy": "fail"
  }'
```

`duplicate_policy` akzeptiert nur `fail` und `use-existing`. Wird das Feld
weggelassen oder als `null` gesendet, gilt `fail`. Beide Richtlinien erstellen
einen Lauf, wenn die Workflow-ID noch nicht verwendet wurde.

| Richtlinie | Ein aktiver Lauf existiert bereits | Der vorhandene Lauf ist geschlossen |
| --- | --- | --- |
| `fail` (Standard) | Den doppelten Start ablehnen. | Den doppelten Start ablehnen. |
| `use-existing` | Den vorhandenen ausstehenden, laufenden oder wartenden Lauf zurückgeben, ohne einen weiteren zu starten. | Den doppelten Start ablehnen. |

Keine der Richtlinien öffnet einen geschlossenen Lauf erneut. Verwenden Sie für
eine neue Ausführung eine neue Workflow-ID. `reject` ist kein zulässiger Wert
und führt zu HTTP 422.

### Workflow-Befehle {#workflow-commands}

Server bietet auch kooperative `request-cancellation`-Routen.
[Kooperativer Abbruch](/docs/polyglot/cancellation/) beschreibt den Vertrag
begrenzter Bereinigung und die Worker-Anforderungen.

Instanzbezogene Befehlsrouten arbeiten auf dem aktuellen Lauf einer Workflow-ID:

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `POST` | `/api/workflows/{workflowId}/signal/{signalName}` | Signal senden. |
| `POST` | `/api/workflows/{workflowId}/query/{queryName}` | Schreibgeschützte Abfrage ausführen. |
| `POST` | `/api/workflows/{workflowId}/update/{updateName}` | Update übermitteln oder ausführen. |
| `POST` | `/api/workflows/{workflowId}/cancel` | Lauf sofort als abgebrochen schließen; setzt Workflow-Bereinigung nicht fort. |
| `POST` | `/api/workflows/{workflowId}/terminate` | Terminierung erzwingen. |
| `POST` | `/api/workflows/{workflowId}/repair` | Server um Reparatur wiederholbaren festhängenden Zustands bitten. |
| `POST` | `/api/workflows/{workflowId}/archive` | Geschlossenen Workflow-Lauf archivieren. |

Laufbezogene Befehlsrouten lehnen historische oder falsche Laufziele explizit ab:

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/signal/{signalName}` | Signal nur senden, wenn der gewählte Lauf aktuell ist. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/query/{queryName}` | Abfrage für den gewählten Lauf ausführen. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/update/{updateName}` | Update nur übermitteln oder ausführen, wenn der gewählte Lauf aktuell ist. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/cancel` | Nur abbrechen, wenn der gewählte Lauf aktuell ist. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/terminate` | Nur terminieren, wenn der gewählte Lauf aktuell ist. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/repair` | Nur reparieren, wenn der gewählte Lauf aktuell ist. |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/redrive` | Den ausgewählten fehlgeschlagenen Lauf per Redrive fortsetzen: Ein Nachfolger startet und verwendet die abgeschlossenen Schritte wieder. Ein bereits per Redrive fortgesetzter Lauf gibt seinen vorhandenen Nachfolger zurück, und eine bereits für einen anderen Redrive verwendete `request_id` wird abgelehnt. Eine Ablehnung liefert `reason`. Siehe [Einen fehlgeschlagenen Lauf per Redrive fortsetzen](../failures-and-recovery.md#redrive). |
| `POST` | `/api/workflows/{workflowId}/runs/{runId}/archive` | Nur archivieren, wenn der gewählte Lauf aktuell und geschlossen ist. |

### Anfrage-Bodys für Signale, Abfragen und Updates {#command-request-bodies}

Die Routen für Signale, Abfragen und Updates nehmen ein JSON-Objekt entgegen.
Native Server liest diese Member und ignoriert alle anderen:

| Member | Signal | Abfrage | Update | Wert |
| --- | --- | --- | --- | --- |
| `input` | ja | ja | ja | Die Argumente, unten beschrieben. Fehlend, `null` oder leer bedeutet keine Argumente. |
| `request_id` | ja | nein | ja | Der [Befehlsschlüssel](#command-keys): eine Zeichenfolge mit bis zu 255 Zeichen. Ein Schlüssel, der mit `dw-bridge:` beginnt, in beliebiger Schreibweise, wird mit `422` abgelehnt. |
| `wait_for` | nein | nein | ja | `accepted` oder `completed`. |
| `wait_timeout_seconds` | nein | nein | ja | Eine Ganzzahl von 1 bis 60: wie lange der Aufruf auf `wait_for` wartet. |
| `dry_run` | ja | nein | nein | `true` wird mit `501` und `reason: "signal_dry_run_unavailable"` abgelehnt, und nichts wird aufgezeichnet. |

`input` hat eine dieser Formen:

- **Eine JSON-Liste positionaler Argumente.** Der Server kodiert jedes Element
  als Avro-Wert: Eine JSON-Ganzzahl wird ein `long`, eine Zahl mit
  Nachkommastellen ein `double`, ein Array eine Liste und ein Objekt eine Map
  mit Zeichenfolgeschlüsseln. Reines JSON kann keine Bytes ausdrücken.
- **Ein JSON-Objekt, das keine Envelope ist.** Seine Member-Werte sind die
  positionalen Argumente, in Dokumentreihenfolge.
- **Eine Avro-Envelope**, `{"codec": "avro", "blob": "<base64>"}`, deren Value
  die Liste der Argumente ist. Verwenden Sie sie für Bytes oder für Werte, die
  Sie selbst kodiert haben.
- **Eine Avro-JSON-Envelope**, `{"codec": "avro-json", "value": …}`, auf den
  Routen, deren Avro-JSON-Eingangsmember `GET /api/cluster/info` meldet. Siehe
  [Avro-JSON- und strikte reine JSON-Worker](./avro-json-workers.md).
- **Eine externe Runtime-Nutzlastreferenz**, unten beschrieben, für Argumente
  oberhalb der Schwelle für externe Nutzlasten des Namespace.

```json
{
  "input": ["Ada"],
  "request_id": "approve-order-1042"
}
```

Ein Update lehnt außerdem das alte Member `wait_policy` mit `422` ab. Das äußere
HTTP-Dokument ist JSON, aber der Server speichert jedes Argument als Avro-Wert.
`arguments` und `idempotency_key` sind keine Member dieser Bodys; der Server
ignoriert sie.

### Befehlsschlüssel für Signale und Updates {#command-keys}

Die `request_id` im Body eines Signals oder Updates ist ein Befehlsschlüssel auf der Workflow-Instanz. Native Server 3.9.2 und neuer wenden diesen Vertrag an und melden ihn als `capabilities.command_request_keys` in `GET /api/cluster/info`. Die Header `X-Request-Id` und `X-Correlation-Id` dienen nur der Korrelation. Eine Anfrage ohne `request_id` im Body ist immer ein neuer Befehl.

- **Gleiche Absicht.** Eine Wiederholung mit demselben Schlüssel, derselben Operation, demselben Namen, denselben typisierten Argumenten und demselben Laufziel gibt den ursprünglichen Beleg zurück und schreibt nichts. Der Beleg behält die ursprüngliche `command_id`, `run_id` und bei einem Update die `update_id`, mit `retained: true` und `intent_verified: true`. Eine neue Annahme meldet `retained: false`. Der Server findet den Beleg, bevor er den Lauf prüft, sodass auch eine Wiederholung nach dem Schließen des Laufs oder nach Continue-as-new ihn erhält. Typisierte Werte werden exakt verglichen: `1`, `1.0` und `"1"` unterscheiden sich, die Reihenfolge der Map-Schlüssel spielt dagegen keine Rolle.
- **Andere Absicht.** Derselbe Schlüssel mit anderem Namen, anderen Argumenten oder anderem Laufziel wird mit `409`, `reason: "request_id_conflict"` und `outcome: "rejected_request_id_conflict"` abgelehnt. `retained_command_id` nennt den ursprünglichen Befehl, und `conflict` listet die abweichenden Teile auf (`name`, `arguments` oder `target_or_arguments`). Nichts wird geschrieben, und der Schlüssel behält seinen ursprünglichen Beleg. Senden Sie diese Anfrage nie unverändert erneut: Senden Sie die ursprüngliche Eingabe, um den Beleg zu lesen, oder verwenden Sie für neue Eingaben einen neuen Schlüssel.
- **Mehrdeutiger Schlüssel.** Ein Schlüssel, der einer aufbewahrten Legacy-Identität entspricht, die der Server nicht sicher auswählen kann, wird mit `409`, `reason: "request_id_ambiguous"` und `retryable: false` abgelehnt. Beispiele sind ein roher Legacy-Schlüssel, der wie das gehashte Token eines anderen Schlüssels aussieht, und Schlüssel, die sich auf einer Datenbank ohne Unterscheidung der Groß-/Kleinschreibung nur in der Schreibweise unterscheiden. Nichts wird geschrieben, und kein Beleg wird ausgewählt. Prüfen Sie den ursprünglichen Befehl in der Workflow-Historie, bevor Sie die Eingabe unter einem neuen Schlüssel senden.
- **Legacy-Beleg.** Ein Befehl, der angenommen wurde, bevor der Server die Absicht aufzeichnete, wird als `retained: true` mit `intent_verified: false` zurückgelesen, wenn Schlüssel, Name und ein gegebenenfalls explizites Laufziel übereinstimmen. Das ist die ursprüngliche Annahme, kein Nachweis, dass die Argumente dieser Wiederholung mit ihr übereinstimmen.
- **Schlüsselformat.** Schlüssel umfassen 1 bis 255 Unicode-Zeichen, sind opak und unterscheiden Groß-/Kleinschreibung, ohne Normalisierung. Leere oder längere Schlüssel werden ohne Annahme abgelehnt.
- **Lebensdauer.** Ein abgelehntes Signal, etwa mit `run_not_active`, reserviert seinen Schlüssel nicht. Ein Schlüssel besteht, solange sein Befehl aufbewahrt wird. Wenn die Aufbewahrung die Details eines Laufs bereinigt, ist eine spätere Anfrage unter diesem Schlüssel ein neuer Befehl.

Vor 3.9.0 zeichnete ein wiederholter Signalschlüssel ein zweites Signal auf, und ein mit geänderten Argumenten wiederholtes Update lieferte den ursprünglichen Beleg.

Die offiziellen Clients wählen oder erzeugen einen Schlüssel vor dem Senden, sodass der Schlüssel eine verlorene Antwort übersteht:

| Client | Schlüssel angeben | Ablehnungen |
| --- | --- | --- |
| Go SDK 1.0.0+ | `client.SignalWithRequestID()` und `client.PrepareSignal()` nehmen einen Schlüssel entgegen; `client.Signal()` sendet keinen. `UpdateOptions.RequestID` bei `client.StartUpdate()` und `client.PrepareUpdate()`. Andernfalls erzeugt `StartUpdate()` pro Aufruf einen Schlüssel `sdk-go-update-…`. | `*client.Error` mit `Code` `request_id_conflict` oder `request_id_ambiguous`. `*client.UpdateRequestError` behält die `RequestID` des Updates. |
| PHP SDK 3.17.0+ | Das Argument `requestId` von `Client::signalWorkflow()`, `updateWorkflow()` und `updateWorkflowReceipt()` oder von `signal()` und `update()` des Handles. Andernfalls ein Schlüssel `sdk-php-signal-…` bzw. `sdk-php-update-…` pro Aufruf. | `SignalFailed` oder `UpdateFailed`: `isRequestIdConflict()` mit `conflict()` und `retainedCommandId()`; `isRequestIdAmbiguous()` ab PHP SDK 3.21.0 |
| Python SDK 2.19.1+ | `request_id=` bei `Client.signal_workflow()`, `update_workflow()`, `handle.signal()` und `handle.update()`. Andernfalls ein Schlüssel `sdk-python-signal-…` bzw. `sdk-python-update-…` pro Aufruf. | `SignalFailed` oder `UpdateFailed` mit `reason` `request_id_conflict` oder `request_id_ambiguous`, dazu `request_id` und `details` |
| Rust SDK 4.20.0+ | `Client::signal_workflow_with_request_id()`, `update_workflow()`, `update_workflow_receipt()` und die entsprechenden `WorkflowHandle`-Methoden. `Client::generate_signal_request_id()` und `generate_update_request_id()` liefern vorab einen Schlüssel. | `Error::request_id_conflict()` und `Error::request_id_ambiguous()` |
| TypeScript SDK 0.1.1+ | `requestId` in den Optionen von `handle.update()`, `client.signalWithStart()` und ab 0.2.0 `handle.signalWithOptions()`. Andernfalls ein Schlüssel `sdk-typescript-…` pro Aufruf. Vor 0.2.0 sendet `handle.signal()` keinen. | `ServerError` mit `reason` `request_id_conflict` oder `request_id_ambiguous` |
| CLI 2.11.0+ | `--request-id` bei `workflow:signal` und `workflow:update`. Andernfalls ein Schlüssel `cli-signal-…` bzw. `cli-update-…` pro Aufruf. | Exit-Code `9` für `request_id_conflict` und `10` für `request_id_ambiguous` |

Go, PHP, Rust, TypeScript und die CLI senden jedes Signal und jedes Update einmal und senden es nie von sich aus erneut. Die Transport-Wiederholungsrichtlinie von Python sendet denselben Schlüssel erneut. Ein erzeugter Schlüssel existiert nur für diesen Aufruf; speichern Sie daher Ihren eigenen Schlüssel, wenn eine Wiederholung einen Prozessneustart überstehen muss. Wiederholen Sie mit demselben Schlüssel und derselben Eingabe:

```php
use DurableWorkflow\Exception\SignalFailed;

try {
    $receipt = $client->signalWorkflow('order-123', 'approve', ['Grace'], requestId: 'approve-order-123');
} catch (SignalFailed $failed) {
    if (!$failed->isRequestIdConflict() && !$failed->isRequestIdAmbiguous()) {
        throw $failed; // Retry a transport failure with $failed->requestId().
    }
    // Nothing was recorded. Don't resend unchanged.
}
```

```python
from durable_workflow.errors import SignalFailed

try:
    receipt = await client.signal_workflow(
        "order-123", "approve", args=["Grace"], request_id="approve-order-123",
    )
except SignalFailed as failed:
    if failed.reason not in ("request_id_conflict", "request_id_ambiguous"):
        raise  # Retry a transport failure with failed.request_id.
    # Nothing was recorded. Don't resend unchanged.
```

```rust
let request_id = durable_workflow::Client::generate_update_request_id();
// Save request_id with your operation record before sending.
match client
    .update_workflow_receipt("order-123", "mark-ready", [true], Some(request_id.as_str()))
    .await
{
    Ok(receipt) if receipt["intent_verified"] == false => {
        // A legacy receipt: the original update, not a verified match.
    }
    Ok(receipt) => println!("update {}", receipt["update_id"]),
    Err(error) if error.is_request_id_conflict() || error.is_request_id_ambiguous() => {
        // Nothing was recorded. Don't resend unchanged.
    }
    Err(error) => return Err(error), // Retry a transport failure with request_id.
}
```

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

Die CLI gibt für einen aufbewahrten Beleg `Retained: yes` aus. Ab CLI 2.11.0 gibt ein Legacy-Beleg
`Intent Verified: no (legacy receipt; the Server did not compare this command's intent with it)`
aus. Ein Befehlsschlüssel nimmt ein Signal oder Update einmal an. Er macht die Aktivitätseffekte des Workflows nicht genau einmalig; behalten Sie daher die Idempotenz der Anwendung für externe Effekte bei.

### Native Redrive ausgelöster Timer und Replay-Uhren {#native-redrive-timers}

:::note Verfügbar ab nativem Server 3.11.0

Nativer Server [3.11.0](https://github.com/durable-workflow/server/releases/tag/3.11.0) akzeptiert die abgeschlossenen einfachen Timer und schreibt die in diesem Abschnitt beschriebenen Replay-Uhren. Frühere native Releases verweigern ausgelöste Timer mit `unsupported_history`.

:::

Für einen sonst geeigneten Lauf, der bei einer Activity scheiterte, akzeptiert der neue Quellstand einen davor abgeschlossenen einfachen Timer. Dessen eindeutiger Schritt muss genau ein geordnetes Paar `TimerScheduled` / `TimerFired` mit übereinstimmender Quell-`timer_id` enthalten. Der Nachfolger schreibt das Paar mit einer neuen gemeinsamen Timer-ID, erzeugt weder Timer-Zeile noch Timer-Task und setzt an der gescheiterten Activity fort, ohne erneut auf den Timer zu warten. Die Quellhistorie bleibt unverändert.

Das wiederverwendete `TimerFired` nennt den unmittelbaren Vorgänger in `reused_from_run_id`. Sein `reused_recorded_at` erhält die ursprüngliche Timer-Ereigniszeit über wiederholte Redrives. Wiederverwendete Activities und Marker erhalten bei der ersten Fallback-Uhrschreibung ebenfalls die volle verfügbare Bruchteilpräzision. Der anfängliche Replay-Anker stammt aus dem gespeicherten Start des Quelllaufs und wird in `replayed_started_at` weitergegeben; konsumierte Schritte verwenden ihre Ereigniszeit als Autorität. Wiederholte Redrives erhalten vorhandene Uhrstrings und den bestehenden Anfangsanker. Von älteren Producern ausgelassene Bruchteile lassen sich nicht rekonstruieren. Die Deadline-Formatierung bleibt unverändert.

| Ablehnung | Vom neuen Quellstand bewahrte Timer-Grenze |
| --- | --- |
| `unsupported_timer` | Ein Scope-, Parallelgruppen-, Cancellation-Cleanup-, Condition- oder Signal-Timeout-Timer liegt außerhalb des Plain-Timer-Umfangs. |
| `incomplete_timer_step` | Einem Timer-Schritt fehlt ein Ereignis, Ereignisse sind vertauscht oder doppelt, oder Quell-Timer-IDs fehlen, sind keine Strings oder stimmen nicht überein. |

Abgebrochene Timer bleiben `unsupported_history`. Schritt-Kollisionen, Lücken und ungültige Fehlergrenzen behalten ihre expliziten Ablehnungen. [Wann ein fehlgeschlagener Lauf per Redrive fortgesetzt werden kann](../failures-and-recovery.md#redrive-eligibility) nennt die anderen Schritte, die ein Redrive wiederverwendet, und jede Ablehnung. Describe und Redrive teilen strukturelle Eignung; beim Redrive gilt weiterhin der Worker-Fingerprint-Vergleich.

Die [tatsächliche PHP/Python/Rust-Cold-Worker-Kohorte](https://github.com/durable-workflow/server/issues/980#issuecomment-6865541932) muss bei kaltem Austausch und wiederholtem Redrive dieselbe Workflow-Definition und denselben Fingerprint erhalten. Sie vergleicht vollständig geparste UTC-Zeitpunkte mit einem beobachteten Quell-`TimerFired` mit nichtnull Sekundenbruchteil, erhält die Quellhistorie und prüft ursprüngliche Callback-Zahlen, neue Timer-Identität und ausbleibende erneute Timer-Arbeit. Eine Ganzsekundendarstellung belegt diese Präzision nicht; installierte Historie darf dafür nicht umgeschrieben werden. Quelltests mit kontrollierten Zeitstempeln sind separate Evidenz.

Installierte Cold-Worker-Belege veröffentlichter SDKs sind gegen nativen Server 3.11.0 für PHP SDK 3.18.3, Python SDK 2.17.2 und Rust SDK 4.18.0 bestanden ([Server #980](https://github.com/durable-workflow/server/issues/980)). Der Server speichert diese Uhren mit Millisekundenpräzision. [Cores Präzisions-/Referenzarbeit](https://github.com/durable-workflow/workflow/issues/992) bleibt unter [Server #980](https://github.com/durable-workflow/server/issues/980) separat. Die Änderung ergänzt keine Ordinary-Entry-Uhrunterstützung in einem SDK, das sie nicht meldet; unveränderte SDKs benötigen keine bloße Versionsangleichungs-Release. Protokoll-, OpenAPI- und Katalogstrukturen bleiben unverändert.

## Eigenständige Aktivitäten starten {#standalone-activities}

Eine eigenständige Aktivität läuft direkt auf einem SDK-Worker. Der native Server unterstützt die folgenden Richtlinien ab Version 3.14.0. Starte einen registrierten Aktivitätstyp mit `POST /api/activities`. `GET /api/activities` listet die Jobs auf, und `GET /api/activities/{activity_id}` beschreibt die aktuelle Ausführung. Frage diese Route ab, bis der Status abgeschlossen ist und das Ergebnis oder der Fehler vorliegt.

```bash
curl -X POST "$SERVER/api/activities" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -d '{
    "activity_id": "invoice-42",
    "activity_type": "billing.send_invoice",
    "task_queue": "billing",
    "input": ["invoice-42"],
    "duplicate_policy": "use-existing"
  }'
```

Eine neue Ausführung gibt HTTP 201 zurück. Für eine aktive ID liefert die Standardrichtlinie `fail` HTTP 409 mit `activity_already_started`. Eine Wiederholung mit derselben ID und `use-existing` gibt HTTP 200 sowie die ursprüngliche Run- und Ausführungs-ID zurück. Eingabe und Aktivitätstyp bleiben erhalten. Ist die ID abgeschlossen, startet jede Richtlinie einen neuen Lauf. Verwende für jeden eigenständigen Job eine eindeutige ID.

Das Standardlimit für Anfragen beträgt 2 MiB. Zu große Anfragen liefern HTTP 413 `payload_too_large`. Nutze für große Eingaben den externen Payload-Speicher des Namespace. Speicherzulassung, Queue-Drain und die Aufbewahrungsregeln des Servers gelten. Unbekannte IDs liefern HTTP 404. [Felder, Fristen und Aufbewahrung](https://github.com/durable-workflow/server/blob/3.19.0/docs/server-reference.md#standalone-activities)

## Namespace und Speicher {#namespace-and-storage}

Namespace-Routen benötigen Operator- oder Admin-Rollen. Ändernde Namespace-
und externe Speicherrouten benötigen die Admin-Rolle.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `GET` | `/api/namespaces` | Namespaces auflisten. |
| `POST` | `/api/namespaces` | Namespace erstellen. |
| `GET` | `/api/namespaces/{namespace}` | Aufbewahrung, Metadaten und Speicherrichtlinie eines Namespace beschreiben. |
| `PUT` | `/api/namespaces/{namespace}` | Namespace-Metadaten oder Aufbewahrung aktualisieren. |
| `POST` | `/api/namespaces/{namespace}/retention-plan` | Eine vorgeschlagene Aufbewahrungsregel ohne Anwendung vorab prüfen. Nativer Server ab 3.30.0. |
| `POST` | `/api/namespaces/{namespace}/retention-plan/apply` | Eine geplante Aufbewahrungsregel nur anwenden, solange der Plan noch gilt. Nativer Server ab 3.30.0. |
| `PUT` | `/api/namespaces/{namespace}/external-storage` | Externe Nutzlastspeicherrichtlinie des Namespace konfigurieren. |
| `POST` | `/api/storage/test` | Kleine und große Nutzlast über konfigurierten externen Speichertreiber schreiben und zurücklesen. |

Die Routen für Aufbewahrungsplan und -anwendung benötigen die Admin-Rolle. Der Plan schreibt nichts. Die Anwendung lehnt einen veralteten oder abweichenden Plan ab und verlangt für rückwirkende Bereinigung eine ausdrückliche Bestätigung. `PUT /api/namespaces/{namespace}` aktiviert eine Aufbewahrungsregel weiterhin sofort. Ablauf, Antwortfelder und Ablehnungen beschreibt [Aufbewahrungsänderung prüfen und anwenden](./server.md#preview-and-apply-a-retention-change).

Externe Nutzlastspeicherrichtlinien ersetzen rohe Bytes großer Envelopes durch
stabile Referenzen. Der Server speichert sie mit dem Treiber `local` in dem
Dateisystemverzeichnis, das `config.uri` der Richtlinie angibt. Eine Richtlinie,
die einen anderen Treiber wie `s3`, `gcs` oder `azure` nennt, wird mit
`422 development_external_storage_driver_unqualified` abgelehnt.

### Externe Nutzlastreferenz-Envelope {#external-payload-reference-envelope}

Server akzeptiert **Runtime-Referenzen**, nicht die Anbieter-URI-Referenzen eingebetteter Speicherhelfer. Eine Anfrage mit `external_storage` wird mit HTTP `422` und `external_payload_unsupported` abgelehnt. Übernehmen Sie keine Anbieterreferenz mit `file://`, `s3://`, `gs://` oder `azure://` in Server-Anfragen.

Der Runtime-Envelope enthält genau `codec` und `external_payload`:

```json
{
  "codec": "avro",
  "external_payload": {
    "schema": "durable-workflow.v2.runtime-external-payload-reference.v1",
    "reference_id": "ep_01ARZ3NDEKTSV4RRFFQ69G5FAV",
    "codec": "avro",
    "size_bytes": 1048576,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

ID und Hash sind illustrative Beispiele. Verwenden Sie unverändert die Referenz eines tatsächlichen Uploads. Die verschachtelte Referenz enthält genau fünf Felder:

| Feld | Erforderlich | Bedeutung |
| --- | --- | --- |
| `schema` | ja | `durable-workflow.v2.runtime-external-payload-reference.v1`. |
| `reference_id` | ja | Opake Server-ID: `ep_` gefolgt von 26 großgeschriebenen ULID-Zeichen. Keine Anbieter-URI. |
| `codec` | ja | `avro`, passend zum äußeren Envelope. |
| `size_bytes` | ja | Nichtnegative ganzzahlige Größe der hochgeladenen codierten Bytes. |
| `sha256` | ja | SHA-256 genau dieser Bytes, als kleingeschriebene Hexadezimalzahl zurückgegeben. |

### Externer Runtime-Nutzlasttransport {#runtime-external-payload-transport}

Ermitteln Sie `namespace.external_payload_storage.transport` über `GET /api/cluster/info`. Das Schema lautet `durable-workflow.v2.runtime-external-payload-transport.v1`, Version `1`. Verwenden Sie seine Routen und Limits nur bei Namespace-Speicherstatus `available`. Der Server verwaltet den Speicher und liefert keine Speicherorte aus. Der vollständige Vertrag, Version 2, ist als [`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml) veröffentlicht.

| Methode | Pfad | Ergebnis |
| --- | --- | --- |
| `POST` | `/api/external-payloads/v1` | Lädt begrenzte codierte Bytes hoch. `201` liefert Schema `durable-workflow.v2.runtime-external-payload-upload.v1`, `transport_version: 1` und `reference`. |
| `GET` | `/api/external-payloads/v1/{referenceId}` | Lädt und prüft die referenzierten codierten Bytes. `200` liefert `application/octet-stream`. |

Beide Routen verwenden normale Runtime-Zugangsdaten mit Rolle `worker`, `operator` oder `admin` und `X-Namespace`. Beide benötigen `X-Durable-Workflow-Payload-Codec`, `X-Durable-Workflow-Payload-Size` und `X-Durable-Workflow-Payload-SHA256`. Uploads benötigen zusätzlich `Content-Type: application/octet-stream`. Namespace-übergreifende Suche meldet nicht gefunden, ohne fremde Objekte offenzulegen. Der Besitz einer ID gewährt weder Zugriff noch die Befugnis, einen Workflow abzuschließen.

Hochgeladen werden die **UTF-8-Bytes der base64-Zeichenfolge `blob` aus dem offiziellen Avro-Envelope**, ohne angehängten Zeilenumbruch. Es handelt sich weder um decodiertes binäres Avro noch um Geschäfts-JSON. Berechnen Sie Länge und SHA-256 exakt über diese Bytes. Beispiel nach Installation des Python-SDK:

```bash
python - <<'PY'
from pathlib import Path
from durable_workflow.serializer import encode

Path("payload.avro.txt").write_bytes(
    encode([{"message": "large value", "optional": None}]).encode("utf-8")
)
PY

PAYLOAD_SIZE=$(wc -c < payload.avro.txt | tr -d ' ')
PAYLOAD_SHA256=$(sha256sum payload.avro.txt | cut -d ' ' -f 1)

curl --fail-with-body -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/external-payloads/v1" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: billing" \
  -H "Content-Type: application/octet-stream" \
  -H "X-Durable-Workflow-Payload-Codec: avro" \
  -H "X-Durable-Workflow-Payload-Size: $PAYLOAD_SIZE" \
  -H "X-Durable-Workflow-Payload-SHA256: $PAYLOAD_SHA256" \
  --data-binary @payload.avro.txt > upload.json

REFERENCE_ID=$(jq -r '.reference.reference_id' upload.json)
curl --fail-with-body -sS "$DURABLE_WORKFLOW_SERVER_URL/api/external-payloads/v1/$REFERENCE_ID" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: billing" \
  -H "X-Durable-Workflow-Payload-Codec: avro" \
  -H "X-Durable-Workflow-Payload-Size: $PAYLOAD_SIZE" \
  -H "X-Durable-Workflow-Payload-SHA256: $PAYLOAD_SHA256" \
  -o fetched.avro.txt
cmp payload.avro.txt fetched.avro.txt
```

Der Upload prüft die Byteintegrität vor dem Speichern einer Referenz. Er führt keinen Workflow aus und beweist nicht, dass die Bytes eine gültige Geschäftsnutzlast sind. Die erste geprüfte zustandsbehaftete Anfrage beansprucht die Referenz. Nutzlastvalidierung und normale Anfrage-, Namespace-, Aufgabenversuchs- und Lease-Prüfungen gelten weiter. Verwenden Sie für Worker-Abschlussuploads das offizielle SDK und dessen ermittelten Abschlusskontext, statt in einem direkten Client eine Lease-Freigabe zu erfinden.

Lesen Sie `limits.max_payload_bytes`, `request_timeout_seconds` und `abandoned_upload_expiry_seconds` aus dem Transportmanifest. Namespace-Byte- und Objektkontingente, normale Anfragelimits sowie Abschlussupload-Limits gelten ebenfalls. Nach dem Schwellenwertkriterium bleibt ein gleich großer Wert inline. SDKs lagern größere Werte aus und können weitere Werte auslagern, damit die gesamte Anfrage passt.

| Ergebnis | HTTP-Status | Handlung |
| --- | --- | --- |
| Fehlende oder abgelaufene Referenz oder unbekannter Namespace | `404` / `410` | Stellen Sie das benötigte Objekt wieder her oder korrigieren Sie die Referenz oder den Namespace. Decodieren Sie einen fehlenden Wert nicht als `null`. |
| Nicht autorisiert | `401` / `403` | Korrigieren Sie Zugangsdaten, Rolle oder Namespace-Berechtigung. |
| Nicht unterstützter Envelope oder Integritätsfehler | `415` / `422` | Korrigieren Sie Codec, Felder, Größe, Hash oder codierte Bytes. |
| Zu große Nutzlast | `413` | Verkleinern Sie den codierten Wert oder verwenden Sie eine zulässige größere Richtlinie. |
| Der Speicher hat den Zugriff des Servers verweigert | `424` | `external_payload_storage_access_denied`. Korrigieren Sie die Speicherberechtigungen der Identität des Servers; früheres Wiederholen hilft nicht. |
| Namespace-Kontingent, Upload-Freigabe oder Abschlussbudget erschöpft | `429` | Prüfen Sie Kapazität und wiederholen Sie nur innerhalb des ursprünglichen Operationsbudgets. |
| Speicher nicht verfügbar oder Speicherzulassung verweigert | `503` | Stellen Sie die Verfügbarkeit des Speichers her oder warten Sie, bis die Ablehnung `storage_pressure` oder `storage_admission_unavailable` aufgehoben ist, bevor Sie innerhalb desselben Budgets wiederholen. |
| Veralteter oder widersprüchlicher Abschluss | `409` | Wiederholen Sie nicht mit erfundener Aufgabenidentität oder neuer Lease. |

Der Server steuert die Aufbewahrung. Es gibt keine Client-Löschroute. Cache-Verdrängung darf das Objekt nicht löschen. Unbeanspruchte Uploads können ablaufen; aufbewahrte Eigentümer, gemeinsame Objekte, Speicherfehler und Backup-Sperren beeinflussen die Bereinigung. Ein Verlaufsexport mit Referenzen ist kein eigenständiges Backup ihrer Bytes.

### Unterstützung externer Nutzlasten nach Modus {#external-payload-support-by-mode}

| Client oder Worker | Speicherweg | Anbieter-Zugangsdaten |
| --- | --- | --- |
| Go-SDK | Automatischer Runtime-Abruf mit geprüften Referenzen; Upload, wenn `OffloadLargePayloads` am Client oder Worker gesetzt ist. | Server. |
| PHP-SDK | Automatisch ermittelter Runtime-Upload/-Abruf mit opaken Referenzen. | Server. |
| Python-SDK | Automatisch ermittelter Runtime-Upload/-Abruf mit opaken Referenzen. | Server. |
| Rust-SDK | Automatisch ermittelter Runtime-Upload/-Abruf mit opaken Referenzen. | Server. |
| TypeScript-SDK | Automatischer Runtime-Abruf mit geprüften Referenzen; Upload, wenn das Auslagern über `externalPayloads` aktiviert ist. | Server. |
| Direktes HTTP | Expliziter Runtime-Upload/-Abruf und zurückgegebene Referenz in einem unterstützten Nutzlastfeld. | Server. |

Alle SDK-Zeilen benötigen einen verfügbaren kompatiblen Runtime-Transport. Anbieter-Treiberhelfer in einem SDK bedienen Speicher, den die Anwendung verwaltet. Ihre Verfügbarkeit macht Anbieter-Envelopes nicht zu einem unterstützten Eingangsformat des Servers.

Den vollständigen Anfragevertrag einschließlich Namespace-Auflösung, rollenbezogenen Zugangsdaten und Worker-Registrierung beschreibt [Namespace, Authentifizierung und Worker-Registrierung](/docs/polyglot/namespace-auth-workers).

## Verwaltungs-APIs des Dienstkatalogs {#service-catalog-admin-apis}

Dienstkatalogrouten sind authentifizierte Admin-Control-Plane-Routen. Sie nutzen
dieselbe Namespace-Auflösung, Topologierollenschranke und Anforderung
`X-Durable-Workflow-Control-Plane-Version: 2` wie die übrige gehostete Control Plane.

Registrieren Sie über diese Routenfamilie Namespace-bezogene Endpunkt-, Dienst-
und Operationsmetadaten für den Namespace-übergreifenden Dienstkatalog. Namen
sind bei Eingabe unabhängig von Groß-/Kleinschreibung und werden in Antworten
und Suchvorgängen in Kleinbuchstaben normalisiert.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `GET` | `/api/service-endpoints` | Dienstendpunkte des aktuellen Namespace auflisten. |
| `POST` | `/api/service-endpoints` | Dienstendpunkt erstellen. |
| `GET` | `/api/service-endpoints/{endpointName}` | Endpunkt beschreiben. |
| `PUT` | `/api/service-endpoints/{endpointName}` | Endpunktbeschreibung oder -metadaten aktualisieren. |
| `DELETE` | `/api/service-endpoints/{endpointName}` | Ungenutzten Endpunkt löschen. |
| `GET` | `/api/service-endpoints/{endpointName}/services` | Unter einem Endpunkt registrierte Dienste auflisten. |
| `POST` | `/api/service-endpoints/{endpointName}/services` | Dienst unter einem Endpunkt erstellen. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | Dienst beschreiben. |
| `PUT` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | Dienstbeschreibung oder -metadaten aktualisieren. |
| `DELETE` | `/api/service-endpoints/{endpointName}/services/{serviceName}` | Ungenutzten Dienst löschen. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations` | Unter einem Dienst registrierte Operationen auflisten. |
| `POST` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations` | Operationsbindung erstellen. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | Operation beschreiben. |
| `GET` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}/service-calls/{serviceCallId}` | Dauerhaften Dienstaufruf-Snapshot beschreiben. |
| `PUT` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | Operationsbindung aktualisieren. |
| `DELETE` | `/api/service-endpoints/{endpointName}/services/{serviceName}/operations/{operationName}` | Ungenutzte Operation löschen. |

Antwortsammlungen verwenden Arrays `service_endpoints`, `services` oder
`operations`. Einzelressourcen enthalten stabile kleingeschriebene Namen,
Metadaten und Zeitstempel:

- Endpunkte liefern `id`, `namespace`, `endpoint_name`, `description`,
  `metadata`, `created_at` und `updated_at`.
- Dienste ergänzen `endpoint_id` und `service_name`.
- Operationen ergänzen `service_id`, `operation_name`, `operation_mode`,
  `handler_binding_kind`, `handler_target_reference`, `handler_binding`,
  `deadline_policy`, `idempotency_policy`, `cancellation_policy`, `retry_policy`,
  `boundary_policy` und `metadata`.
- Dienstaufruf-Snapshots ergänzen `caller_namespace`, Aufrufer- und verknüpfte
  Workflow-IDs, `status`, `resolved_binding_kind`, `resolved_target_reference`,
  Nutzlastreferenzen, Richtlinien-Snapshots und Lebenszykluszeitstempel wie
  `accepted_at`, `started_at`, `completed_at`, `failed_at` und `cancelled_at`.

Anfragen zum Erstellen/Aktualisieren von Operationen verwenden dieselben
JSON-Feldnamen wie die Antwort. `operation_mode` ist `sync` oder `async`.
`handler_binding_kind` ist `start_workflow`, `signal_workflow`, `update_workflow`,
`query_workflow`, `activity_execution` oder `invocable_http`. Neue Operationen
müssen entweder `handler_target_reference` oder eine nicht leere
`handler_binding`-Nutzlast angeben.

Das verschachtelte Dienstaufrufdetail enthält außerdem `service_call_attempts`,
`retry_attempt_count`, die ursprüngliche `call_deadline_at`, typisierte
Fehlermetadaten und die aufbewahrte Avro-`result_envelope`. Angenommene oder
gestartete Aufrufe sind nicht terminal. Ein auf Abschluss wartender
Workflow-Aufrufer erhält das tatsächliche Ergebnis oder den terminalen
Fehler/Abbruch des verknüpften Workflows unter Erhalt ursprünglicher
Aufrufidentität und Frist.

Untersuchen Sie den ursprünglichen Aufruf mit der
[CLI-Dienstaufrufinspektion](./cli-reference.md#service-call-inspection) oder
Waterlines Dienstkatalog. Inspektion fordert keine weitere Dienstausführung an.

Löschrouten lehnen bei vorhandenen Abhängigkeiten strikt mit HTTP `409` und
einem benannten Grund wie `endpoint_has_services`, `service_has_operations`
oder `operation_has_service_calls` ab.

## Brückenadapter {#bridge-adapters}

Brückenadapter sind begrenzte Eingangsendpunkte. Sie führen keinen Workflow-Code
aus, sondern übergeben Ereignisse an die Control Plane und liefern ein benanntes Ergebnis.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `POST` | `/api/bridge-adapters/webhook/{adapter}` | Workflow aus einem Webhook-artigen Ereignis starten, signalisieren oder aktualisieren. |

Beispiel:

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/bridge-adapters/webhook/stripe" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "start_workflow",
    "idempotency_key": "evt_1001",
    "target": {
      "workflow_type": "orders.fulfillment",
      "task_queue": "orders",
      "business_key": "order-1001"
    },
    "input": {"order_id": "order-1001"}
  }'
```

Verwenden Sie Antwortfelder wie `outcome`, `reason`, `idempotency_key` und
`control_plane_outcome`, statt Verhalten allein aus dem HTTP-Status abzuleiten.

## Worker-Protokoll {#worker-protocol}

Worker-Routen benötigen eine Worker-Rolle und
`X-Durable-Workflow-Protocol-Version: 1.0`. SDK-Worker nutzen diese Endpunkte
intern. Eigene sprachspezifische Worker können dasselbe Protokoll implementieren.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `POST` | `/api/worker/register` | Worker-Identität, Task-Warteschlangen, unterstützte Workflow-/Aktivitätstypen, Kapazität, Laufzeitumgebung und Build-Metadaten registrieren. |
| `POST` | `/api/worker/heartbeat` | Einsicht in Worker-Flotte und Kompatibilitätsangaben aktualisieren. |
| `POST` | `/api/worker/workflow-tasks/poll` | Workflow-Tasks per Long Polling abfragen. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/history` | Seitenweise Task-Historie für geleasten Workflow-Task abrufen. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/heartbeat` | Heartbeat für geleasten Workflow-Task senden. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/complete` | Workflow-Task mit Befehlen abschließen. |
| `POST` | `/api/worker/workflow-tasks/{taskId}/fail` | Workflow-Task als fehlgeschlagen melden. |
| `POST` | `/api/worker/query-tasks/poll` | Servergeroutete Abfrage-Tasks per Long Polling abfragen. |
| `POST` | `/api/worker/query-tasks/{queryTaskId}/complete` | Abfrage-Task abschließen. |
| `POST` | `/api/worker/query-tasks/{queryTaskId}/fail` | Abfrage-Task ablehnen oder als fehlgeschlagen melden. |
| `POST` | `/api/worker/activity-tasks/poll` | Aktivitäts-Tasks per Long Polling abfragen. |
| `POST` | `/api/worker/activity-tasks/{taskId}/heartbeat` | Heartbeat für geleasten Aktivitäts-Task senden. |
| `POST` | `/api/worker/activity-tasks/{taskId}/complete` | Aktivitäts-Task abschließen. |
| `POST` | `/api/worker/activity-tasks/{taskId}/fail` | Aktivitäts-Task als fehlgeschlagen melden. |

Worker sollten Lease-IDs, Versuche, Task-IDs und Heartbeat-Endpunkte als opake
serverseitig ausgegebene Werte behandeln. Eine veraltete Lease oder falsche
Task-ID liefert einen benannten Worker-Protokollfehler, statt Arbeit still abzuschließen.

Ist `worker_protocol.server_capabilities.poll_status` `true`, enthält jede
Workflow-, Aktivitäts- und Abfrage-Task-Abfrageantwort ein maschinenlesbares
`poll_status`. Verwenden Sie es als erste Verzweigung vor routenspezifischen Feldern:

| `poll_status` | Typischer HTTP-Status | Bedeutung |
| --- | --- | --- |
| `leased` | `200` | Task wurde geleast und `task` enthält seine Nutzlast. |
| `empty` | `200` | Vor Rückkehr der Abfrage war kein passender Task bereit. |
| `throttled` | `200` | Warteschlange ist sichtbar, aber Lease- oder Zuweisungszulassungsgrenzen hielten einen neuen Task zurück. |
| `unavailable` | `503` oder `200` | Server konnte den Abfragepfad der Warteschlange nicht sicher koordinieren und lieferte ein typisiertes Nichtverfügbarkeitsergebnis, statt still Leere vorzutäuschen. |
| `draining` | `409` | Registrierte Worker-Kohorte läuft aus. Server verweigert neue Leases mit `reason: "worker_draining"`. |

### SDK-Verhaltensflags {#sdk-behavior-flags}

Ein SDK-Verhaltensflag hält in der Historie eines Laufs fest, dass das SDK eine
Reihenfolgeregel der Laufzeit ab einem logischen Workflow-Turn geändert hat.
Replay folgt dann dem aufgezeichneten Flag statt dem aktuellen Code des
Workers, sodass eine Korrektur nie die Bedeutung bereits vorhandener Historie
ändert.

**Leser.** Ein Worker liest Flags, wenn er `sdk_behavior_flags_reader` in
seinem Registrierungs-`capability_manifest` neben `workflow_task_turns` mit
Worker-Protokoll 1.24 anbietet und die Registrierungsantwort dies bestätigt.
Ein Workflow-Task, eine Abfrage oder eine Update-Validierung mit Flags geht nur
an eine solche Registrierung. Leser sind enthalten in Go SDK v0.18.0, PHP SDK
3.54.0, Python SDK 2.46.0 und Rust SDK 5.14.0.

**Wann Authoring verfügbar ist.** Server-Releases bis 3.56.0 speichern Flags,
spielen sie im Replay ab, exportieren und importieren sie, lehnen aber jeden
Vorschlag ab. Spätere Releases nehmen Vorschläge an und melden
`sdk_behavior_flags_authoring` in `worker_protocol.server_capabilities`,
getrennt von der Leser-Fähigkeit. Eine Registrierungsantwort enthält es nur
neben der Leser-Bestätigung. Der Server zeichnet einen Vorschlag nur auf, wenn:

- er mit einem fortschreitenden Workflow-Task-Abschluss eintrifft, nicht mit
  einem Checkpoint;
- der beanspruchte Task ein logischer Workflow-Turn ist, der Lauf also
  verfolgte Turns nutzt;
- der Task von der aktiven Registrierung des Workers beansprucht wurde und
  diese Registrierung den Leser bestätigt hat.

Der Abschluss enthält `sdk_behavior_flags`, eine Liste von Flag-IDs. Der Server
zeichnet `SdkBehaviorFlagsActivated` innerhalb dieses Turns auf und gibt es als
`sdk_behavior_flags_activation` zurück; die Flags gelten ab dem nächsten Turn.
Jeder andere beanspruchte Task erhält `409` mit
`reason: "sdk_behavior_flags_reader_required"`, und nichts wird geschrieben.

**Lebenszyklus.** Jedes SDK führt eigene Flags ein:

1. Den Leser in jedem SDK-Release, das die Warteschlange bedient, ausliefern
   und qualifizieren.
2. Jeden Worker der Warteschlange auf ein Release mit Leser aktualisieren.
3. Das Flag nur vorschlagen, solange die Discovery
   `sdk_behavior_flags_authoring` meldet. Derzeit schlägt kein veröffentlichtes
   SDK ein Flag vor.
4. Um ein Flag stillzulegen, es nicht mehr vorschlagen, aber beide Replay-Pfade
   behalten, solange aufbewahrte Historien einen der beiden wählen können. Eine
   Flag-ID nie wiederverwenden.

## Einsicht in Flotte und Task-Warteschlangen {#fleet-and-task-queue-visibility}

Diese Control-Plane-Routen bieten Betriebsdiagnosen für Worker-Flotten und
Warteschlangenzulassung.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `GET` | `/api/workers` | Registrierte Worker auflisten. |
| `GET` | `/api/workers/{workerId}` | Worker beschreiben. |
| `DELETE` | `/api/workers/{workerId}` | Worker deregistrieren. |
| `GET` | `/api/task-queues` | Task-Warteschlangen und Zulassungsstatus auflisten. |
| `GET` | `/api/task-queues/{taskQueue}` | Workflow-/Aktivitäts-/Abfragekapazität einer Warteschlange beschreiben. |
| `GET` | `/api/task-queues/{taskQueue}/build-ids` | Beobachtete Build-IDs einer Warteschlange auflisten. |
| `POST` | `/api/task-queues/{taskQueue}/build-ids/drain` | Build-ID-Kohorte als auslaufend markieren, damit sie keine neuen Tasks übernimmt. |
| `POST` | `/api/task-queues/{taskQueue}/build-ids/resume` | Frühere Leerung aufheben, damit die Kohorte wieder neue Tasks übernimmt. |

Unterscheiden Sie mit diesen Antworten fehlende Worker von ausgelasteten Slots,
Grenzen aktiver Leases, Zuweisungsbudgets und Rückstaukontrolle für Abfrage-Tasks.
Leeren und Fortsetzen erwarten JSON `{"build_id": "..."}` oder
`{"build_id": null}` für die unversionierte Kohorte. Sie sind idempotent und
speichern die Betriebsabsicht dauerhaft, damit der Rollout-Zustand auch nach
Entfernung der Worker ehrlich bleibt. Sobald ein Worker-Heartbeat
`drain_intent: "draining"` beobachtet, liefern Worker-Abfragerouten HTTP `409`
mit `poll_status: "draining"` und `reason: "worker_draining"` statt neuer Leases.
Den vollständigen Lebenszyklus von Umstellung auf Versionierung, Canary,
Leeren und Rollback erklärt [Worker-Build-ID-Rollout](/docs/polyglot/worker-build-id-rollout).

## Zeitpläne und Suchattribute {#schedules-and-search-attributes}

Zeitplanrouten sind Control-Plane-Routen.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `GET` | `/api/schedules` | Zeitpläne auflisten. |
| `POST` | `/api/schedules` | Zeitplan erstellen. |
| `GET` | `/api/schedules/{scheduleId}` | Zeitplan beschreiben. |
| `PUT` | `/api/schedules/{scheduleId}` | Spezifikation, Aktion, Notiz, Memo oder Suchattribute aktualisieren. |
| `DELETE` | `/api/schedules/{scheduleId}` | Zeitplan löschen. |
| `POST` | `/api/schedules/{scheduleId}/pause` | Künftige Auslösungen pausieren. |
| `POST` | `/api/schedules/{scheduleId}/resume` | Pausierten Zeitplan fortsetzen. |
| `POST` | `/api/schedules/{scheduleId}/trigger` | Zeitplan sofort auslösen. |
| `POST` | `/api/schedules/{scheduleId}/backfill` | Zeitfenster nachholen. |
| `GET` | `/api/search-attributes` | Registrierte Suchattribute auflisten. |
| `POST` | `/api/search-attributes` | Suchattribut registrieren. |
| `DELETE` | `/api/search-attributes/{name}` | Suchattribut löschen. |

Suchattributnamen und -typen gehören zum Namespace-Suchvertrag. Vermeiden Sie
Attribute mit hoher Kardinalität für Betriebsdashboards oder Metrikbezeichnungen.

### Dispatch-Summary-Autorität für Schedules {#schedule-dispatch-summary}

Der veröffentlichte native Server 3.10.0 ergänzt Schedule-Listeneinträge und Describe-Antworten um ein vollständiges `dispatch_summary` mit `version: 1`, `state`, `last_outcome` und `buffered_actions_count`. Ältere Produzenten lassen es weg; eine leere Liste belegt keine Unterstützung. Prüfen Sie das vollständige Feld, statt Unterstützung aus einer Version abzuleiten. Der [getaggte Schedule-Vertrag](https://github.com/durable-workflow/server/blob/3.10.0/docs/server-reference.md#schedules) definiert die genaue Form.

| Zustand | Letztes Ergebnis | Aktueller Pufferstand |
|---|---|---|
| `known` | Vollständig aufgezeichneter Dispatch | Ganzzahl von 0 bis 9007199254740991 |
| `never` | `null`, nur durch Neuanlage belegt | `0` |
| `unavailable` | `null`, einschließlich alter oder ungültiger gespeicherter Autorität | `null` |

Bekannte Ergebnisse sind `started`, `buffered`, `skipped` oder `failed`, mit vollständiger Ergebnis-ID, Aufzeichnungszeit, Begründung und zutreffenden Workflow-/Run-Identitäten. Der aktuelle Pufferstand ist separat: Nach späterem Leeren kann ein aufgezeichnetes buffered-Ergebnis mit Zählerstand 0 verbleiben. Der Ausführungsstatus des neuesten Workflows ist ebenfalls separat; ein Started-Dispatch kann auf einen später Failed-Workflow zeigen.

Jede Zusammenfassung ist auf 4096 serialisierte UTF-8-Bytes begrenzt. Kann ein Übergang den vollständigen Vertrag nicht speichern, wird unverfügbare Autorität gespeichert, ohne Begründungskürzung oder Änderung der Scheduling-Operation. Fehlende, null, unvollständige oder nicht unterstützte Daten sind keine v1-Autorität. Eine gültige unavailable-Zusammenfassung überschreibt alte Nachweise. Ein späteres Describe besitzt die gesamte Zusammenfassung einschließlich Fehlen oder null; mischen Sie sie nie feldweise mit einem älteren Listenergebnis. Schema-Upgrades rekonstruieren keine Autorität aus alten Arrays. Die begrenzte Listenseite benötigt keine Describe-Anfrage pro Zeile. Dies ist Produzentenverhalten; Waterlines veröffentlichter Consumer und sichtbare Aktualisierung werden separat qualifiziert.

### Filter und Fortsetzung für Zeitplanlisten {#schedule-list-filters}

`GET /api/schedules` liest den Namespace der Anfrage. Die [Prüfung des regulär veröffentlichten PHP Servers](https://github.com/durable-workflow/durable-workflow.github.io/issues/402#issuecomment-6370122227) bestätigt kombinierte Filter und Fortsetzung. Senden Sie folgende Abfrageparameter mit normaler URL-Kodierung:

| Parameter | Zulässiger Wert |
| --- | --- |
| `status` | `active` oder `paused`. |
| `workflow_type` | Nicht leerer Workflow-Typ mit höchstens 255 Zeichen. Nur Leerzeichen sind ungültig. |
| `query` | Nicht leerer Sichtbarkeitsausdruck mit höchstens 2048 Zeichen. |
| `page_size` | Ganzzahl von 1 bis 200, Standard 50. |
| `next_page_token` | Nicht leeres opakes Token mit höchstens 8192 Zeichen. |

Status, Workflow-Typ und Abfrageprädikate werden mit `AND` verknüpft. Eine Sichtbarkeitsabfrage für Zeitpläne unterstützt Gleichheitsprädikate mit `AND`, etwa `Region = "eu" AND TaskQueue = "orders"`. Die eingebauten Felder sind `ScheduleId`, `Status`, `WorkflowType`, `TaskQueue` und `Note`. Andere Felder müssen im Namespace der Anfrage registrierte Suchattribute sein, deren Literale zum jeweiligen Typ passen. Gleichheit bei einem Attribut vom Typ `keyword_list` prüft die Mitgliedschaft. Operatoren wie `OR`, `NOT`, `IN`, `LIKE` und Bereichsvergleiche werden nicht unterstützt und liefern `422`.

Die Antwort enthält `namespace`, `schedules`, `schedule_count` für diese Seite und `next_page_token`. Setzen Sie den Abruf nur fort, wenn ein Token zurückgegeben wird. Senden Sie es unverändert mit demselben Namespace, Status, Workflow-Typ und derselben Abfrage. Das Token ist an die geparste Filterauswahl gebunden. Die Seitennavigation liest veränderliche Daten statt eines Snapshots. Ein gelöschter Cursor oder einer, der nicht mehr den Filtern entspricht, erfordert einen neuen Durchlauf ohne Token.

| HTTP / Grund | Nächster Schritt |
| --- | --- |
| `422` / `unsupported_schedule_list_filter` | Entfernen Sie nicht unterstützte Parameternamen. |
| `422` / `validation_failed` | Korrigieren Sie die Validierungsfehler der Felder. |
| `422` / `unsupported_schedule_visibility_field` | Verwenden Sie ein eingebautes Feld oder ein registriertes Attribut dieses Namespace. |
| `422` / `unsupported_schedule_visibility_predicate` | Verwenden Sie Gleichheitsprädikate mit `AND`. |
| `400` / `malformed_schedule_page_token` | Verwenden Sie das zurückgegebene Token unverändert oder beginnen Sie ohne Token neu. |
| `403` / `schedule_page_token_namespace_mismatch` | Verwenden Sie den ursprünglichen Namespace oder beginnen Sie im gewünschten Namespace neu. |
| `409` / `schedule_page_token_filter_mismatch` | Beginnen Sie nach einer Filteränderung ohne Token neu. |
| `409` / `stale_schedule_page_token` | Beginnen Sie für die aktuelle Filterauswahl ohne Token neu. |

Die [CLI-Beispiele zum Filtern und seitenweisen Abrufen von Zeitplänen](/docs/polyglot/cli-reference#schedule-list-filters) verwenden denselben Vertrag. Eine Listenablehnung enthält das betroffene `field` und Validierungsdetails. Prüfen Sie vor einem erneuten Versuch den Grund.

## Systemoperationen {#system-operations}

Systemrouten benötigen die Admin-Rolle. Sie sind explizite Betriebsdurchläufe.
Verwenden Sie in Automatisierung bevorzugt Statusrouten vor Durchlaufrouten.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| `GET` | `/api/system/health` | Namespace-bezogenen Snapshot von Rollout-Sicherheit und Koordinationszustand unter `health` liefern. |
| `GET` | `/api/system/metrics` | Begrenzte JSON-Metriken liefern. |
| `GET` | `/api/system/operator-metrics` | Namespace-bezogenen Betriebsmetrik-Snapshot für Läufe, Tasks, Rückstau, Reparatur, Worker und strukturelle Grenzen liefern. |
| `GET` | `/api/system/repair` | Workflow-Reparaturrückstau untersuchen. |
| `POST` | `/api/system/repair/pass` | Einen Workflow-Reparaturdurchlauf ausführen. |
| `GET` | `/api/system/activity-timeouts` | Aktivitäts-Timeout-Rückstau untersuchen. |
| `POST` | `/api/system/activity-timeouts/pass` | Einen Durchlauf zur Aktivitäts-Timeout-Durchsetzung ausführen. |
| `GET` | `/api/system/retention` | Rückstau der Aufbewahrungsbereinigung untersuchen. |
| `POST` | `/api/system/retention/pass` | Einen Aufbewahrungsbereinigungsdurchlauf ausführen. |

Für die Aufbewahrung liest die Statusroute die aktuelle
Namespace-Richtlinie und liefert eine begrenzte Liste geeigneter Läufe.
Richtlinienänderungen betreffen auch bestehende geschlossene Historie.
Ein ungefilterter Durchlauf wählt abgelaufene Läufe. Explizite `run_ids`
zielen direkt auf geschlossene Läufe ohne begrenzten Altersfilter. Schutz
für unbegrenzte Aufbewahrung und archivierte Läufe gilt weiter. Prüfen Sie vor
Richtlinienänderung oder Bereinigung das [Aufbewahrungsverfahren und die Sicherungsschritte](./server.md#retention).

`/api/system/health` beantwortet am schnellsten, ob ein Namespace gesund genug
für weiteren Verkehr ist. Es liefert `{namespace, health}`. `health` enthält
kategorisierte Rollout-Sicherheitsprüfungen, den verschachtelten Snapshot
`health.operator_metrics` und die Zusammenfassung struktureller Grenzen der
Zustandsoberfläche.

`/api/system/operator-metrics` ist die Namespace-bezogene Ergänzung zu
`/api/cluster/info` für rohe Rückstauanzahlen, Alter kompatibilitätsblockierter
Arbeit, Worker-Flottendetails und weitere Metriken hinter der zusammengefassten
Zustandsoberfläche.

`/api/system/metrics` ist eine JSON-Betriebsoberfläche, kein
Prometheus-Scrape-Endpunkt. Metriknamen und Dimensionen sind durch die
Richtlinie des Servers für begrenztes Wachstum eingeschränkt.

## Fehlervertrag {#error-contract}

Fehlerantworten verwenden HTTP-Statuscodes und benannte maschinenlesbare Gründe.
Clients sollten nach `reason` oder verschachtelten Control-Plane-/Worker-Protokoll-Gründen
verzweigen, nicht nach Prosameldungen.

Häufige Statuscodes:

| Status | Bedeutung |
| --- | --- |
| `400` | Fehlender oder nicht unterstützter Protokoll-/Versions-Header, ungültige Abfrage oder nicht unterstützte Routenmethode. |
| `401` | Fehlende oder ungültige Authentifizierung. |
| `403` | Authentifiziertes Token besitzt die erforderliche Rolle nicht. |
| `404` | Namespace, Workflow, Lauf, Zeitplan, Worker oder Suchattribut nicht gefunden. |
| `409` | Duplikat oder Konflikt, etwa bereits gestarteter Workflow, ungültiges Laufziel oder wiederverwendeter [Befehlsschlüssel](#command-keys) (`request_id_conflict` oder `request_id_ambiguous`). |
| `422` | Validierung fehlgeschlagen; Antwort enthält Details je Feld. |
| `429` | Zulassungs- oder Task-Warteschlangenkapazität ist voll. |
| `503` | Anfrage erreichte einen Knoten ohne die erforderlichen Topologierollen. Gehostete Routen liefern `reason: "topology_role_unavailable"` mit `current_shape`, `current_process_class`, `current_roles`, `required_roles` und `missing_roles`. Derselbe Status mit `reason: "workflow_v2_blocked"`, `blocked_by` und `remediation` gilt für Workflow-Start/-Änderung, Zeitplanänderung, Brückenadapter und Worker-Protokoll, während Workflow-v2-Bootstrap blockiert ist. Zeitplan-Leserouten (`GET /api/schedules`, `GET /api/schedules/{scheduleId}`, `GET /api/schedules/{scheduleId}/history`) bleiben zur Inspektion während Wiederherstellung verfügbar. |
| `500` | Serverfehler. Nur als wiederholbar behandeln, wenn die Operation idempotent ist oder einen Idempotenzschlüssel hat. |

Validierungsantworten enthalten `reason: "validation_failed"` plus `errors`
oder `validation_errors`. Workflow-Befehlsantworten projizieren Validierungs-
und Operationsdetails zusätzlich in das verschachtelte Objekt `control_plane`.

## Siehe auch {#see-also}

- [Server-Leitfaden](/docs/polyglot/server)
- [Namespace, Authentifizierung und Worker-Registrierung](/docs/polyglot/namespace-auth-workers)
- [Worker-Protokoll](/docs/polyglot/worker-protocol)
- [Task-Warteschlangenzulassung](/docs/polyglot/task-queue-admission)
- [Externe Ausführung](/docs/polyglot/external-execution)
- [CLI-Befehlsreferenz](/docs/polyglot/cli-reference)
