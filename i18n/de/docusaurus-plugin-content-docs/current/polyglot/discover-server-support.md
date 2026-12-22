---
sidebar_position: 13
title: Ermitteln, was ein Server unterstützt
description: Fragen Sie einen laufenden Durable Workflow Server, was er unterstützt, und lesen Sie die Registrierungsantwort, statt Versionsnummern zu vergleichen.
tags:
  - server
  - agents
  - compatibility
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Ermitteln, was ein Server unterstützt {#discover-what-a-server-supports}

Wenn Ihr Werkzeug, Skript oder Agent wissen muss, ob ein Server etwas
unterstützt, fragen Sie den Server. Leiten Sie es nicht aus den
Versionstabellen in dieser Dokumentation ab. Sie sagen Ihnen, welches Release
Sie installieren sollten. Sie können Ihnen nicht sagen, welches Release läuft
oder wie dessen Namespace eingerichtet ist.

Es gibt zwei Antworten, die Sie lesen können:

1. `GET /api/cluster/info` sagt, was der Server anbietet.
2. Die Antwort auf die Registrierung eines Workers sagt, was dieser Worker
   verwenden kann.

## Den Server fragen {#ask-the-server}

Jedes Token der Rollen Worker, Viewer, Operator oder Admin kann
`GET /api/cluster/info` lesen:

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/cluster/info" \
  -H "Authorization: Bearer $DURABLE_WORKFLOW_AUTH_TOKEN" \
  -H "X-Namespace: default" \
  | jq '{
    control_plane: .control_plane.version,
    worker_protocol: .worker_protocol.version,
    signal_with_start: .capabilities.signal_with_start,
    timeout_cleanup: .worker_protocol.server_capabilities.timeout_cleanup,
    payload_storage: .namespace.external_payload_storage.status,
    max_payload_bytes: .limits.max_payload_bytes
  }'
