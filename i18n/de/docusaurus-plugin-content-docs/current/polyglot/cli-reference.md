---
sidebar_position: 4
title: CLI-Befehlsreferenz
description: Referenz der Durable-Workflow-CLI-Befehle, stabilen Ausgabemodi, gemeinsamen Optionen und des Fehlerverhaltens.
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - dw-Befehlsreferenz
  - CLI-Ausgabe
  - Brücken-Webhook
  - Workflow-Befehl
---

# CLI-Befehlsreferenz {#cli-command-reference}

Diese Seite dokumentiert die v2-`dw`-Befehlsoberfläche als Vertrag für Betrieb
und Automatisierung. Installation und Profileinrichtung beschreibt der
[CLI-Leitfaden](/docs/polyglot/cli). Nutzen Sie diese Seite, um Skripte,
CI-Jobs, Betriebsanleitungen oder KI-Agenten an genaue Befehlsformen anzubinden.

Alle servergestützten Befehle verwenden die Control-Plane-Protokollversion `2`
des eigenständigen Servers. Die CLI prüft die vom Server veröffentlichten
Protokollmanifeste, bevor sie kanonischen Anfrage- und Antwortfeldern vertraut.

## Globale Optionen {#global-options}

Servergestützte Befehle akzeptieren diese Optionen, sofern nicht anders angegeben.

| Option | Bedeutung |
| --- | --- |
| `--server`, `-s` | Server-Basis-URL. Überschreibt Profile und Umgebungsvariablen für diesen Aufruf. |
| `--namespace` | Ziel-Namespace. Überschreibt den Profil-Namespace. |
| `--token` | Bearer-Token für diesen Aufruf. Für gespeicherte Automatisierung Profile mit `--token-env` bevorzugen. |
| `--env` | Benanntes CLI-Umgebungsprofil. Unbekannte Profilnamen führen zum Fehler statt zum Rückfall. |
| `--output=table\|json\|jsonl` | Ausgabevertrag. `table` ist menschenlesbar, `json` ein JSON-Dokument und `jsonl` ein JSON-Objekt je Zeile für Listenbefehle. |
| `--json` | Lokaler Alias für JSON-Ausgabe bei Befehlen, die ihn anbieten. |

Befehle mit Aufrufernutzlasten verwenden einen gemeinsamen Eingabevertrag:

| Option | Bedeutung |
| --- | --- |
| `--input`, `-i` | Inline-Eingabedokument. |
| `--input-file` | Eingabe aus einer Datei oder `-` für stdin lesen. Schließt `--input` aus. |
| `--input-encoding=json\|raw\|base64` | Eingabe als JSON decodieren, Rohtext als ein Argument übergeben oder Base64 als ein Argument decodieren. Standard `json`. |

JSON-Eingaben für Workflow-Starts, Signale, Abfragen, Updates, Zeitpläne und
Aktivitätsabschlüsse repräsentieren das v2-Array der Positionsargumente.
Raw- und Base64-Eingaben werden zu einem Positionsargument, sodass der Server
weiterhin das kanonische Array `input` erhält.

## Verbindung und Diagnose {#connection-and-diagnostics}

