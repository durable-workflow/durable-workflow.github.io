---
sidebar_position: 13.5
title: Checkliste für mehrere Knoten
description: Was Sie prüfen sollten, bevor Sie mehr als einen Knoten des Durable Workflow Server betreiben, darunter das gemeinsame Payload-Volume, der Zeitplandurchsatz und Grenzen pro Knoten.
tags:
  - server
  - deployment
  - operations
---

# Checkliste für mehrere Knoten {#multi-node-checklist}

Lesen Sie diese Seite, bevor Sie einen zweiten Server-Knoten betreiben. Mit
mehreren Knoten bleibt die API erreichbar, wenn ein Knoten stoppt. Zeitpläne
starten dadurch nicht schneller, und die Knoten brauchen ein gemeinsames
Payload-Volume, das jeder von ihnen erreicht.

Wenn ein Knoten Ihren Bedarf deckt, bleiben Sie bei der
[Einrichtung mit einem Knoten](./deployment.md#single-node-production).

## Bevor Sie einen Knoten hinzufügen {#before-you-add-a-node}

| Prüfpunkt | Wenn Sie ihn auslassen | Referenz |
| --- | --- | --- |
| Alle Knoten verwenden dieselbe externe MySQL- oder PostgreSQL-Datenbank. | SQLite bedient nur einen Knoten. | [Kleine Cluster](./deployment.md#small-clustered-deployments) |
| Jeder Knoten hängt dasselbe Volume unter `/app/storage` ein. | Ein Knoten kann externe Payloads nicht lesen, die ein anderer Knoten gespeichert hat. | [Volume prüfen](#check-the-payload-volume) |
| Jeder Knoten hat denselben `DW_AUTH_TOKEN`, dieselben Rollen-Tokens und denselben `DW_SERVER_KEY`. | Ein Token funktioniert auf einem Knoten und schlägt auf einem anderen fehl. Bei unterschiedlichen Serverschlüsseln lehnt ein Knoten das Seitentoken ab, das ein anderer Knoten für eine Liste von Zeitplänen ausgegeben hat. | [Tokens](./polyglot/server-config-reference.md#authentication), [Serverschlüssel](./polyglot/server-config-reference.md#server-identity-and-mode) |
| Jeder Knoten hat seine eigene `DW_SERVER_ID`. Standardmäßig ist das der Hostname. | Sie können nicht erkennen, welcher Knoten geantwortet hat. | [Serverkonfiguration](./polyglot/server-config-reference.md#server-identity-and-mode) |
| Die Datenbank erlaubt vier Verbindungen pro Knoten, auch für Knoten, die sich während eines Upgrades überlappen. | Knoten können sich während eines Upgrades nicht verbinden. | [Verbindungsbudgets](./deployment.md#sql-connection-budgets) |
| Der Load Balancer prüft `GET /api/ready` und lässt Long Polls zu. Sticky Sessions braucht er nicht. | Datenverkehr erreicht einen Knoten, der seine Datenbank verloren hat, oder wartende Polls werden abgebrochen. | [Poll-Timeouts](./deployment.md#worker-long-poll-timeout-budgets) |
| Sie haben einen Plan für Releases, die das Datenbankschema ändern. | Solche Upgrades stoppen jeden Knoten; zusätzliche Knoten vermeiden die Ausfallzeit also nicht. | [Rollierende Upgrades](./rolling-upgrades.md) |

## Das Payload-Volume prüfen {#check-the-payload-volume}

Der Server speichert
[externe Payloads](./features/external-payload-storage.md) als Dateien, und
`local` ist sein einziger Speichertreiber. Worker können über den Load Balancer
jeden Knoten erreichen, daher muss jeder Knoten dieselben Dateien sehen. Wenn
Ihre Plattform kein Volume zwischen Knoten teilen kann, betreiben Sie nur einen
Knoten.

`dw storage:test` prüft das nicht. Der Befehl testet nur den Knoten, der
antwortet, und ist daher auf jedem Knoten erfolgreich, selbst wenn jeder sein
eigenes Volume hat. Schreiben Sie auf einem Knoten eine Datei und suchen Sie
sie auf jedem der anderen:

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

Wenn der zweite Befehl meldet, dass es die Datei nicht gibt, teilen sich die
Knoten kein Volume. Wenn die Speicherrichtlinie eines Namespace mit `--uri` ein
anderes Verzeichnis nennt, prüfen Sie auch dieses Verzeichnis.

Ohne gemeinsames Volume lässt sich ein Payload, den ein Knoten gespeichert hat,
nicht über einen anderen abrufen. Der andere Knoten antwortet mit `404` und
`external_payload_not_found` oder mit `409` und
`external_payload_storage_binding_unavailable`.

Unter Kubernetes verweigert das
[Helm-Chart](./deployment.md#helm-chart-for-kubernetes) mehr als ein Replikat,
bis Sie `native.storage.existingClaim` setzen. Der Claim muss den Zugriff
`ReadWriteMany` erlauben.

## Was mehr Knoten nicht beschleunigen {#what-more-nodes-dont-speed-up}

**Zeitpläne.** Jeder Knoten sucht nach fälligen Zeitplänen, aber immer nur ein
Knoten zur selben Zeit kann sie starten. In unserem Test mit Server 3.73.0 und
PostgreSQL 17 startete ein Knoten etwa 90 Zeitpläne pro Sekunde, drei Knoten
zusammen etwa 54. Jeder Zeitplan startete weiterhin einmal pro Vorkommen. Wenn
viele Zeitpläne im selben Moment fällig sind, verteilen Sie ihre Zeiten. Siehe
[Durchlaufgröße und Lastspitzen](./features/schedules.md#pass-size-and-bursts).

**Timer.** Jeder Knoten bearbeitet Timer und Zeitpläne in derselben Schleife.
Während ein Knoten viele fällige Zeitpläne abarbeitet, warten die Timer, die er
auslösen würde.

**Einen Worker wecken.** Ein Worker, der an dem Knoten pollt, an dem neue
Arbeit eintrifft, erhält sie sofort. Auf jedem anderen Knoten findet der Poll
die Arbeit beim nächsten Lesen der Datenbank, normalerweise innerhalb von
250 ms.

## Was jeder Knoten für sich zählt {#what-each-node-counts-for-itself}

Diese Grenzen werden nicht geteilt, daher wächst die Summe für den Cluster mit
der Anzahl der Knoten:

- **Wartende Polls.** `DW_WORKER_LONG_POLL_MAX_CONCURRENT` und
  `DW_QUERY_TASK_POLL_MAX_CONCURRENT` begrenzen einen Knoten.
- **Fehlgeschlagene Anmeldungen.** Jeder Knoten zählt die Fehlschläge von einer
  Client-Adresse und antwortet nach 30 in einer Minute mit `429`.
  `DW_AUTH_FAILURE_LIMIT` ändert die Anzahl. Hinter einem Load Balancer setzen
  Sie `DW_TRUSTED_PROXIES` auf dessen Adresse. Andernfalls teilen sich alle
  Clients einen Zähler, weil der Knoten nur den Load Balancer sieht.

## Was der gesamte Server teilt {#what-the-whole-server-shares}

Eine Workflow-ID gehört auf dem gesamten Server zu einem Namespace, egal wie
viele Knoten Sie betreiben. Wenn bereits ein anderer Namespace die ID
verwendet, wird der Start mit `workflow_id_reserved_in_namespace` abgelehnt.
Wenn sich mehrere Teams einen Server teilen, geben Sie ihren IDs
unterschiedliche Präfixe. Siehe
[Eine vom Aufrufer vergebene ID wählen](./defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id).

## Siehe auch {#see-also}

- [Kleine Clusterbereitstellungen](./deployment.md#small-clustered-deployments)
- [Ermitteln, was ein Server unterstützt](./polyglot/discover-server-support.md)
- [Überwachung](./monitoring.md)
