---
sidebar_position: 21
title: Externer Payload-Speicher
description: Halten Sie große kodierte Payloads aus der Workflow-Historie heraus, mit der Speicherrichtlinie pro Namespace und dem authentifizierten Transport, die der Durable Workflow Server verwaltet, und sehen Sie, wie das Go-, PHP-, Python-, Rust- und TypeScript-SDK sie hochladen und abrufen.
tags:
  - payloads
  - storage
  - history
keywords:
  - externer Payload-Speicher
  - große Payloads
  - Payload-Auslagerung
  - Runtime-Transport für externe Payloads
  - Payload-Referenz
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Externer Payload-Speicher {#external-payload-storage}

Externer Payload-Speicher hält große kodierte Werte aus der Workflow-Historie
heraus. Wenn ein Namespace ihn einschaltet, lädt ein Client oder Worker einen
Wert oberhalb des Schwellenwerts des Namespace auf den Server hoch, und die
Historie hält an seiner Stelle eine kleine Referenz. Worker und Clients rufen
die Bytes über den Server wieder ab, wenn sie den Wert brauchen.

Der Server verwaltet den Speicher, seinen Ort, Integritätsprüfungen,
Aufbewahrung und Löschung. SDKs verwenden ihre normale Server-URL, ihren
Namespace und ihre Zugangsdaten; sie erhalten nie einen Speicherort oder
Zugangsdaten für den Speicher.

Auslagerung hebt keine Grenzen auf. Der Server begrenzt weiterhin die Größe
jedes Payloads, jede Anfrage und den Gesamtspeicher jedes Namespace, und die
Historie zählt weiterhin jede Referenz.

## Was der Server speichert und ablehnt {#what-the-server-stores-and-refuses}

### Die Namespace-Richtlinie {#namespace-policy}

Jeder Namespace hat eine Speicherrichtlinie: einen Treiber, ob sie aktiviert
ist, einen `threshold_bytes` und einen optionalen Ort. `GET /api/cluster/info`
meldet die Richtlinie des ausgewählten Namespace unter
`namespace.external_payload_storage`, mit einem `status`:

| Status | Bedeutung |
| --- | --- |
| `unconfigured` | Der Namespace hat keine Richtlinie. Jeder Wert bleibt inline. |
| `disabled` | Die Richtlinie existiert, ist aber ausgeschaltet. Bestehende Referenzen bleiben lesbar. |
| `available` | Neue Werte oberhalb des Schwellenwerts können per Referenz gespeichert werden. |
| `driver_unavailable` | Die Richtlinie nennt einen Treiber, den dieser Server nicht verwenden kann. |

Der Server speichert externe Payloads mit dem Treiber `local` in einem
Dateisystemverzeichnis. Eine Richtlinie, die einen anderen Treiber nennt, wird
mit `422 development_external_storage_driver_unqualified` abgelehnt. Jeder
Server-Prozess, der den Namespace bedient, muss das Verzeichnis erreichen,
sodass eine Bereitstellung mit mehreren Knoten gemeinsamen Speicher braucht,
der unter demselben Pfad eingehängt ist.

Ein kodierter Wert, dessen Größe **größer als** `threshold_bytes` ist, geht in
den Speicher; ein Wert auf oder unter dem Schwellenwert bleibt inline. Ohne
Schwellenwert verwendet der Server sein Payload-Limit. SDKs können auch einen
kleineren Wert per Referenz speichern, wenn die Anfrage sonst das
Anfragelimit des Servers überschreiten würde.

### Die Referenz {#the-reference}

Ein gespeicherter Wert wird durch einen Referenz-Umschlag ersetzt:

```json
{
  "codec": "avro",
  "external_payload": {
    "schema": "durable-workflow.v2.runtime-external-payload-reference.v1",
    "reference_id": "ep_01JFXQ5V8M3TQ2N6Z4R7B9C1DE",
    "codec": "avro",
    "size_bytes": 4194304,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

Die Referenz enthält keinen Ort. Die Bytes sind die UTF-8-Bytes des
base64-`blob`-Strings des Avro-Umschlags, und `size_bytes` und `sha256`
decken genau diese Bytes ab. Der Server lehnt einen anbieterspezifischen
`external_storage`-Umschlag oder eine Speicher-URI in jedem Payload-Feld ab.

### Hochladen und Abrufen {#upload-and-fetch}

`POST /api/external-payloads/v1` lädt Bytes hoch, und
`GET /api/external-payloads/v1/{referenceId}` ruft sie ab. Beide verlangen
Worker-, Operator- oder Admin-Zugangsdaten und `X-Namespace` sowie die Header
`X-Durable-Workflow-Payload-Codec`, `X-Durable-Workflow-Payload-Size` und
`X-Durable-Workflow-Payload-SHA256`. Der Server:

- prüft die angegebene Größe gegen sein Maximum, standardmäßig 64 MiB
  (`DW_EXTERNAL_PAYLOAD_MAX_BYTES`), bevor er den Body liest;
- verifiziert die beobachtete Größe und SHA-256, bevor er eine Referenz
  festschreibt, und gibt für dieselben Bytes im selben Namespace dieselbe
  Referenz zurück;
- bindet jede Abfrage an den authentifizierten Namespace, sodass eine Referenz
  aus einem anderen Namespace nicht gefunden und ihre Existenz nicht
  offengelegt wird;
- verifiziert die gespeicherten Bytes erneut, bevor er sie zurückgibt;
- lässt einen Upload ablaufen, wenn kein Workflow-Zustand ihn innerhalb des
  Fensters für verwaiste Uploads beansprucht, standardmäßig 3.600 Sekunden
  (`DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY`). Die erste akzeptierte Anfrage, die die
  Referenz speichert, beansprucht sie, und eine beanspruchte Referenz lebt so
  lange wie der Workflow-Zustand, der sie hält;
- wendet Byte- und Objektkontingente des Namespace an, wenn sie konfiguriert
  sind.

Der Besitz einer Referenz-ID allein gewährt keinen Zugriff, und es gibt keine
Löschroute für Clients.

| Status | Grund | Was zu tun ist |
| --- | --- | --- |
| `401`, `403` | `external_payload_unauthorized` | Korrigieren Sie Zugangsdaten, Rolle oder Namespace. |
| `404` | `external_payload_not_found`, `namespace_not_found` | Stellen Sie das Objekt wieder her oder korrigieren Sie die Referenz oder den Namespace. Dekodieren Sie einen fehlenden Wert nie als `null`. |
| `409`, `422` | `external_payload_integrity_mismatch`, `external_payload_completion_conflict` und andere Referenzgründe | Korrigieren Sie die angegebene Größe, den Hash oder den Codec. Wiederholen Sie einen Abschluss nicht mit einer erfundenen Task-Identität. |
| `410` | `external_payload_expired` | Der Upload wurde nicht rechtzeitig beansprucht. Laden Sie ihn erneut hoch. |
| `413` | `external_payload_oversized` | Verkleinern Sie den kodierten Wert. |
| `415` | `external_payload_unsupported` | Senden Sie `application/octet-stream` und den Codec `avro`. |
| `424` | `external_payload_storage_access_denied` | Der Speicher hat den eigenen Zugriff des Servers verweigert. Geben Sie dem Benutzer des Servers Lese- und Schreibzugriff auf das Verzeichnis; früheres Wiederholen hilft nicht. |
| `429` | `external_payload_namespace_bytes_exhausted`, `external_payload_namespace_objects_exhausted`, `external_payload_completion_budget_exhausted` | Geben Sie Kapazität frei und wiederholen Sie dann innerhalb des Budgets des ursprünglichen Vorgangs. |
| `503` | `external_payload_unavailable`, `external_payload_namespace_quota_unavailable`, `storage_pressure`, `storage_admission_unavailable` | Stellen Sie den Speicher wieder her oder warten Sie auf die Speicherzulassung und wiederholen Sie dann. |

Der vollständige Vertrag, Version 2, ist als
[`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml)
veröffentlicht. Ein ausgearbeitetes Hochladen und Abrufen mit `curl` zeigt
[Runtime-Transport für externe Payloads](../polyglot/server-api-reference.md#runtime-external-payload-transport).

### Wo Referenzen erscheinen {#where-references-appear}

Payloads von Workflows, Aktivitäten, Kind-Workflows, Signalen, Queries,
Updates, Seiteneffekten, Zeitplänen, Streams und Ergebnissen können alle
Referenzen enthalten. Eine Workflow-Beschreibung behält den vollständigen
`input_envelope` und `output_envelope`, aber ihr dekodierter `input` oder
`output` ist `null` für einen Wert, der zu groß zum Anzeigen ist;
`payload_previews.input_omitted` und `output_omitted` unterscheiden das von
einem echten `null`. Lesen Sie den vollständigen Wert über ein SDK oder die
Abrufroute.

## Einen Namespace konfigurieren {#configuring-a-namespace}

Ein Admin schaltet den Speicher für einen Namespace mit
`PUT /api/namespaces/{namespace}/external-storage` oder der CLI ein. Dieses
Beispiel speichert Werte über 256 KiB in einem eingehängten Verzeichnis:

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=262144
dw storage:test --namespace=billing --json
```

Ohne `--uri` verwendet der Server `storage/app/external-payloads/<namespace>`
unter seinem Arbeitsverzeichnis. `dw storage:test` schreibt, liest, verifiziert
und löscht einen kleinen und einen großen Test-Payload über die Richtlinie und
meldet den Schritt, der fehlgeschlagen ist. Es prüft den Speicherpfad, nicht die
Workflow-Ausführung jedes SDK und keine Wiederherstellung aus einem Backup.
Außerdem testet es nur den Knoten, der antwortet, und ist daher auch dann
erfolgreich, wenn sich Ihre Knoten kein Volume teilen. Siehe [Mehrere
Server](../deployment.md#small-clustered-deployments).

Das Ausschalten der Richtlinie hält bestehende Referenzen lesbar. Zeigt sie auf
ein neues Verzeichnis, gehen neue Objekte dorthin, während bestehende Objekte
in dem Verzeichnis bleiben, in das sie geschrieben wurden; halten Sie jedes
Verzeichnis, das noch Objekte enthält, eingehängt, bis diese Objekte
freigegeben sind. Ein fehlendes Verzeichnis antwortet mit
`external_payload_storage_binding_unavailable`. Siehe
[Namespace und Speicher](../polyglot/server-api-reference.md#namespace-and-storage)
und die [CLI-Befehle für Namespace und Speicher](../polyglot/cli-reference.md#namespace-set-storage-driver).

## Aus einem SDK verwenden {#use-it-from-an-sdk}

Workflow- und Aktivitätscode sieht nie eine Referenz: Ein SDK ruft die Bytes ab
und verifiziert sie, bevor es den Wert dekodiert. Die SDKs unterscheiden sich
darin, wann sie hochladen.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payloads

import (
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
)

func newClient(endpoint, token string) (*client.Client, error) {
	return client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
}

func newWorker(registry *worker.Registry, endpoint, token string) *worker.Worker {
	return worker.New(registry, worker.Config{
		Endpoint:             endpoint,
		Token:                token,
		TaskQueue:            "billing",
		OffloadLargePayloads: true,
	})
}
```

Go-Worker und `Handle.Result` rufen Referenzen immer ab. Das Hochladen muss
aktiviert werden: `client.Config.OffloadLargePayloads` speichert große Start-,
Signal-, Query- und Update-Eingaben, und `worker.Config.OffloadLargePayloads`
speichert große Aktivitäts- und Workflow-Ergebnisse (und ab 1.8.0 auf Native
3.58.0 oder neuer auch Update- und Seiteneffekt-Ergebnisse). Ohne diese Option
lädt ein Client eine Eingabe nur hoch, wenn Sie `Offload` auf einem
vorbereiteten Signal oder Update aufrufen. Siehe [Externer
Payload-Speicher](https://go.durable-workflow.com/sdk/client/#Config) in der
Go-Dokumentation.

</TabItem>
<TabItem value="php" label="PHP">

Der PHP-`Client` und der PHP-`Worker` laden automatisch hoch und rufen
automatisch ab, wann immer der Speicher des Namespace `available` ist; es gibt
nichts zu konfigurieren. Sie lesen die Richtlinie aus `GET /api/cluster/info`,
laden Werte oberhalb des Schwellenwerts oder solche, die nötig sind, damit eine
Anfrage passt, hoch und halten Worker-Uploads innerhalb der Lease des Tasks.

</TabItem>
<TabItem value="python" label="Python">

Der Python-`Client` und der Python-`Worker` laden automatisch hoch und rufen
automatisch ab, wann immer der Speicher des Namespace `available` ist; es gibt
nichts zu konfigurieren. Die `ExternalStorageDriver`-Helfer im Paket schreiben
in Speicher, den die Anwendung verwaltet, und der Server lehnt die Umschläge
ab, die sie erzeugen. Siehe
[Externer Payload-Speicher](https://python.durable-workflow.com/guides/values/#large-values) in
der Dokumentation des Python SDK.

</TabItem>
<TabItem value="rust" label="Rust">

Der Rust-`Client` und der Rust-`Worker` laden automatisch hoch und rufen
automatisch ab, wann immer der Speicher des Namespace `available` ist; es gibt
nichts zu konfigurieren. Sie aktualisieren die ermittelte Richtlinie
regelmäßig und halten Worker-Uploads innerhalb der Lease des Tasks.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="payload-offload.ts"
import { Client } from '@durable-workflow/sdk/client';
import { Worker } from '@durable-workflow/sdk/worker';

export const client = new Client({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_OPERATOR_TOKEN,
  externalPayloads: { offload: true },
});

export const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_WORKER_TOKEN,
  taskQueue: 'billing',
  externalPayloads: { offload: true },
});
```

TypeScript-Clients und -Worker rufen Referenzen immer ab. Das Hochladen muss
aktiviert werden: `externalPayloads: { offload: true }` folgt dem
Schwellenwert des Namespace, und `thresholdBytes` setzt einen niedrigeren. Eine
Anfrage, die nicht gesendet werden kann, wird mit `external_payload_oversized`,
`payload_too_large` oder `external_payload_unavailable` abgelehnt; sie fällt
nie auf inline zurück.

</TabItem>
</Tabs>

Elemente von [Workflow-Streams](../polyglot/workflow-streams.md) verhalten sich
anders: Das Python-SDK löst ihre Referenzen mit seinem konfigurierten
Speichertreiber auf, während das Go-, PHP- und Rust-SDK sie als opake
Referenzen zurückgeben.

## Einen Schwellenwert wählen {#choose-a-threshold}

Der Schwellenwert gilt für kodierte Bytes, nicht für die Größe der
ursprünglichen Datei oder des JSON. Lassen Sie Spielraum unter den Payload- und
Anfragelimits des Servers, und lesen Sie die Limits, die SDKs verwenden, aus
`limits.max_payload_bytes` im ermittelten Transport. Ein sehr niedriger
Schwellenwert fügt für kleine Werte einen Upload und ein gespeichertes Objekt
hinzu. Siehe [Strukturelle Grenzen](../constraints/structural-limits.md#payload-size).

## Vertrauensgrenze beim Dekodieren {#decode-trust-boundary}

Speicherung und Dekodierung sind getrennt. Der Server hält kodierte Bytes, aber
jeder Worker, Client oder jedes Export-Werkzeug, das sie dekodiert, sieht die
Anwendungswerte. Hashes und Größen belegen Integrität, nicht Vertraulichkeit.
Um Werte außerhalb Ihrer Worker unlesbar zu halten, verwenden Sie
[Payload-Schutz](../polyglot/payload-protection.md), der den Wert verschlüsselt,
bevor er hochgeladen wird.

## Replay, Aufbewahrung und Bereinigung {#replay-retention-and-cleanup}

- **Replay.** Ein Worker dekodiert einen gespeicherten Wert erst, nachdem er
  die Bytes abgerufen und verifiziert hat. Ein fehlendes oder verändertes
  Objekt lässt den Task fehlschlagen; es wird nie durch `null` ersetzt.
- **Aufbewahrung.** Workflow-Historie, Zeitpläne, Updates, Stream-Elemente und
  Aktivitätszustand besitzen ihre Referenzen. Wenn die Aufbewahrung einen Lauf
  bereinigt, gibt der Server seine Referenzen frei und löscht ein Objekt,
  sobald nichts in irgendeinem Namespace es mehr hält. Die Löschung läuft nach
  dem Festschreiben der Bereinigung, sodass ein Speicherfehler die Löschung für
  einen späteren Durchlauf offen lässt.
  `GET /api/system/external-payload-cleanup` meldet den Rückstand, und
  `POST /api/system/external-payload-cleanup/pass` führt einen Durchlauf aus.
- **Caches.** SDK-Caches abgerufener Bytes sind begrenzt. Das Verdrängen eines
  Cache-Eintrags löscht das Objekt nie.
- **Historienexport.** Ein Export behält Referenzen, keine Bytes, sodass seine
  Prüfsumme nicht belegt, dass die Objekte noch existieren.
  `dw workflow:history-archive` kopiert jedes referenzierte Objekt unter einer
  Backup-Sperre in ein
  [eigenständiges, verifiziertes Archiv](../polyglot/cli-reference.md#workflow-history-archive).
  Siehe [Aufbewahrung und Archivierung](../retention.md#export-before-pruning).
- **Redrive.** [Redrive](../failures-and-recovery.md#redrive) lehnt einen Lauf
  ab, dessen wiederverwendete Ergebnisse oder Eingabe im externen Speicher
  liegen.
- **Backups.** Ein Wiederherstellungspunkt braucht die Datenbank und jedes
  Speicherverzeichnis zusammen.

## Siehe auch {#see-also}

- [Daten übergeben](../defining-workflows/passing-data.md)
- [Strukturelle Grenzen: Payload-Größe](../constraints/structural-limits.md#payload-size)
- [Server-API: Runtime-Transport für externe Payloads](../polyglot/server-api-reference.md#runtime-external-payload-transport)
- [Payload-Schutz](../polyglot/payload-protection.md)