| Befehl | Zweck | Wichtige Optionen |
| --- | --- | --- |
| `dw --version` | CLI-Build-Identität ausgeben. Wenn `DW_ENV` oder `DURABLE_WORKFLOW_SERVER_URL` ein Ziel auswählt, zusätzlich eine kurze Kompatibilitätsprüfung durchführen. | `-V`, `--version` |
| `dw server:health` | Server-Zustand und Erreichbarkeit der Authentifizierung prüfen. | globale Optionen, `--json` |
| `dw server:info` | Server-Version, Rollentopologiemanifest, Protokollmanifeste, Anfragevertrag, Worker-Protokoll, Worker-Flottenangaben und Kompatibilitätsmetadaten anzeigen. | globale Optionen, `--json` |
| `dw doctor` | Aufgelösten Profil-/Server-/Token-/TLS-Zustand, entfernte Kompatibilitätswarnungen und nächste Schritte erklären. | globale Optionen, `--json` |
| `dw debug workflow <workflow-id>` | Diagnose eines festhängenden Workflow-Laufs erfassen: Zustand, ausstehende Tasks, Warteschlangenangaben, Fehler und Kompatibilitätsmetadaten. | `--run-id`, globale Optionen, `--json` |
| `dw server:start-dev` | Einen lokalen Entwicklungs-Server ausführen, der in `dw` eingebaut ist, mit gebündeltem SQLite. Benötigt weder PHP noch Docker noch eine separate Server-Installation. | `--port` (Standard `8080`; `0` wählt einen freien Port), `--host` (nur Loopback, Standard `127.0.0.1`), `--data-dir`, `--token-file`, `--token`, `--db=sqlite` |
| `dw scaffold worker`, `dw scaffold client` | Ein [Skript, das kein SDK braucht](#scaffold), in Bash oder Python schreiben. | `--lang=bash\|python`, `--kind=activity\|workflow`, `--type`, `--queue`, `--out`, `--force` |
| `dw watch workflow <workflow-id>` | Workflow bis zum terminalen Zustand oder bis zur konfigurierten Abfragegrenze beobachten. | `--run-id`, `--interval`, `--max-polls`, globale Optionen |
| `dw upgrade` | Laufende eigenständige `dw`-Binärdatei durch ein neueres oder festgelegtes Release ersetzen. Verweigert das Überschreiben von Composer-vendor- und Homebrew-cellar-Installationen. | `--tag`, `--dry-run`, `--force`, `--output=table\|json` |

Verwenden Sie `server:info` zur Vertragsprüfung, `doctor` zur Erklärung von
CLI-Verbindungsproblemen und `debug workflow`, wenn Support eine maschinenlesbare
Lauferfassung benötigt.

### Lokaler Entwicklungs-Server {#local-development-server}

`dw server:start-dev` führt einen Durable Workflow Server und eine gebündelte
SQLite-Datenbank aus, die in `dw` einkompiliert sind. Starten Sie ihn aus einem
beliebigen Verzeichnis; PHP, Docker, Redis, eine separate Server-Installation
oder Laufzeit-Downloads sind nicht nötig. Er legt sein Schema und den Namespace
`default` an und führt eigene Timer und Wartungsaufgaben aus. Ihre SDK-Worker
führen Workflow- und Aktivitätscode weiterhin separat aus. Verwenden Sie ihn nur
für die lokale Entwicklung; für alles Gemeinsame betreiben Sie einen
veröffentlichten Server.

```bash
dw server:start-dev
dw server:start-dev --port=9000 --data-dir=./workflow-data
```

| Option | Standard | Verhalten |
| --- | --- | --- |
| `--host` | `127.0.0.1` | Bind-Adresse. Nur `127.0.0.1`, `::1` und `localhost` werden akzeptiert. |
| `--port`, `-p` | `8080` | Port. `--port=0` wählt einen freien Port. |
| `--data-dir` | `dev-server` neben der CLI-Konfigurationsdatei | Verzeichnis für die SQLite-Datenbank und den Payload-Speicher. |
| `--token-file` | keiner | Liest ein eigenes Bearer-Token aus einer privaten Datei oder mit `--token-file=-` aus der per Pipe übergebenen Standardeingabe. |
| `--token` | `dev-token` | Eigenes Bearer-Token auf der Befehlszeile. Andere lokale Benutzer können es in der Prozessliste lesen, daher ist `--token-file` vorzuziehen. |
| `--db` | `sqlite` | Gebündelter Datenbanktreiber. `sqlite` ist der einzige Wert. |

Beim Start gibt der Befehl die Adresse aus, an der er lauscht, zum Beispiel
`Durable Workflow development Server listening on http://127.0.0.1:8080`, sowie
das Datenverzeichnis. Mit `--port=0` zeigt diese Zeile den gewählten Port. Mit
dem Standard-Token gibt er außerdem einen direkt ausführbaren `dw env:set`-Befehl
für diese Adresse aus. Verbinden Sie sich aus einem anderen Terminal:

```bash
dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default
dw doctor
```

Die Daten bleiben zwischen den Läufen erhalten. Beim Standardort der Profile ist
das Datenverzeichnis `~/.config/dw/dev-server`; es folgt `XDG_CONFIG_HOME` und
`DW_CONFIG_HOME` wie die Profildatei. Nur ein Entwicklungs-Server kann ein
Datenverzeichnis gleichzeitig verwenden. Ein Datenverzeichnis eines älteren `dw`
wird beim ersten Start an Ort und Stelle aktualisiert; eines, das ein neueres
`dw` geschrieben hat, wird abgelehnt. Strg+C oder SIGTERM stoppt den Server und
behält die Daten.

Die Authentifizierung ist immer aktiv. Das Standard-Token ist `dev-token`. Ein
eigenes Token aus `--token` oder `--token-file` wird nie ausgegeben, und
Fehlermeldungen nennen die Token-Datei, aber nicht ihren Inhalt. Legen Sie die
Token-Datei mit Rechten nur für den Eigentümer an:

```bash
(umask 077; printf '%s\n' "$DEV_TOKEN" > ./dev.token)
dw server:start-dev --port=0 --token-file=./dev.token
printf '%s\n' "$DEV_TOKEN" | dw server:start-dev --token-file=-
```

Die Token-Datei enthält nur das Token in einer Zeile, als UTF-8-Text; ein
abschließender Zeilenumbruch wird ignoriert. Schreiben Sie die Form für die
Standardeingabe als `--token-file=-`, denn `--token-file -` gilt als fehlender
Wert.

Der Befehl verweigert den Start mit Exit-Code 2, wenn:

- `--host` keine Loopback-Adresse ist oder `--db` nicht `sqlite` ist;
- `--token` und `--token-file` zusammen angegeben sind oder das Token leer ist;
- `--token-file=-` verwendet wird, während die Standardeingabe ein Terminal ist,
  das das Token anzeigen würde;
- die Token-Datei keine reguläre Datei ist oder unter Unix einem anderen
  Benutzer gehört oder ein Gruppen- oder Welt-Berechtigungsbit hat (verwenden Sie
  `chmod 600`);
- die Token-Datei kein gültiges UTF-8 ist, mit einer Byte-Order-Mark beginnt,
  größer als 4096 Byte ist oder mehr als eine Zeile oder umgebende Leerzeichen
  enthält.

Token-Probleme werden abgelehnt, bevor ein Datenverzeichnis oder eine Datenbank
angelegt wird. Der Befehl lehnt außerdem ein Datenverzeichnis ab, das ein anderer
Entwicklungs-Server verwendet oder das geteilt, verlinkt oder ersetzt ist. Die
[Release Notes zu CLI 2.15.0](https://github.com/durable-workflow/cli/releases/tag/2.15.0)
listen jede Regel für Token-Dateien auf.

`dw`-Releases vor 2.9.0 haben ein anderes `server:start-dev`: Es führt
`php artisan serve` in einem bestehenden, konfigurierten Laravel-Projekt aus und
benötigt PHP auf `PATH`. Aktualisieren Sie `dw` mit dem
[CLI-Leitfaden](/docs/polyglot/cli), um den hier beschriebenen
Entwicklungs-Server zu verwenden.

Für einen eigenständigen Durable Workflow Server mit veröffentlichten Images
folgen Sie dem [Service-Schnellstart](/docs/quickstart).

### Server-Info und Rollentopologie {#server-info-and-role-topology}

`dw server:info` ist die CLI-Oberfläche für `GET /api/cluster/info`. Im
Tabellenmodus enthält es einen Abschnitt `Topology:`, der den vom antwortenden
Knoten veröffentlichten Rollentopologievertrag zusammenfasst:

- `Supported Shapes` und `Current Shape` zeigen zulässige Bereitstellungsformen
  und die aktuell von diesem Knoten bediente Form.
- `Current Process Class` und `Current Roles` benennen Prozessklasse und
  Rollenbündel des antwortenden Knotens.
- `Matching Role`, `Matching Partitions` und `Matching Backpressure` zeigen
  Matching-Form, Aufweckzuständigkeit, Task-Zuweisungsmodus und
  Aufteilungsmerkmale für die Übernahme bereiter Arbeit.
- `Matching Discovery Limits` fasst den festgelegten numerischen Matching-Vertrag
  zusammen: `poll_batch_cap`, `availability_ceiling_seconds`,
  `wake_signal_ttl_seconds`, `workflow_task_lease_seconds` und
  `activity_task_lease_seconds`. Der Betrieb kann damit den dokumentierten
  Vertrag prüfen, ohne den Paketquellcode zu durchsuchen.
- `Current Write Boundaries` nennt dauerhafte Schreiboberflächen, die aktuell
  den Rollen dieses Knotens gehören.
- `Scaling Boundaries` und `Failure Domains` zeigen je Rolle erwartete Lasttreiber
  oder erste Ausfallsignale.

Verwenden Sie `--output=json`, wenn Skripte das rohe Manifest benötigen.
`topology.schema` und `topology.version` binden die Vertragsrevision, damit
Skripte Strukturabweichungen erkennen. `topology.execution_mode` meldet den
Zuweisungsmodus des antwortenden Knotens. Stabile Maschinenfelder liegen unter
`topology`, darunter `supported_shapes`, `current_shape`,
`current_process_class`, `current_roles`, `matching_role`, `role_catalog`,
`authority_boundaries`, `authority_surfaces`, `supported_topologies`,
`scaling_boundaries` und `failure_domains`. `topology.matching_role`
veröffentlicht außerdem `partition_primitives` und `backpressure_model`, damit
Skripte Routing-Achsen der Suche nach bereiten Tasks ohne Prosaauswertung prüfen
können. `topology.matching_role.discovery_limits` zeigt den festgelegten
numerischen Vertrag mit `poll_batch_cap`, `availability_ceiling_seconds`,
`wake_signal_ttl_seconds`, `workflow_task_lease_seconds` und
`activity_task_lease_seconds`. Skripte können damit die Matching-Werte des
Workflow-Pakets binden, ohne menschenlesbare Abschnitte auszuwerten.

```bash
dw server:info --output=json \
  | jq '.topology | {current_shape, current_process_class, current_roles, matching_role, scaling_boundaries, failure_domains}'
```

Die Bedeutung dieser Felder erklärt
[Server-Rollentopologie](/docs/polyglot/server-role-topology).

### Server-Info und Koordinationszustand {#server-info-and-coordination-health}

`dw server:info` veröffentlicht auch das Namespace-übergreifende Urteil zur
Rollout-Sicherheit des Servers. Der Betrieb kann den Koordinationszustand ohne
separate Zustandsoberfläche lesen. Im Tabellenmodus zeigt die CLI unter
`Topology:` einen Abschnitt `Coordination Health:`. Mit `--output=json` liegen
dieselben Daten unter `coordination_health` mit stabilen Maschinenfeldern:

- `coordination_health.schema` und `coordination_health.version` binden die Vertragsrevision.
- `coordination_health.namespace_scope` meldet, ob das Urteil einen Namespace oder die gesamte Flotte abdeckt.
- `coordination_health.status` und `coordination_health.http_status` melden das Gesamturteil und die HTTP-Bereitschaftsschranke des Servers.
- `coordination_health.generated_at` hält den Snapshot-Zeitpunkt fest.
- `coordination_health.categories` fasst Anzahlen je Kategorie zusammen, etwa `correctness`, `safety`, `routing`.
- `coordination_health.warning_checks` und `coordination_health.error_checks`
  nennen die Prüfungen, die Warnung oder Fehler ausgelöst haben, damit Skripte
  nach den fehlerhaften Oberflächen verzweigen können.
- `coordination_health.checks[]` enthält Details je Prüfung mit `name`,
  `status`, `category` und `message`, anhand derer Automatisierung ein
  beeinträchtigtes Urteil erklären kann. Das feste Inventar enthält stets
  `worker_compatibility`, `task_transport`, `routing_health`,
  `durable_resume_paths`, die Projektions-/Scheduler-Prüfungen und `activity_path`.
  `activity_path` ist das Aktivitätsgegenstück zu `task_transport`: Es zeigt
  Aktivitätsausführungen mit überschrittener, aber nicht durchgesetzter
  Schedule-to-start-, Start-to-close-, Schedule-to-close- oder Heartbeat-Frist
  sowie anhaltenden Aktivitätswiederholungsrückstau. Das Umbenennen von
  `activity_path` ist eine Protokolländerung.

```bash
dw server:info --output=json \
  | jq '.coordination_health | {status, http_status, namespace_scope, warning_checks, error_checks}'
```

Den zugrunde liegenden Bereitschaftsvertrag beschreibt die
[Server-API-Referenz](/docs/polyglot/server-api-reference).

### Selbstaktualisierung {#self-upgrade}

`dw upgrade` lädt das passende Plattformartefakt aus dem GitHub-Release von
`durable-workflow/cli`, prüft es gegen dessen `SHA256SUMS` und ersetzt die
laufende Binärdatei nur bei passender Prüfsumme. `--tag` bindet ein bestimmtes
Release-Tag, `--dry-run` löst das Zielrelease auf und zeigt Artefakt-URLs ohne
Download, `--force` lädt und ersetzt erneut, auch bei gleicher aktueller und
Zielversion.

Der Befehl verweigert das Überschreiben fremdverwalteter Installationen.
JSON-Ausgabe verwendet ein stabiles `status`-Feld für Verzweigungen ohne
Prosaauswertung:

| `status` | Bedeutung |
| --- | --- |
| `upgraded` | Binärdatei durch `target_version` ersetzt. |
| `noop` | `current_version` entspricht bereits `target_version`; `--force` umgeht dies. |
| `dry-run` | `--dry-run` hat `target_version`, `asset_url` und `checksum_url` ohne Download aufgelöst. |
| `refused` | Installation ist keine eigenständige Release-Binärdatei (Composer vendor oder Homebrew cellar), oder für die Plattform ist kein Artefakt veröffentlicht. |
| `permission-denied` | Installationsverzeichnis nicht beschreibbar; die Nutzlast enthält einen `hint` mit empfohlenem nächsten Schritt. |
| `error` | Fehler beim Abruf des Release-Katalogs, abweichende Prüfsumme oder Dateisystemfehler. |

Bei Ablehnungen benennt `installation.kind` das verwaltende Werkzeug
(`composer-vendor`, `homebrew`, `binary` oder `unknown`) und `reason` den richtigen
zuständigen Weg. Nur ein 2.x-PHAR, das seinen eigenen 2.x-Code ausführt, meldet
`phar`. Für öffentliche Automatisierung ohne Quellcode installieren
Sie ein festgelegtes Release über `https://durable-workflow.com/install.sh`
erneut. Für Tap-verwaltete Homebrew-Installationen verwenden Sie
`brew upgrade durable-workflow/tap/dw`.

## Umgebungsprofile {#environment-profiles}

Profile liegen unter `~/.config/dw/config.json` oder bei gesetztem
`XDG_CONFIG_HOME` unter `$XDG_CONFIG_HOME/dw/config.json`. Setzen Sie
`DW_CONFIG_HOME`, um ein Test- oder CI-Profilverzeichnis zu isolieren.

| Befehl | Zweck | Wichtige Optionen |
| --- | --- | --- |
| `dw env:set <name>` | Benanntes Profil erstellen oder aktualisieren. | `--server`, `--namespace`, `--token-env`, `--token`, `--tls-verify=true\|false`, `--profile-output=table\|json\|jsonl`, `--make-default`, `--json` |
| `dw env:list` | Profile auflisten, wörtliche Tokens standardmäßig geschwärzt. | `--show-token`, `--json`, `--output=jsonl` |
| `dw env:show [name]` | Ein Profil anzeigen, standardmäßig das aktuelle. | `--show-token`, `--json` |
| `dw env:use <name>` | Standardprofil setzen. Unbekannte Namen scheitern. | `--json` |
| `dw env:delete <name>` | Profil löschen. | `--json` |

Bevorzugen Sie `--token-env=NAME` für Produktionsprofile, damit Geheimnisse in
der Laufzeitumgebung statt in der Profildatei bleiben.

## Workflow-Befehle {#workflow-commands}

| Befehl | Zweck | Wichtige Optionen |
| --- | --- | --- |
| `dw workflow:start` | Workflow über die Control Plane starten. | `--type`, `--workflow-id`, `--business-key`, `--task-queue`, `--duplicate-policy`, `--memo`, `--search-attr key=value`, `--execution-timeout`, `--run-timeout`, `--wait`, Eingabeoptionen, `--json` |
| `dw workflow:list` | Workflow-Instanzen auflisten. | `--type`, `--status`, `--query`, `--limit`, globale Ausgabeoptionen |
| `dw workflow:describe <workflow-id>` | Aktuellen oder ausgewählten Lauf beschreiben. | `--run-id`, `--follow`, `--json` |
| `dw workflow:list-runs <workflow-id>` | Läufe einer Workflow-Instanz auflisten. | `--json` |
| `dw workflow:show-run <workflow-id> <run-id>` | Einen Lauf anzeigen. | `--follow`, `--json` |
| `dw workflow:history <workflow-id> <run-id>` | Historienereignisse eines Laufs lesen. | `--follow`, `--page-size`, `--json` |
| `dw workflow:history-export <workflow-id> <run-id>` | Bundle der Laufhistorie exportieren. Externe Payloads bleiben Referenzen. | `--output-file`, globale Optionen |
| `dw workflow:history-archive <workflow-id> <run-id> <directory>` | Eigenständiges, verifiziertes Archiv eines geschlossenen Laufs schreiben, einschließlich der Bytes jeder externen Payload (nativer Server). | `--hold-ttl`, `--json`, globale Optionen |
| `dw workflow:history-archive-check <directory>` | Ein Historienarchiv allein anhand seiner Dateien prüfen. | `--json` |
| `dw workflow:signal <workflow-id> <signal-name>` | Signal senden. | `--request-id`, `--run-id`, Eingabeoptionen, `--json` |
| `dw workflow:query <workflow-id> <query-name>` | Schreibgeschützte Workflow-Abfrage ausführen. | `--run-id`, Eingabeoptionen, `--json` |
| `dw workflow:update <workflow-id> <update-name>` | Workflow-Update übermitteln oder ausführen. | `--wait=accepted\|completed`, `--request-id`, `--run-id`, Eingabeoptionen, `--json` |
| `dw workflow:update-outcome <workflow-id> <update-id>` | Ein gespeichertes Update-Ergebnis lesen, ohne das Update erneut einzureichen. | `--wait=accepted\|completed`, `--wait-timeout`, `--json` |
| `dw workflow:cancel [workflow-id]` | Einen Workflow oder ausgewählten Batch als abgebrochen schließen; keine Bereinigung durch Workflow-Code. | `--reason`, `--run-id`, `--all-matching`, `--type`, `--status`, `--limit`, `--yes`, `--json` |
| `dw workflow:terminate <workflow-id>` | Workflow zwangsweise terminieren. | `--reason`, `--run-id`, `--json` |
| `dw workflow:repair <workflow-id>` | Server um Reparatur eines festhängenden oder wiederholbaren Laufs bitten. | `--json` |
| `dw workflow:redrive <workflow-id> <run-id>` | Einen fehlgeschlagenen Lauf in einem neuen Lauf fortsetzen, der die abgeschlossenen Schritte wiederverwendet. Siehe [Einen fehlgeschlagenen Lauf per Redrive fortsetzen](../failures-and-recovery.md#redrive). | `--request-id`, `--json` |
| `dw workflow:archive <workflow-id>` | Geschlossenen Lauf archivieren. | `--reason`, `--json` |

Beispiele:

```bash
dw workflow:start \
  --type=App\\Workflows\\ProcessOrder \
  --workflow-id=order-123 \
  --task-queue=payments \
  --input='["order-123"]' \
  --json

dw workflow:update order-123 approve --wait=completed --input='["manager"]'
dw workflow:cancel --all-matching='WorkflowType = "ImportJob"' --limit=25 --yes
```

`workflow:start`, `workflow:signal`, `workflow:query` und `workflow:update`
prüfen kanonische Anfragefelder gegen den vom Server veröffentlichten
Anfragevertrag. Nichtkanonische alte Aliase werden vor dem Senden abgelehnt.

### Ein Signal oder Update wiederholen {#retry-a-signal-or-update}

`workflow:signal` und `workflow:update` senden einen Befehlsschlüssel als
`request_id` im Body: den Wert von `--request-id` oder einen pro Aufruf
erzeugten Schlüssel `cli-signal-…` bzw. `cli-update-…`. Die CLI sendet jeden
Befehl einmal und sendet ihn nie erneut. Nach einer verlorenen Antwort wird der
verwendete Schlüssel ausgegeben und steht in `request_id` des JSON-Fehlerumschlags.
Wiederholen Sie denselben Befehl mit derselben `--request-id`, demselben Namen,
derselben Eingabe und derselben `--run-id`:

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

Auf nativem Server 3.9.2 und neuer liefert die Wiederholung den ursprünglichen
Beleg (`Retained: yes`) und zeichnet nichts auf. Ab CLI 2.11.0 gilt:

- Derselbe Schlüssel mit anderem Namen, anderer Eingabe oder anderem Laufziel
  endet mit Exit-Code `9` (`request_id_conflict`).
- Ein Schlüssel, der einer mehrdeutigen Legacy-Identität entspricht, endet mit
  Exit-Code `10` (`request_id_ambiguous`).
- Ein Legacy-Beleg gibt `Intent Verified: no (legacy receipt; ...)` aus. Er ist
  die ursprüngliche Annahme, kein Nachweis, dass die Eingabe der Wiederholung
  mit ihm übereinstimmt.

Keine der beiden Ablehnungen zeichnet etwas auf; wiederholen Sie sie nicht
unverändert. CLI 2.10.0 und älter enden bei beiden Ablehnungen mit Exit-Code
`2`. Schlüssel umfassen 1 bis 255 Unicode-Zeichen und werden exakt verglichen.
Den Server-Vertrag beschreibt
[Befehlsschlüssel für Signale und Updates](./server-api-reference.md#command-keys).

### Ein Update-Ergebnis lesen {#read-update-outcome}

CLI ab 2.8 kann ein angenommenes Update über seine `update_id` lesen, wenn der
Server `capabilities.update_outcome_reads` meldet (native ab 3.6.0). Verwenden
Sie die ID aus der Annahmebestätigung:

```bash
dw workflow:update-outcome order-123 "$UPDATE_ID"
dw workflow:update-outcome order-123 "$UPDATE_ID" --wait=completed --wait-timeout=30
```

Der Standard `--wait=accepted` antwortet sofort. Ein angenommenes, noch nicht
abgeschlossenes Update bleibt ausstehend, auch wenn eine Wartefrist abläuft.
Ein abgeschlossenes Update kann ein null-Ergebnis haben. `--json` liefert die
geprüfte Bestätigung. Unterscheiden Sie die Fälle über `update_status`. Jeder
Aufruf liest das Ergebnis einmal und reicht das Update niemals erneut ein.

`--wait-timeout` erfordert `--wait=completed` und eine ganze Zahl von mindestens
einer Sekunde. Ein fehlgeschlagenes Update endet mit Exitcode 2. Eine unbekannte
oder entfernte Update-ID endet mit 5. Das beweist nicht, dass das Update nie
angenommen wurde. Ohne die Fähigkeit, auch bei PHP Server 2.x, endet der Befehl
mit 8, bevor eine Ergebnisanfrage gesendet wird.

### Historienarchive {#history-archives}

`dw workflow:history-archive` (dw 2.13.0 oder neuer, nativer Server
3.0.3 oder neuer, Admin-Zugangsdaten) schreibt einen geschlossenen Lauf
in ein Verzeichnis. Der Befehl verwendet die Server-Routen für den
Historienexport, den Abruf externer Payloads und die Backup-Sperre. Das Verzeichnis enthält den Historienexport des Servers, die
exakten Bytes jeder externen Payload, auf die der Export verweist, eine
`manifest.json` mit Codec, Länge und SHA-256 jedes Objekts sowie eine
`receipt.json`.

Die Kopie läuft so ab:

1. dw erwirbt die Backup-Sperre des Servers für externe Payloads, damit während
   der Kopie keine Payload entfernt wird.
2. dw ruft jedes Objekt einmal ab und prüft Länge und Digest.
3. dw prüft das gesamte Verzeichnis von der Festplatte.
4. dw bestätigt, dass die Sperre nie abgelaufen ist.
5. Erst dann schreibt dw die Quittung.

Die Sperre wird auf jedem Weg freigegeben. Das gilt auch für Ctrl-C (Exitcode
130) und unter Unix für SIGTERM (Exitcode 143). Nach einem Signal wird keine
Quittung geschrieben.

`--hold-ttl` legt die Laufzeit der Sperre in Sekunden fest: standardmäßig 900,
zulässig von 60 bis 3600. Jedes Objekt muss innerhalb der halben Laufzeit
eintreffen; erhöhen Sie den Wert daher für große Objekte.

Der Befehl meldet eines von drei Ergebnissen:

| Ergebnis | Exitcode | Bedeutung |
| --- | --- | --- |
| `verified` | 0 | Das Archiv ist vollständig. |
| `incomplete` | 1 | Es wurde keine Quittung geschrieben. Führen Sie denselben Befehl erneut aus, um fortzusetzen. |
| `refused` | 2 | Es wurde nichts kopiert. Der Lauf ist offen, bereinigt oder geschwärzt, seine Historie hat eine Sequenzlücke, oder er enthält eine Referenz, die der Laufzeittransport nicht abrufen kann. |

Andere Backups verwenden dieselbe Sperre. Solange eines sie hält, wird eine
Kopie mit HTTP 409 abgelehnt (Exitcode 2); versuchen Sie es später erneut. Ein
Token ohne Admin-Rechte erhält HTTP 403 (Exitcode 4), und es wird nichts
kopiert. Ein Server ohne die Route für die Backup-Sperre oder ein ungültiger
Wert für `--hold-ttl` führt zu Exitcode 1. Andere Verbindungs-,
Authentifizierungs- und Serverfehler behalten ihre üblichen Exitcodes.

`dw workflow:history-archive-check <directory>` benötigt keinen Server. Der
Befehl liest jede Datei zurück und meldet `verified`, `incomplete` mit einem
codierten Befund für jede fehlgeschlagene Prüfung oder `refused`.

Der native Server 3.30.0 ergänzt nur einen Offline-Prüfer,
`durable-workflow-server history-archive verify <directory>`, den
`dw workflow:history-archive` nicht benötigt. Der Prüfer liest
nur das Verzeichnis, gibt den JSON-Bericht aus und endet nur beim Ergebnis
`verified` mit 0.

Ein Archiv umfasst nur den ausgewählten Lauf. Es ist kein Datenbank-Backup. Es
wird unverschlüsselt geschrieben, und seine Lebensdauer liegt bei der Anwendung.
Format, Umfang und Befundcodes stehen im
[Leitfaden zu Historienarchiven](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md)
des Servers.

## Dienstaufrufe untersuchen {#service-call-inspection}

Mit `dw service-call:describe <endpoint> <service> <operation> <call-id>`
untersuchen Sie einen dauerhaften Nexus-Aufruf im Namespace des Endpunkts.
Beispielsweise liefert
`dw service-call:describe billing invoices create call-42 --namespace=shared --json`
die vollständige Server-Antwort.

Die Antwort erhält ursprünglichen Aufrufer und verknüpftes Ziel, Aufruffrist,
Status, Ergebnis, Versuchseinträge, typisierten Fehler und aufbewahrte
Nutzlastreferenzen. Erfolgreiche Ergebnisse bleiben verlustfreie Avro-Werte in
`result_envelope`. Ein angenommener oder gestarteter Aufruf ist noch ausstehend,
kein erfolgreich abgeschlossenes Ergebnis.

Der Befehl führt ein einzelnes GET aus. Er fordert weder Wiederholung noch
Abbruch oder Download externer Objekte an. Der Server kann einen Aufruf beim
Lesen mit dem terminalen Ergebnis seines verknüpften Workflows abgleichen.
Namespace-Autorisierung und die Auswahl von Endpunkt, Dienst, Operation und
Aufruf gelten vollständig.

## Brückenadapter-Befehle {#bridge-adapter-commands}

Brückenbefehle sind begrenzte Eingangs- und Übergabewerkzeuge für
Integrationsereignisse. Sie rufen die Brückenadapter-Oberfläche des Servers auf
und liefern im JSON-Modus die Struktur
`durable-workflow.v2.bridge-adapter-outcome.contract`. Sie führen keinen
Workflow-Code aus und verantworten keine Workflow-Zustandsübergänge.

| Befehl | Zweck | Wichtige Optionen |
| --- | --- | --- |
| `dw bridge:webhook <adapter>` | Ein Webhook-Brückenereignis senden, das über die Control Plane einen Workflow startet, signalisiert oder aktualisiert. | `--action=start_workflow\|signal_workflow\|update_workflow`, `--idempotency-key`, `--target`, Eingabeoptionen, `--correlation`, `--json` |

Beispiele:

```bash
dw bridge:webhook stripe \
  --action=start_workflow \
  --idempotency-key=stripe-event-1001 \
  --target='{"workflow_type":"orders.fulfillment","task_queue":"external-workflows","business_key":"order-1001"}' \
  --input='{"order_id":"order-1001"}' \
  --json

dw bridge:webhook pagerduty \
  --action=signal_workflow \
  --idempotency-key=pd-event-3003 \
  --target='{"workflow_id":"wf-remediation-42","signal_name":"incident_escalated"}' \
  --input='{"severity":"critical"}'
```

Verwenden Sie Brückenergebnisfelder, statt Verhalten allein aus dem HTTP-Status
abzuleiten. `outcome`, `reason`, `control_plane_outcome`, `idempotency_key` und
die geschwärzte `target`-Zusammenfassung bilden den Automatisierungsvertrag für
Duplikate, fehlende Routing-Ziele, ungültige Nutzlasten und angenommene Übergaben.

## Zeitplanbefehle {#schedule-commands}

| Befehl | Zweck | Wichtige Optionen |
| --- | --- | --- |
| `dw schedule:create` | Zeitplan erstellen. | `--schedule-id`, `--workflow-type`, `--cron`, `--interval`, `--task-queue`, `--timezone`, `--execution-timeout`, `--run-timeout`, `--overlap-policy`, `--jitter`, `--max-runs`, `--paused`, `--note`, Eingabeoptionen, `--json` |
| `dw schedule:list` | Zeitpläne auflisten. | `--status`, `--type`, `--query`, `--limit`, `--next-page-token`, `--json` |
| `dw schedule:describe <schedule-id>` | Einen Zeitplan beschreiben. | `--json` |
| `dw schedule:update <schedule-id>` | Zeitplanspezifikation oder Workflow-Eingabe aktualisieren. | Optionen zum Erstellen, Eingabeoptionen, `--json` |
| `dw schedule:pause <schedule-id>` | Zeitplan pausieren. | `--note`, `--json` |
| `dw schedule:resume <schedule-id>` | Zeitplan fortsetzen. | `--note`, `--json` |
| `dw schedule:trigger <schedule-id>` | Zeitplan sofort auslösen. | `--overlap-policy`, `--json` |
| `dw schedule:backfill <schedule-id>` | Zeitfenster nachholen. | `--start-time`, `--end-time`, `--overlap-policy`, `--json` |
| `dw schedule:delete <schedule-id>` | Zeitplan löschen. | `--json` |

Verwenden Sie beim Erstellen intervallbasierter Zeitpläne entweder `--cron`
oder `--interval`. Verwenden Sie `--paused` für Registrierungen bei der
Bereitstellung, die noch keine Arbeit starten sollen.

### Zeitpläne filtern und seitenweise abrufen {#schedule-list-filters}

`dw schedule:list` liefert eine gefilterte Seite im aufgelösten Namespace. Ohne `--namespace` wird nur der aufgelöste Standard-Namespace ausgewählt, nicht jeder Namespace. Status, Workflow-Typ und Sichtbarkeitsprädikate werden mit `AND` verknüpft. Die [Prüfung der regulär veröffentlichten CLI- und PHP-Server-Artefakte](https://github.com/durable-workflow/durable-workflow.github.io/issues/402#issuecomment-6370122227) bestätigt diese Optionen.

| CLI-Option | Server-Abfrageparameter | Bedeutung |
| --- | --- | --- |
| `--status` | `status` | `active` oder `paused`. |
| `--type` | `workflow_type` | Exakter Workflow-Typ. |
| `--query` | `query` | Ausdruck für die Sichtbarkeit von Zeitplänen. |
| `--limit` | `page_size` | Seitengröße von 1 bis 200, Standard 50. |
| `--next-page-token` | `next_page_token` | Opakes Fortsetzungstoken aus der vorherigen Antwort. |

Listen Sie im vorhandenen Namespace `production` mit dem registrierten Keyword-Attribut `Region` die pausierten Zeitpläne von `orders.rollup` für Region `eu` und Task Queue `orders` auf:

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json
```

Lesen Sie `next_page_token` aus der JSON-Antwort und setzen Sie `NEXT_PAGE_TOKEN` auf diesen Wert. Verwenden Sie für die nächste Seite denselben Namespace und dieselben Filter:

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json \
  --next-page-token="$NEXT_PAGE_TOKEN"
```

Tokens gehören zum Namespace und zur Filterauswahl. Beginnen Sie nach einer Filteränderung oder einer Ablehnung wegen eines veralteten Cursors erneut ohne Token. Jeder Aufruf liest eine aktuelle Seite, keinen unveränderlichen Snapshot. Die unterstützte Abfragesyntax und die Antwortfelder stehen unter [API-Grenzen und Ablehnungsgründen für Zeitplanlisten](/docs/polyglot/server-api-reference#schedule-list-filters).

## Worker- und Task-Warteschlangenbefehle {#worker-and-task-queue-commands}

| Befehl | Zweck | Wichtige Optionen |
| --- | --- | --- |
| `dw worker:register [worker-id]` | Worker mit Kapazitäts- und Kompatibilitätsmetadaten registrieren und sein [Registrierungstoken](#worker-registration-token) ausgeben. | `--task-queue`, `--runtime`, `--sdk-version`, `--build-id`, `--workflow-type`, `--activity-type`, `--max-workflow-tasks`, `--max-activity-tasks`, `--capability`, `--json` |
| `dw worker:list` | Worker auflisten. | `--task-queue`, `--status`, globale Ausgabeoptionen |
| `dw worker:describe <worker-id>` | Einen Worker beschreiben. | `--json` |
| `dw worker:heartbeat <worker-id>` | Einen registrierten Worker als aktiv melden, damit er nicht als veraltet gilt, einmalig oder bis zur Unterbrechung alle `--interval` Sekunden. | `--interval`, `--registration-token`, `--json` |
| `dw worker:deregister <worker-id>` | Einen Worker abmelden. | `--json` |
| `dw task-queue:list` | Aktive Task-Warteschlangen und Zulassungsstatus auflisten. | globale Ausgabeoptionen |
| `dw task-queue:describe <queue>` | Worker-Kapazität, Leases, Zuweisungsbudgets und Kapazität ausstehender Abfrage-Tasks beschreiben. | `--json` |
| `dw task-queue:build-ids <queue>` | Kohortenzustand je Build-ID und Rollout-Status einer Warteschlange untersuchen. | `--json` |
| `dw task-queue:drain <queue>` | Build-ID-Kohorte als auslaufend markieren, damit sie keine neuen Tasks übernimmt. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:resume <queue>` | Frühere Leerung aufheben, sodass die Kohorte wieder neue Tasks übernimmt. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retirement <queue>` | Zeigt, was die Stilllegung einer Build-Kohorte oder der ganzen Queue noch blockiert, mit Anzahlen, Beispielen und Wiederherstellungsschritten. Nur lesend. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retire <queue>` | Legt eine Build-Kohorte oder die ganze Queue nur still, wenn nichts mehr davon abhängt; eine Ablehnung ändert nichts. | `--build-id <value>`, `--unversioned`, `--expected-revision <revision>`, `--json` |
| `dw task-queue:pause-activities <queue>` | Neue Activity-Zuteilung auf einer Task-Warteschlange anhalten, bis sie fortgesetzt wird. | `--reason <text>`, `--json` |
| `dw task-queue:resume-activities <queue>` | Activity-Zuteilung auf einer angehaltenen Task-Warteschlange fortsetzen. | `--json` |
| `dw task-queue:activity-dispatch <queue>` | Anzeigen, ob die Activity-Zuteilung angehalten ist und wer sie wann und warum angehalten oder fortgesetzt hat. | `--json` |

Die Task-Warteschlangenbefehle sind die bevorzugte Betriebsansicht für
Drosselung, Kapazität und Diagnose fehlender Worker.
[Task-Warteschlangenzulassung](/docs/polyglot/task-queue-admission) erklärt die
serverseitige Richtlinie dieser Felder und
[Worker-Build-ID-Rollout](/docs/polyglot/worker-build-id-rollout) den vollständigen
Lebenszyklus von Umstellung auf Versionierung, Canary, Leeren und Rollback.

`dw task-queue:drain` und `dw task-queue:resume` verlangen entweder
`--build-id <value>` für eine bestimmte Build-Kohorte oder `--unversioned`
für ohne `build_id` registrierte Worker. Beides zusammen scheitert sofort mit
einem Fehler für ungültige Optionen. Beide Befehle sind idempotent: Wiederholtes
Leeren verschiebt `drained_at` nicht. Das Fortsetzen einer bereits aktiven
Kohorte ändert nichts.

`dw task-queue:retirement` und `dw task-queue:retire` (CLI 2.12.0 und neuer) prüfen eine Build-Kohorte (`--build-id <value>` oder `--unversioned`) oder ohne beide Optionen alle Kohorten der Queue und legen sie still:

```bash
dw task-queue:retirement orders --build-id build-2026.04.20-a3f
dw task-queue:retire orders --build-id build-2026.04.20-a3f --expected-revision=sha256:...
```

Die Prüfung ist nur lesend. Ist das Ziel stilllegbar, gibt sie den passenden Befehl `dw task-queue:retire` aus, gebunden an die geprüfte Inventarrevision. Der Server wiederholt die Prüfung beim Stilllegen. Eine abgelehnte Stilllegung ist HTTP 409 und ändert nichts: `dw` zeigt jeden Blocker mit seinem Wiederherstellungsschritt und endet mit Code `2`. Beide Befehle brauchen einen Server, der `capabilities.worker_build_retirement` meldet (nativer Server 3.14.0 oder neuer); bei jedem anderen Server endet `dw` mit Code `8`, bevor die Anfrage gesendet wird. Den vollständigen Ablauf beschreibt [Build oder Queue stilllegen](/docs/polyglot/worker-build-id-rollout#retire-a-build-or-queue).

`dw task-queue:pause-activities`, `dw task-queue:resume-activities` und
`dw task-queue:activity-dispatch` (CLI 2.7.0 und neuer) halten die
Activity-Zuteilung auf einer Task-Warteschlange des gewählten Namespace an,
setzen sie fort oder zeigen sie an, zum Beispiel während eines Ausfalls eines
nachgelagerten Systems:

```bash
dw task-queue:pause-activities orders --reason='payments vendor outage'
dw task-queue:activity-dispatch orders
dw task-queue:resume-activities orders
```

Solange eine Warteschlange angehalten ist, wird kein Activity-Task darauf
geleast. Bereitstehende Tasks bleiben bereit und behalten ihre Versuchszahl,
bereits laufende Activities laufen zu Ende, und Activity-Fristen laufen weiter,
sodass ein Schedule-to-Start- oder Schedule-to-Close-Timeout trotzdem auslöst.
Workflow-Tasks, Signale, Abfragen und Updates werden wie bisher zugestellt.
`--reason` nimmt bis zu 1000 Zeichen an. Anhalten und Fortsetzen sind
idempotent: `--json` liefert das `outcome` des Servers (`paused`,
`already_paused`, `resumed` oder `not_paused`) mit dem Zustand
`activity_dispatch`. Ein Anhalten ist keine Build-ID-Leerung: Um die Worker
eines Builds zu stoppen, verwenden Sie `dw task-queue:drain`.

Die drei Befehle benötigen einen Server, der
`capabilities.task_queue_activity_dispatch_pause` meldet (nativer Server 3.8.0
oder neuer). Auf jedem anderen Server, auch dem veröffentlichten PHP-Server
2.x, beendet sich `dw` mit Code `8`, bevor die Anfrage gesendet wird.
`dw task-queue:describe` und `dw task-queue:list` zeigen den Zustand der
Activity-Zuteilung, wenn der Server ihn meldet.

## Worker und Clients ohne SDK {#scaffold}

`dw scaffold` schreibt einen kleinen Worker oder Client für Umgebungen, in die
ein SDK nicht passt, etwa einen Cronjob, einen CI-Schritt oder einen minimalen
Container. Der Befehl benötigt `dw` 2.39.0 oder neuer:

```bash
# A worker for the activity type greet
dw scaffold worker --kind=activity --type=greet --queue=demo

# A worker for the workflow type greeting, which runs greet and returns its result
dw scaffold worker --kind=workflow --type=greeting --queue=demo

# A script that starts greeting, reads its result, and sends signals, updates and messages
dw scaffold client --type=greeting --queue=demo
```

Starten Sie beide Worker und führen Sie dann den Workflow aus:

```bash
dw server:start-dev            # in its own terminal
./greet-activity-worker.sh     # in its own terminal
./greeting-workflow-worker.sh  # in its own terminal

./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

| Option | Bedeutung |
| --- | --- |
| `--lang` | `bash` (Standard) oder `python`. Python-Dateinamen verwenden Unterstriche, etwa `greet_activity_worker.py`. |
| `--kind` | Was ein Worker ausführt: `activity` oder `workflow`. |
| `--type` | Der Aktivitäts- oder Workflow-Typ. Ein Client startet diesen Workflow-Typ, standardmäßig `greeting`. |
| `--queue` | Die Task-Warteschlange, standardmäßig `default`. |
| `--out` | Das Zielverzeichnis, standardmäßig das aktuelle. |
| `--force` | Dateien ersetzen, die Sie geändert haben. Ohne diese Option lässt `dw` sie unverändert und endet mit Exit-Code 2. |

Jedes Skript liest `avro_json.sh` oder `avro_json.py`. Diese Datei wird daneben
geschrieben; kopieren Sie daher beide zusammen. Worker in beiden Sprachen können
denselben Workflow bedienen.

**Voraussetzungen.** Bash-Skripte benötigen curl und jq 1.7 oder neuer.
Python-Skripte benötigen Python 3.9 oder neuer und keine installierten Pakete.
Beide benötigen den nativen Server 3.74.0 oder neuer; ein Worker, der einen
älteren Server vorfindet, meldet das und hält an. Die Skripte verbinden sich mit
`DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_AUTH_TOKEN` und
`DURABLE_WORKFLOW_NAMESPACE`, ohne diese Variablen mit `dw server:start-dev`.

**Server-Einstellungen.** Bei `dw server:start-dev` sind die
Avro-JSON-Einstellungen eingeschaltet. Auf jedem anderen Server sind sie aus, bis
Sie sie [einschalten](/docs/polyglot/avro-json-workers/#switches-and-capabilities).
Ein Aktivitäts-Worker braucht die drei Aktivitätseinstellungen, ein
Workflow-Worker die drei Workflow-Einstellungen, und `signal`, `update` und
`message` des Clients brauchen je eine Einstellung für
[Client-Eingaben](/docs/polyglot/avro-json-workers/#client-input). Ein Skript
nennt jede Einstellung, die ihm fehlt.

**Die Funktion, die Sie bearbeiten.** `handle()` eines Aktivitäts-Workers erhält
die Argumente der Aktivität und gibt ihr Ergebnis zurück. In Bash erhält die
Funktion sie als JSON-Array in `$1` und gibt das Ergebnis als JSON aus. Die
Aktivität schlägt fehl, wenn ein Befehl fehlschlägt, mit stderr als Meldung. In
Python erhält und liefert die Funktion Python-Werte, und die Aktivität schlägt
fehl, wenn sie eine Ausnahme auslöst. `handle()` eines Workflow-Workers erhält
die Argumente und die bisherigen Ergebnisse und gibt den nächsten Schritt zurück:
eine Aktivität, ein Ergebnis oder einen Fehler.

**Wiederholungen.** Wie oft eine Aktivität versucht wird, entscheidet der
Workflow, nicht der Worker. Ohne `retry_policy` erhält eine Aktivität einen
einzigen Versuch. Wird ihr Worker gewaltsam beendet, schlägt sie daher fehl. Der
erzeugte Workflow-Worker zeigt, wie Sie mehr Versuche zulassen. Solange
`handle()` läuft, verlängert der Worker seine Lease für die Aktivität. Bei Strg+C
oder SIGTERM schließt er sie erst ab und meldet das Ergebnis.

**Werttypen.** Werte behalten ihren Typ und Maps die Reihenfolge ihrer Member.
Python verwendet `int`, `float`, `str` und `bytes`. In Bash und auf der
Befehlszeile beider Clients gilt:

- `7` ist eine Ganzzahl und `7.0` eine Dezimalzahl. jq lässt das `.0` beim
  Rechnen weg, sodass `14 / 2` die Ganzzahl `7` ergibt. Mit der Funktion `double`
  aus `avro_json.sh` bleibt ein Ergebnis eine Dezimalzahl:
  `jq "$AVRO_JSON .[0] / 2 | double"`.
- Bytes werden als `{"$type": "bytes", "base64": "AP8="}` geschrieben.

`start` eines Clients sendet einfaches JSON. Es kann keine Bytes übertragen, und
ein leeres Objekt, `{}`, erreicht den Workflow als leeres Array.

**Wann Sie stattdessen ein SDK verwenden.** Ein erzeugter Workflow-Worker eignet
sich für eine feste Abfolge von Aktivitäten. Er führt kein Replay von
Workflow-Code aus. Signale, Timer, parallele Schritte, untergeordnete Workflows
und versionierte Änderungen brauchen daher ein SDK. Das gilt auch für Werte
oberhalb des Schwellenwerts, den der Namespace für den
[externen Payload-Speicher](/docs/features/external-payload-storage/) festlegt:
Diese Skripte können sie nicht lesen und halten mit einer Meldung an, wenn sie
auf einen solchen Wert treffen.

## Worker-Protokollbefehle {#worker-protocol-commands}

Diese Befehle sind Protokollwerkzeuge auf niedriger Ebene für Diagnose,
Smoke-Tests und Worker-Experimente ohne SDK. Normale Worker sollten die
Worker-Schleife ihres SDK oder ein Skript aus [`dw scaffold`](#scaffold)
verwenden.

| Befehl | Zweck | Wichtige Optionen |
| --- | --- | --- |
| `dw workflow-task:poll <worker-id>` | Einen Workflow-Task abfragen. | `--task-queue`, `--build-id`, `--poll-request-id`, `--history-page-size`, `--accept-history-encoding`, `--registration-token`, `--json` |
| `dw workflow-task:history <task-id> <page-token>` | Nächste Historienseite eines geleasten Workflow-Tasks abrufen. | `--lease-owner`, `--attempt`, `--registration-token`, `--json` |
| `dw workflow-task:complete <task-id> <attempt>` | Einen Workflow-Task mit einem JSON-Ergebnis oder Befehlsnutzlasten abschließen, gesendet als Avro-Payloads. | `--lease-owner`, `--complete-result`, `--command`, `--registration-token`, `--json` |
| `dw workflow-task:fail <task-id> <attempt>` | Workflow-Task-Ausführungsfehler zur Wiederholung oder Diagnose melden. Anders als Task-Abschluss mit `fail_workflow`. | `--lease-owner`, `--message`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw query-task:poll <worker-id>` | Einen gerouteten Workflow-Abfrage-Task abfragen und leasen. | `--task-queue`, `--json` |
| `dw query-task:complete <query-task-id> <attempt>` | Geleasten Abfrage-Task mit JSON-Ergebnis und passender Envelope abschließen. | `--lease-owner`, `--result`, `--registration-token`, `--json` |
| `dw query-task:fail <query-task-id> <attempt>` | Fehler eines geleasten Abfrage-Tasks mit maschinenlesbarem Grund melden. | `--lease-owner`, `--message`, `--reason`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw activity-task:poll <worker-id>` | Einen Aktivitäts-Task abfragen und leasen. | `--task-queue`, `--build-id`, `--poll-request-id`, `--registration-token`, `--json` |
| `dw activity:complete <task-id> <attempt-id>` | Einen geleasten Aktivitätsversuch mit einem JSON-Ergebnis abschließen, gesendet als Avro-Payload. | `--lease-owner`, Eingabeoptionen, `--registration-token`, `--json` |
| `dw activity:fail <task-id> <attempt-id>` | Einen geleasten Aktivitätsversuch als fehlgeschlagen melden. | `--lease-owner`, `--message`, `--type`, `--non-retryable`, `--details`, `--registration-token`, `--json` |

Verwenden Sie `workflow-task:fail` für workerseitige Ausführungsfehler wie
Replay-Abweichungen oder Deserialisierungsfehler. Es zielt auf
`POST /worker/workflow-tasks/{taskId}/fail`. Den Workflow durch einen
Workflow-Befehl scheitern zu lassen, ist eine getrennte Aufgabe und erfolgt
über `workflow-task:complete` mit passender Befehlsnutzlast.

`query-task:poll`, `query-task:complete` und `query-task:fail` bedienen die
geroutete Abfrage-Worker-Oberfläche unter `/worker/query-tasks/…`. Normale
Worker beziehen Abfrage-Tasks über ihren SDK-Abfrage-Handler. Die CLI dient
Diagnose, CLI-/SDK-Paritätsprüfungen und Worker-Experimenten ohne SDK.
Abfrage-Task-Fehler verwenden standardmäßig `--reason=query_rejected`.
Verwenden Sie einen stabilen Grund wie `unknown_query`, `decode_failure` oder
eine laufzeitspezifische Kennung, damit Aufrufer erwartete Ablehnungen von
Laufzeitfehlern unterscheiden können. Der native Server routet Abfragen nur an
Worker, die die Capability `query_tasks` registrieren. Registrieren Sie einen
CLI-Worker daher mit `--capability=query_tasks`, bevor er Abfrage-Tasks abfragt.

### Worker-Registrierungstoken {#worker-registration-token}

Ab nativem Server 3.50.0 wird eine Lease-Anfrage abgelehnt, wenn sie nicht das
aktuelle Worker-Registrierungstoken des Lease-Owners enthält. Das gilt auch für
den Entwicklungs-Server, den `dw server:start-dev` ausführt. Lease-Anfragen
senden die Befehle `workflow-task:complete`, `workflow-task:fail`,
`workflow-task:history`, `activity:complete`, `activity:fail`,
`query-task:complete` und `query-task:fail`; auch `worker:heartbeat` benötigt es. Ohne das Token antwortet der Server
mit `409 lease_credential_mismatch`. CLI 2.17.1 und neuer senden es aus
`--registration-token` oder, wenn die Option fehlt, aus der Umgebungsvariable
`DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN`. Auch `workflow-task:poll` und
`activity-task:poll` senden es.

Das Token ist das `registration_token`, das `worker:register` zurückgibt. Die
menschenlesbare Ausgabe zeigt es an, und `--json` enthält es:

```bash
export DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN=$(dw worker:register cli-worker \
  --task-queue=orders --workflow-type=orders.Checkout --capability=query_tasks \
  --json | jq -r .registration_token)
dw workflow-task:poll cli-worker --task-queue=orders --json
```

Eine erneute Registrierung derselben Worker-ID ersetzt das Token, und das alte
funktioniert nicht mehr. Geben Sie jedem laufenden Worker eine eigene ID. Der Server bietet einer Registrierung, die sich 30
Sekunden lang nicht gemeldet hat, keine Tasks mehr an. Ab CLI 2.18.0 meldet
`dw worker:heartbeat` den Worker als aktiv; mit `--interval` wiederholt der
Befehl die Meldung, bis er unterbrochen oder ein Heartbeat abgelehnt wird.
Lassen Sie einen solchen Befehl im Hintergrund laufen, während Sie den Worker
von Hand steuern:

```bash
dw worker:heartbeat cli-worker --interval=10 &
```

Workflow-Ergebnisse, Aktivitätsargumente und -ergebnisse, Fehlerdetails und
Abfrageergebnisse sind Avro-Payloads. Ab CLI 2.18.0 nimmt `dw` sie als JSON
entgegen und kodiert jedes davon mit dem Codec des Rust-SDK in eine
`{"codec":"avro","blob":"..."}`-Envelope, wie es die SDKs tun. Das betrifft
`--complete-result`, die Payload-Felder jedes `--command`, die Eingabe von
`activity:complete`, `activity:fail --details` und `query-task:complete --result`.
Ein ohne Ergebnis abgeschlossener Workflow-Task liefert null. Eine explizite
Envelope, etwa die `arguments`-Envelope eines geleasten Tasks, wird unverändert
gesendet:

```bash
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker \
  --command='{"type":"schedule_activity","activity_type":"orders.charge","arguments":["order-42"],"queue":"orders"}'
dw activity:complete TASK_ID ATTEMPT_ID --lease-owner=cli-worker --input='{"charged":true}'
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker --complete-result='{"total":42}'
```

### Historienseiten von Workflow-Tasks {#workflow-task-history-pages}

`workflow-task:history` ist der CLI-Diagnosewrapper für den
Worker-Plane-Historienseitenendpunkt. Verwenden Sie ihn erst, nachdem
`workflow-task:poll` einen geleasten Workflow-Task mit `next_history_page_token`
liefert. Normale Worker sollten zusätzliche Historienseiten durch ihr SDK abrufen lassen.

<!-- docs-example id="cli.workflow-task-history.command" -->
```bash
dw workflow-task:history workflow-task-01 history-page-2 \
  --lease-owner=python-worker-1 \
  --attempt=2 \
  --json
```

Die JSON-Ausgabe ist die Server-Antwort ohne Feldumbenennung:

<!-- docs-example id="cli.workflow-task-history.response" -->
```json
{
  "history_events": [
    {"event_id": 2, "event_type": "ActivityScheduled", "payload": {}}
  ],
  "total_history_events": 4,
  "next_history_page_token": "history-page-3"
}
```

Automatisierung sollte `history_events`, `total_history_events` und
`next_history_page_token` lesen. Der Worker-Historienendpunkt verwendet nicht
die Control-Plane-Laufhistorienfelder `events` oder `next_page_token`.

## Namespace- und Suchattributbefehle {#namespace-and-search-attribute-commands}

| Befehl | Zweck | Wichtige Optionen |
| --- | --- | --- |
| `dw namespace:list` | Namespaces auflisten. | globale Ausgabeoptionen |
| `dw namespace:create <name>` | Namespace erstellen. | `--description`, `--retention`, `--json` |
| `dw namespace:describe <name>` | Einen Namespace beschreiben. | `--json` |
| `dw namespace:update <name>` | Namespace-Metadaten aktualisieren. | `--description`, `--retention`, `--json` |
| `dw namespace:set-storage-driver <name> <driver>` | Externe Nutzlastspeicherrichtlinie des Namespace für codierte Nutzlasten oberhalb der Auslagerungsschwelle konfigurieren. | `--threshold-bytes`, `--uri`, `--disable`, `--json` |
| `dw storage:test` | Eine kleine Inline- und eine große ausgelagerte Nutzlast über die gewählte Namespace-Speicherrichtlinie oder einen Treiber-Override schreiben und zurücklesen. | `--driver=local`, `--small-bytes`, `--large-bytes`, globale Optionen, `--json` |
| `dw search-attribute:list` | Suchattribute auflisten. | globale Ausgabeoptionen |
| `dw search-attribute:create <name> <type>` | Suchattribut registrieren. | `--json` |
| `dw search-attribute:delete <name>` | Suchattribut löschen. | `--json` |

Suchattributtypen sind serverkompatible Werte wie `keyword`, `text`, `int`,
`double`, `bool`, `datetime` und `keyword_list`.

Befehle für externen Nutzlastspeicher rufen die Namespace-Speicher-API des
Servers auf. Der Server speichert externe Nutzlasten nur mit dem Treiber
`local`, in einem Dateisystemverzeichnis, das `--uri` als `file://`-URI angibt.
Ohne `--uri` verwendet der Server `storage/app/external-payloads/<namespace>`
unterhalb seines Arbeitsverzeichnisses. Binden Sie in einer Bereitstellung mit
mehreren Knoten ein gemeinsames Verzeichnis unter demselben Pfad in jeden
Server-Prozess ein. `--disable` erhält den Richtliniendatensatz und
verhindert neue Auslagerungen.

`dw` akzeptiert für `namespace:set-storage-driver` und `storage:test --driver`
nur den Treiber `local`. Ab CLI 2.35.0 lehnt es jeden anderen Treiber,
einschließlich `s3`, `gcs` und `azure`, mit `driver must be one of: local.` ab
und lehnt einen Wert für `--disk`, `--bucket`, `--prefix`, `--region`,
`--endpoint` oder `--auth-profile` ab. Beide Ablehnungen enden mit Exit-Code 1
und senden keine Anfrage. Frühere CLI-Versionen haben sie gesendet: Der Server
lehnt eine Richtlinie, die einen anderen Treiber nennt, mit
`422 development_external_storage_driver_unqualified` ab, übernimmt aus einer
`local`-Richtlinie nur `--uri` und beantwortet `storage:test --driver` für jeden
Treiber außer dem des Namespace mit `storage_driver_unavailable`.

Beispiele:

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=2097152 \
  --json

dw storage:test --namespace=billing --large-bytes=2097152 --json
dw storage:test --namespace=billing --driver=local --small-bytes=128 --large-bytes=3145728 --json
```

Im JSON-Modus liefert `namespace:set-storage-driver` die Namespace-Nutzlast mit
ihrer `external_payload_storage`-Richtlinie. `storage:test` liefert den
Diagnosestatus und die Ergebnisobjekte `small_payload` und `large_payload`.
Automatisierung sollte nach diesen Feldern verzweigen, statt die Tabelle auszuwerten.

Die Diagnose ist auch die schnellste Betriebsprüfung des Referenz-Envelope-Vertrags.
Ein bestandener Test der großen Nutzlast belegt, dass die Richtlinie codierte
Bytes schreiben, eine Referenz
`durable-workflow.v2.external-payload-reference.v1` zurückgeben, das Objekt
zurücklesen und `size_bytes` plus `sha256` prüfen kann. Behandeln Sie eine
fehlgeschlagene Diagnose als Speicherrichtlinienproblem, bevor Workflows über
diesen Namespace Nutzlasten auslagern dürfen.

## Systembefehle {#system-commands}

Systembefehle bieten Server-Wartungsdurchläufe als explizite skriptfähige Operationen.

| Befehl | Zweck | Wichtige Optionen |
| --- | --- | --- |
| `dw system:repair-status` | Workflow-Reparaturrückstau/-status zeigen. | `--json` |
| `dw system:repair-pass` | Einen Reparaturdurchlauf ausführen. | `--run-id`, `--limit`, `--json` |
| `dw system:activity-timeout-status` | Rückstau/Status von Aktivitäts-Timeouts zeigen. | `--json` |
| `dw system:activity-timeout-pass` | Einen Aktivitäts-Timeout-Durchlauf ausführen. | `--task-id`, `--limit`, `--json` |
| `dw system:retention-status` | Aufbewahrungsrückstau/-status zeigen. | `--json` |
| `dw system:retention-pass` | Einen Aufbewahrungsbereinigungsdurchlauf ausführen. | `--run-id`, `--limit`, `--json` |

Verwenden Sie in Betriebsanleitungen Statusbefehle vor Durchlaufbefehlen,
damit der Betrieb den ausstehenden Umfang vor Änderungen am Server-Zustand sieht.

## Schemabefehle {#schema-commands}

| Befehl | Zweck | Wichtige Optionen |
| --- | --- | --- |
| `dw schema:list` | Veröffentlichte maschinenlesbare Schemas auflisten. | keine Server-Verbindung nötig |
| `dw schema:show <command-name>` | Mitgeliefertes JSON Schema einer Befehlsausgabe zeigen. | `--output=json\|jsonl`; keine Server-Verbindung nötig |
| `dw schema:manifest` | Schemamanifest zeigen. | keine Server-Verbindung nötig |

Schemabefehle helfen, wenn ein KI-Client oder CI-Job den aktuellen
Control-Plane-, Antwort- oder Ausgabevertrag ohne Auswertung von Prosadokumentation
benötigt. Das [aktuelle v4-Manifest](https://durable-workflow.github.io/cli-json-envelopes/v4/manifest.json)
bindet jede JSON-Envelope und jedes JSONL-Schema auf Datensatzebene über
öffentlichen Resolver und Hash. Seine Workflow-Start-/Lauf- und
Abfrage-/Update-Nutzlastfelder akzeptieren nur `avro`. Das aufbewahrte
[v3-Manifest](https://durable-workflow.github.io/cli-json-envelopes/v3/manifest.json)
und [v2-Manifest](https://durable-workflow.github.io/cli-json-envelopes/v2/manifest.json)
bleiben für an Revisionen gebundene Verbraucher mit ursprünglichen Bytes verfügbar.

## Ausgabe- und Exit-Vertrag {#output-and-exit-contract}

Verwenden Sie `--output=json` für ein Objekt und `--output=jsonl`, wenn ein
Listenbefehl einen Stream-Prozessor speist. Menschliche Tabellen dürfen sich
verbessern. JSON-Feldnamen bilden den Automatisierungsvertrag.

Alle Befehle verwenden die im [CLI-Leitfaden](/docs/polyglot/cli#exit-codes)
dokumentierten stabilen Exit-Codes:

| Code | Bedeutung |
| --- | --- |
| `0` | Erfolg. |
| `1` | Befehl lief, scheiterte aber allgemein. |
| `2` | Ungültige lokale Verwendung oder Validierungsfehler. |
| `3` | Netzwerk- oder Transportfehler. |
| `4` | Authentifizierungs- oder Autorisierungsfehler. |
| `5` | Ressource nicht gefunden. |
| `6` | Serverseitiger `5xx`-Fehler. |
| `7` | Timeout. |
| `8` | Kompatibilitätsfehler: Der Befehl hat abgelehnt, bevor die Anfrage gesendet wurde. |
| `9` | Ein Befehlsschlüssel für ein Signal oder Update benennt bereits einen anderen Befehl (`request_id_conflict`, CLI 2.11.0+). |
| `10` | Ein Befehlsschlüssel für ein Signal oder Update entspricht einer mehrdeutigen Legacy-Identität (`request_id_ambiguous`, CLI 2.11.0+). |

Sammeln Sie für Support-Pakete `dw doctor --output=json`,
`dw server:info --output=json` und `dw debug workflow <workflow-id> --output=json`.

## Verwandte Leitfäden {#related-guides}

- [CLI](./cli.mdx) erklärt Installation, Profileinrichtung und Exit-Codes.
- [Server](./server.md) dokumentiert die von servergestützten Befehlen aufgerufene HTTP-Control-Plane.
- [Client- und Worker-Fähigkeiten](./cli-python-parity.md) vergleicht die Client-
  und Worker-Oberflächen von CLI, Go, PHP, Python, Rust und TypeScript.