```

Ein Server 3.73.0 antwortet:

```json
{
  "control_plane": "2",
  "worker_protocol": "1.20",
  "signal_with_start": true,
  "timeout_cleanup": {
    "supported": true,
    "version": 1
  },
  "payload_storage": "available",
  "max_payload_bytes": 2097152
}
```

`dw server:info --output=json` gibt dasselbe Dokument aus.

| Frage | Wo Sie nachsehen |
| --- | --- |
| Kann ich die API aufrufen? | `control_plane.version` |
| Welches Worker-Protokoll spricht er? | `worker_protocol.version` |
| Hat er eine Client- oder Operator-Funktion? | `capabilities` |
| Hat er eine Workflow- oder Worker-Funktion? | `worker_protocol.server_capabilities` |
| Existiert mein Namespace, und kann er große Payloads speichern? | `namespace` |
| Wie groß darf eine Anfrage sein? | `limits` |

## Anhand der Antwort entscheiden {#decide-from-the-answer}

- **Behandeln Sie einen fehlenden Eintrag oder `false` als nicht unterstützt.**
  Ein älterer Server lässt Funktionen weg, die er nicht kennt.
- **Rechnen Sie mit mehr als einer Form.** Ein Eintrag kann `true`, ein Objekt
  mit `"supported": true`, eine Liste oder eine Versionsnummer sein.
- **Entscheiden Sie nicht anhand der Release-Nummer.** `version` sagt, welcher
  Build läuft. `supported_sdk_versions` listet die SDK-Releases auf, die der
  Server erwartet, aber die Protokollversionen entscheiden, ob sich ein Client
  verbinden kann.
- **Fragen Sie nach einem Upgrade erneut.** Während Knoten ausgetauscht werden,
  können zwei Antworten von verschiedenen Releases stammen. `server_id` und
  `version` sagen, welcher Knoten geantwortet hat.

Diese Prüfung bricht ab, bevor sie eine Funktion verwendet, die dem Server
fehlt:

<Tabs groupId="sdk">
<TabItem value="go" label="Go">

```go
info, err := c.ClusterInfo(context.Background())
if err != nil {
	log.Fatal(err)
}
if !info.HasCapability("signal_with_start") {
	log.Fatal("this Server has no signal-with-start")
}
```

`ClusterInfo` benötigt das Go SDK 1.21.0 oder neuer.

</TabItem>
<TabItem value="php" label="PHP">

```php
$info = $client->clusterInfo();
if (! ($info->capabilities['signal_with_start'] ?? false)) {
    throw new RuntimeException('This Server has no signal-with-start.');
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
info = await client.get_cluster_info()
if info["capabilities"].get("signal_with_start") is not True:
    raise SystemExit("This Server has no signal-with-start.")
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
let info = client.cluster_info().await?;
if info["capabilities"]["signal_with_start"] != true {
    return Err("this Server has no signal-with-start".into());
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```typescript
const response = await fetch(`${process.env.DURABLE_WORKFLOW_SERVER_URL}/api/cluster/info`, {
  headers: {
    Authorization: `Bearer ${process.env.DURABLE_WORKFLOW_AUTH_TOKEN}`,
    'X-Namespace': 'default',
  },
});
if (!response.ok) throw new Error(`Discovery failed with ${response.status}`);
const info = (await response.json()) as { capabilities: Record<string, unknown> };
if (info.capabilities.signal_with_start !== true) {
  throw new Error('This Server has no signal-with-start.');
}
```

Der TypeScript-Client hat keine Methode zur Ermittlung, daher ruft dieses
Beispiel die API auf.

</TabItem>
</Tabs>

## Die Registrierungsantwort lesen {#read-the-registration-reply}

Wenn Sie einen SDK-Worker verwenden, übernimmt das SDK dies für Sie. Lesen Sie
diesen Abschnitt, wenn Sie einen eigenen Worker schreiben.

Ein Worker registriert sich mit `POST /api/worker/register`. Die Antwort hat
eigene `server_capabilities`, die auflisten, was diese Registrierung verwenden
kann. Verlassen Sie sich von da an auf diese Liste, denn sie kann kürzer sein
als die in `/api/cluster/info`. Server 3.73.0 führt zum Beispiel
`workflow_task_turns` in `/api/cluster/info` auf, lässt es aber in der Antwort
an einen Worker weg, der sich mit Protokoll `1.20` registriert.

[Fähigkeiten erkennen](./worker-protocol.md#capability-discovery) beschreibt,
wie ein Worker mehr anfordert und wie spätere Antworten die Liste auf einen
Digest verkürzen.

## Wenn der Server ablehnt {#if-the-server-refuses}

Eine Versionsabweichung ist ein `400`, das die zu verwendende Version nennt:

| `reason` | Bedeutung |
| --- | --- |
| `missing_control_plane_version` | Senden Sie `X-Durable-Workflow-Control-Plane-Version` mit der Version aus `supported_version`. |
| `unsupported_control_plane_version` | Der Server spricht die Version nicht, die Sie gesendet haben. |
| `unsupported_protocol_version` | Der Worker hat eine Protokollversion angefordert, die der Server nicht akzeptiert. |

Das Feld `remediation` sagt, was zu ändern ist. Wiederholen Sie nicht dieselbe
Anfrage.

## Wann Sie die Versionstabellen verwenden {#when-to-use-the-version-tables}

Der Server kann Ihnen nicht sagen, was Ihr SDK kann. Verwenden Sie die
[Fähigkeitsübersicht](../capabilities.md), um ein SDK-Release zu wählen, und
[Versionskompatibilität](../compatibility.md), um ein Upgrade zu planen. Sobald
ein Server läuft, ist seine eigene Antwort maßgeblich.

## Siehe auch {#see-also}

- [Server-API-Referenz](./server-api-reference.md#discovery-and-health)
- [Arbeitszyklus für Agenten](../agent-operating-loop.md)
- [Checkliste für mehrere Knoten](../multi-node-checklist.md)
