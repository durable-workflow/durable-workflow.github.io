---
title: Aufbewahrung und Archivierung
description: Wie der Durable Workflow Server die Historie geschlossener Läufe unter der Namespace-Aufbewahrung bereinigt, wie Sie Läufe durch Archivieren schützen und wie Sie vollständige Historien exportieren, bevor sie bereinigt werden.
tags:
  - retention
  - history
  - operations
keywords:
  - Historienaufbewahrung
  - Workflows bereinigen
  - Workflow-Läufe archivieren
  - Historienexport
  - Aufbewahrungsdurchlauf
---

# Aufbewahrung und Archivierung {#retention-and-archive}

Der Server behält die Historie jedes Laufs in seiner Datenbank, bis die
Aufbewahrungsrichtlinie des Namespace sie bereinigt. Drei Werkzeuge
entscheiden, wie lange Historie lebt:

1. **Aufbewahrung** bereinigt die Details geschlossener Läufe, die älter als
   die Aufbewahrungsdauer des Namespace sind.
2. **Archivierung** markiert geschlossene Läufe, die die Aufbewahrung nie
   bereinigen darf.
3. **Export** kopiert die Historie eines Laufs aus dem Server heraus, für einen
   Nachweis, der die Datenbank überdauert.

## Was der Server bereinigt {#what-the-server-prunes}

Jeder Namespace hat einen Aufbewahrungsmodus:

| Modus | Wirkung |
| --- | --- |
| `bounded`, mit `retention_days` von 1 bis 365 | Geschlossene Läufe, die älter als der Stichtag sind, können bereinigt werden. Neue Namespaces verwenden `DW_HISTORY_RETENTION_DAYS`, standardmäßig 30. |
| `forever` | Die Aufbewahrung bereinigt im Namespace nichts. |

Der Wartungsdurchlauf des Servers bereinigt berechtigte Läufe jede Minute, die
ältesten zuerst, bis zu 1.000 Läufe pro Namespace und Minute. Ein Lauf, der
genau zum Stichtag geschlossen wurde, ist noch nicht berechtigt. Der Durchlauf
pausiert, während der Server unter Speicherdruck neue Arbeit ablehnt.

Die Bereinigung entfernt die Details eines Laufs in einer Transaktion: seine
Historienereignisse, Tasks, Aktivitätsausführungen und -versuche, Befehle,
Updates, Signale, Nachrichten, Timer, Memos, Suchattribute, Verknüpfungen,
Fehler und die Laufzusammenfassung. Sie behält die Zeilen von Lauf und
Instanz, markiert mit `details_pruned_at`, mit dem Endstatus des Laufs und
seiner Wurzeleingabe und -ausgabe. Sobald die Zusammenfassung entfernt ist,
erscheint der Lauf nicht mehr in Workflow-Listen. Der Server gibt außerdem die
Referenzen des Laufs auf
[externe Payloads](./features/external-payload-storage.md#replay-retention-and-cleanup)
frei und löscht ein Objekt, sobald nichts anderes es mehr hält.

Ein Durchlauf überspringt einen Lauf und meldet den Grund:

| Grund | Bedeutung |
| --- | --- |
| `namespace_retention_forever` | Der Namespace behält Historie für immer. |
| `run_not_terminal` | Der Lauf ist noch offen. |
| `run_archived` | Der Lauf ist archiviert. |
| `detached_activity_still_open` | Eine aufgegebene Aktivität des Laufs läuft noch. |
| `external_payload_cleanup_unavailable`, `external_payload_storage_binding_unavailable` | Der Server kann eine der Referenzen des Laufs auf externe Payloads nicht auflösen. |
| `run_not_found` | Im Namespace existiert kein solcher Lauf. |

## Aufbewahrung ändern {#change-retention}

```bash
dw namespace:update orders-prod --retention=90
```

Die Änderung gilt sofort, **auch für Läufe, die schon geschlossen sind**. Wenn
Sie die Dauer verkürzen, können ältere Läufe eine Minute später weg sein. Wenn
Sie sie verlängern, kommen gelöschte Läufe nicht zurück.

Um alles zu behalten, nehmen Sie im folgenden Plan `--retention-mode=forever` statt `--retention=7`.

### Die Wirkung vorher ansehen {#preview-and-apply-a-retention-change}

Fordern Sie einen Plan an, bevor Sie die Dauer verkürzen. Er ändert nichts:

```bash
dw namespace:retention-plan orders-prod --retention=7 --json > plan.json
```

| In der Antwort | Bedeutung |
| --- | --- |
| `retroactive` | `true`, wenn die neue Dauer kürzer ist. Dann können auch Läufe gelöscht werden, die schon geschlossen sind |
| `changes.newly_eligible` | Wie viele es sind, mit bis zu fünf Beispielen |
| `exclusions` | Was trotzdem bleibt, zum Beispiel archivierte und offene Läufe |
| `policy_revision`, `plan_revision` | Diese Werte brauchen Sie für den nächsten Schritt |

Eine Zahl mit `complete: false` ist ein Mindestwert, weil der Server aufgehört
hat zu zählen.

Wenden Sie dann genau diesen Plan an. Die beiden Revisionen stehen in der Datei:

```bash
dw namespace:retention-apply orders-prod --plan-file=plan.json --confirm-retroactive-pruning
```

| Abgelehnt mit | Was zu tun ist |
| --- | --- |
| `retention_policy_revision_stale` | Jemand hat den Namespace geändert. Fordern Sie einen neuen Plan an |
| `retention_plan_revision_mismatch` | Sie haben andere Werte gesendet, als Sie geplant hatten |
| `retention_pruning_confirmation_required` | Sehen Sie sich an, welche Läufe gelöscht würden, und fügen Sie dann `--confirm-retroactive-pruning` hinzu |

Der Plan ist keine feste Liste. Läufe, die später geschlossen werden oder alt
genug werden, werden ebenfalls gelöscht.

## Einen Aufbewahrungsdurchlauf ausführen {#run-a-retention-pass}

`GET /api/system/retention` oder `dw system:retention-status` zeigt die
Richtlinie, den Stichtag und die berechtigten Läufe.
`POST /api/system/retention/pass` oder `dw system:retention-pass` führt sofort
einen Durchlauf für bis zu 100 Läufe aus und meldet das Ergebnis jedes Laufs
als `pruned`, `skipped` mit einem Grund oder `error`. Beide Routen brauchen
Admin-Zugangsdaten.

:::warning Explizite Lauf-IDs umgehen die Altersprüfung

Ein Durchlauf, dem `run_ids` übergeben werden, bereinigt jeden dieser
geschlossenen Läufe, auch wenn er jünger als die Aufbewahrungsdauer ist.
Prüfen Sie jedes Ziel wie einen destruktiven Vorgang, und lassen Sie `run_ids`
für die gewöhnliche altersbasierte Bereinigung weg.

:::

## Geschlossene Läufe archivieren {#archive-closed-runs}

Archivieren markiert einen geschlossenen Lauf als aufbewahrt.
Aufbewahrungsdurchläufe überspringen ihn, sowohl der automatische als auch ein
expliziter, und das Archivieren löscht nichts.

Senden Sie `POST /api/workflows/{workflowId}/archive` für den aktuellen Lauf
oder `POST /api/workflows/{workflowId}/runs/{runId}/archive` für einen
ausgewählten Lauf, mit einem optionalen `reason`. Die CLI-Form ist
`dw workflow:archive <workflow-id> --reason=<text>`. Der Server:

- archiviert einen abgeschlossenen, fehlgeschlagenen, abgebrochenen oder
  terminierten Lauf und setzt dessen `archived_at`;
- lehnt einen offenen Lauf mit `rejected_run_not_closed` ab;
- antwortet für einen bereits archivierten Lauf mit `archive_not_needed`.

Es gibt kein Aufheben der Archivierung. Ein archivierter Lauf bleibt für immer
in der Datenbank; verwenden Sie Archivieren daher nicht als vorübergehende
Sperre während eines Exports, sondern setzen Sie den Namespace dafür auf
`forever`.

## Historie über die Datenbankaufbewahrung hinaus behalten {#keeping-history-beyond-database-retention}

Legen Sie fest, wo die benötigte Historie liegen wird, bevor Sie sich auf die
Aufbewahrung verlassen:

| Anforderung | Option | Folgen für Speicher und Bereinigung |
| --- | --- | --- |
| Aktuelle Historie im Server behalten | Begrenzte Aufbewahrung, von 1 bis 365 Tagen | Geschlossene Läufe können nach dem Stichtag bereinigt werden. Exportieren Sie früher, wenn Sie einen längeren Nachweis brauchen. |
| Die gesamte Historie eines Namespace behalten | Aufbewahrungsmodus `forever` | Die Historie bleibt in der Datenbank, bis Sie den Namespace wieder auf begrenzte Aufbewahrung umstellen. |
| Ausgewählte geschlossene Läufe behalten | Archivieren Sie sie | Die Aufbewahrung bereinigt sie nie. Es gibt kein Aufheben der Archivierung. |
| Einen längeren, unabhängigen Nachweis behalten | Exportieren Sie jeden geschlossenen Lauf mit den Bytes seiner externen Payloads | Ihre Anwendung verantwortet Zeitplanung, Verifizierung, Zugriffskontrolle und die spätere Löschung der Kopie. Es gibt keinen eingebauten fortlaufenden Exporter. |

`forever` und Archivieren behalten Zeilen in der primären Datenbank, statt sie
in günstigeren Speicher zu verschieben. Planen Sie für die angesammelte
Historie, Payload-Bytes, Indizes, Backups und die Wiederherstellungszeit. Ein
Historienexport unterstützt Replay und Untersuchungen; er ist kein
Datenbank-Backup, und ein Lauf kann nicht allein aus der Datei fortgesetzt
werden.

### Vor der Bereinigung exportieren {#export-before-pruning}

1. **Ein sicheres Zeitfenster festlegen.** Exportieren Sie deutlich innerhalb
   der Aufbewahrungsdauer, mit Zeit für Wiederholungen, Ausfälle und einen
   Rückstand bei der Verifizierung. Setzen Sie für einen ersten Export oder vor
   einer Verkürzung der Aufbewahrung den Namespace auf `forever`, und stellen
   Sie die frühere Richtlinie erst wieder her, wenn die Kopien verifiziert
   sind.
2. **Geschlossene Läufe inventarisieren.** Legen Sie eine obere UTC-Grenze fest
   und wählen Sie Läufe aus, die vor ihr geschlossen wurden. Schließen Sie
   fehlgeschlagene, abgebrochene, terminierte und mit Continue-as-new
   fortgesetzte Läufe ein, da eine Instanz mehrere Läufe haben kann.
   Zeichnen Sie für jeden Namespace, Workflow-ID, Lauf-ID und Schließzeitpunkt
   auf, und folgen Sie jeder Ergebnisseite. Siehe
   [Server-Läufe auswählen und exportieren](#selecting-and-exporting-server-runs).
3. **Jeden ausgewählten Lauf exportieren**, mit der laufbezogenen Route oder
   dem laufbezogenen Befehl, nicht mit dem Lauf, der gerade aktuell ist, wenn
   der Job läuft.
4. **Die gespeicherte Kopie verifizieren.** Lesen Sie sie vom Ziel zurück.
   Prüfen Sie die Identität des Laufs, die Schemaversion, die letzte
   Historiensequenz, die Integritätsprüfsumme und eine eventuelle Signatur.
   Verlangen Sie `history_complete: true` und
   `workflow.details_state: retained`; siehe
   [Den Export eines bereinigten Laufs erkennen](#recognizing-an-export-of-a-pruned-run).
5. **Die externen Bytes behalten.** Ein Export behält Referenzen auf externe
   Payloads, nicht die Objekte.
   `dw workflow:history-archive <workflow-id> <run-id> <directory>` schreibt
   stattdessen ein
   [eigenständiges, verifiziertes Archiv](./polyglot/cli-reference.md#workflow-history-archive):
   Es kopiert jedes referenzierte Objekt unter der Backup-Sperre des Servers,
   verifiziert die Bytes und bleibt lesbar, nachdem der Lauf bereinigt wurde.
6. **Vor der Bereinigung abgleichen.** Vergleichen Sie das Inventar mit den
   verifizierten Kopien, und alarmieren Sie bei fehlenden Läufen,
   fehlgeschlagener Verifizierung und einem Rückstand nahe am Stichtag. Setzen
   Sie den Export-Checkpoint erst weiter, wenn jeder Lauf erfasst ist, und
   ersetzen Sie nie eine verifizierte vollständige Kopie durch einen späteren
   unvollständigen Export.

:::warning Bereinigung lässt sich nicht rückgängig machen

Ein nach der Bereinigung erstellter Export kann die gelöschten Ereignisse nicht
rekonstruieren, und ein Lauf verschwindet aus Workflow-Listen, sobald seine
Zusammenfassung bereinigt ist. Bewahren Sie das vor der Bereinigung erstellte
Inventar auf, und untersuchen Sie Lücken anhand einer Wiederherstellungskopie.

:::

### Den Export eines bereinigten Laufs erkennen {#recognizing-an-export-of-a-pruned-run}

Ein Export meldet, ob die Details des Laufs aufbewahrt wurden:

| Feld | Aufbewahrter Lauf | Bereinigter Lauf |
| --- | --- | --- |
| `workflow.details_state` | `retained` | `pruned` |
| `workflow.details_pruned_at` | `null` | Zeitpunkt, zu dem die Bereinigung festgeschrieben wurde, in UTC |
| `history_complete` | `true` für einen geschlossenen Lauf | `false` |
| `dedupe_key` | Der Schlüssel des Exports | Derselbe Schlüssel, gefolgt von `:details-pruned:{details_pruned_at}` |

Ein bereinigter Lauf behält seinen Endstatus. Sein `dedupe_key` stimmt nie mit
dem vor der Bereinigung erstellten Export überein, sodass ein Archiv, das nach
Schlüssel dedupliziert, die vollständige Kopie nicht durch die leere ersetzt.
Behandeln Sie `history_complete: false` oder `details_state: pruned` als
fehlgeschlagenen Export, und behalten Sie die frühere Kopie.

### Server-Läufe auswählen und exportieren {#selecting-and-exporting-server-runs}

Die Workflow-Liste unterstützt `CloseTime`-Vergleiche in ihrem
`query`-Parameter. Dieses Beispiel wählt ein festes, halboffenes UTC-Intervall:

```bash
curl --fail-with-body --get "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --data-urlencode "query=CloseTime >= '2026-10-01T00:00:00Z' AND CloseTime < '2026-10-02T00:00:00Z'" \
  --data-urlencode "page_size=200"
```

Lesen Sie `workflow_id`, `run_id` und `closed_at` jedes Eintrags aus
`workflows`. Wiederholen Sie die Anfrage mit `next_page_token`, bis die Antwort
`next_page_token: null` zurückgibt. Filtern Sie nicht allein nach
`status=completed`, was fehlgeschlagene und andere geschlossene Läufe
übersieht, und lassen Sie das Fenster beim Blättern unverändert.

Exportieren und speichern Sie jeden ausgewählten Lauf:

```bash
curl --fail-with-body "$DURABLE_WORKFLOW_SERVER_URL/api/workflows/$WORKFLOW_ID/runs/$RUN_ID/history/export" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --output "$RUN_ID.candidate.json"
```

`dw workflow:history-export <workflow-id> <run-id> --output-file=<path>`
leistet dasselbe. Ein Lauf, der eine Ursachenkette eines Aktivitätsfehlers
enthält, wird nur im
[portablen Historienumschlag](./failures-and-recovery.md#cause-chain-export)
exportiert. Sobald jede Kopie verifiziert ist, stellen Sie die beabsichtigte
Aufbewahrungsrichtlinie wieder her.

## Siehe auch {#see-also}

- [Externer Payload-Speicher](./features/external-payload-storage.md)
- [Testen: Replay vor der Bereitstellung](./testing.md#replay-before-deployment)
