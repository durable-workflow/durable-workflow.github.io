---
sidebar_position: 17
title: Versionskompatibilität
description: Kanonischer Vertrag für Kompatibilität und Veröffentlichungsautorität der öffentlichen Durable-Workflow-Schnittstellen.
tags:
  - compatibility
  - operations
  - protocols
  - api-stability
keywords:
  - Versionskompatibilität
  - maßgebliche Kompatibilität
  - Veröffentlichungsautorität
  - Stabilitätsstufen
  - Protokollmanifeste
  - Control-Plane-Version
  - Worker-Protokollversion
  - Stabilitätsvertrag der Schnittstellen
---

import PublicAuthorityIdentity from '@site/src/components/PublicAuthorityIdentity';
import WorkerProtocolAuthorityRoles from '@site/src/components/WorkerProtocolAuthorityRoles';
import protocolCatalog from '@site/static/platform-protocol-specs.json';

# Versionskompatibilität {#version-compatibility}

Diese Seite ist der **kanonische Vertrag für Kompatibilität und Veröffentlichungsautorität** der öffentlichen Durable-Workflow-Plattform. Sie ist die einzige maßgebliche Quelle dafür:

- welche Schnittstellen öffentlich sind,
- welche Stabilitätsstufe jede öffentliche Schnittstelle hat,
- welche Änderungen in einer Patch-, Neben- oder Hauptversion ausgeliefert werden dürfen,
- ob ein Feld Vertragsbestandteil oder ausschließlich diagnostisch ist,
- und welches Protokoll zur Versionsaushandlung Clients verwenden, um sicher abzulehnen, wenn der Server eine Schnittstelle ausweist, die sie nicht unterstützen.

Paketspezifische Stabilitätsdokumente wie `docs/api-stability.md` im Repository `durable-workflow/workflow`, die `dw`-CLI-Referenz und die Waterline-Operator-API-Seite sind dieser Seite **nachgeordnet**. Sie ergänzen unter diesen Regeln paketbezogene Details. Bei Widersprüchen gilt diese Seite, und die Abweichung ist ein Fehler im paketspezifischen Dokument.

Derselbe Vertrag wird maschinenlesbar veröffentlicht, damit SDKs, Servermanifeste und CI-Prüfungen sich gegen eine gemeinsame maßgebliche Quelle validieren können:

- Ein eingefrorener Spiegel des Manifests in diesem Repository unter `static/compatibility-contract.json`, Schema `durable-workflow.v2.surface-stability.contract`, Version `9`.
- Die PHP-Klasse `Workflow\V2\Support\SurfaceStabilityContract`. PHP Server 2.x exportierte sie als `surface_stability_contract` im Antwortinhalt von `GET /api/cluster/info`. Der native Server veröffentlicht sie nicht.

Eine Veröffentlichung, die eine unten aufgeführte Schnittstelle verändert, etwa Stabilitätsstufe, Feldmenge oder Regeln für inkompatible Änderungen, muss diese Seite, den JSON-Spiegel, das PHP-Manifest und alle paketspezifischen Stabilitätsdokumente gemeinsam aktualisieren. Die Dokumentations-CI prüft, dass der JSON-Spiegel byte-identisch mit `resources/compatibility-contract.json` im Workflow-Paket ist, dass jeder Eintrag im Katalog der Protokollspezifikationen eine hier deklarierte Familie nennt und dass das OpenAPI-Dokument des Worker-Protokolls so verhandelt, wie es die Familie `worker_protocol` festlegt. Die redaktionelle Übereinstimmung dieser Seite mit dem Manifest bleibt eine ausdrückliche Aufgabe der Veröffentlichungsprüfung.

## Ergänzung: Katalog der Plattform-Protokollspezifikationen {#companion-platform-protocol-spec-catalog}

Diese Seite bestimmt, *welche* Schnittstellen öffentlich sind und *wie* sie sich ändern dürfen. Der zugehörige Katalog [Protokollspezifikationen der Plattform](/docs/platform-protocol-specs) bestimmt, *wo* die normative maschinenlesbare Spezifikation jeder Schnittstelle liegt, *welches Format* sie verwendet (OpenAPI für HTTP-APIs, JSON Schema für Objektfamilien, AsyncAPI für Ereignisstromsemantik), *welches Repository* sie verantwortet, welche Objektfamilien sie regelt und welche öffentliche URL das Artefakt auflöst. SDK-Autoren, Agenten und Operatoren sollten gegen den Spezifikationskatalog validieren, statt Prosa erneut auszuwerten oder repositorylokale Implementierungsdetails zu verwenden.

Der Katalog ist unter `https://durable-workflow.github.io/platform-protocol-specs.json` veröffentlicht. PHP Server 2.x wies ihn zusätzlich als `platform_protocol_specs` in `GET /api/cluster/info` aus. Der native Server tut das nicht.

<PublicAuthorityIdentity
  manifest={protocolCatalog}
  manifestUrl="https://durable-workflow.github.io/platform-protocol-specs.json"
/>

Jedes `surface_family` eines Katalogeintrags muss im obigen Vertrag existieren. Die CI der Dokumentationswebsite validiert den Katalog, löst jede öffentliche Spezifikations-URL auf und lehnt repositorylokale Autoritätsfelder ab.

<WorkerProtocolAuthorityRoles />

Jeder Plattform-Protokollkatalogeintrag ist als `published` markiert. Mit Katalogversion 19 beschreibt das Schema `cluster_info_envelope` die Hülle des nativen Servers statt der von PHP Server 2.x, eine inkompatible Änderung. Katalogversion 18 hat den Eintrag `invocable_carrier_execution` entfernt. Er beschrieb den Aktivitäts-Transportadapter von PHP Server 2.x: Der native Server veröffentlicht dessen Ermittlungspfad `worker_protocol.invocable_carrier_contract` nicht und lehnt Aktivitäts-Handler-Zuordnungen ab. Siehe [Aufrufbarer HTTP-Transportadapter](/docs/polyglot/invocable-carrier). Jeder verfügbare Eintrag verlinkt direkt ein öffentliches OpenAPI-, AsyncAPI- oder JSON-Schema-Dokument. Das Schema [`cluster_info_envelope`](/docs/platform-protocol-specs#cluster-info-envelope-notes) legt die Antwort von `GET /api/cluster/info` des nativen Servers fest.

## Veröffentlichter Laravel-Support {#laravel-support}

Wählen Sie das Paketrelease vor dem Vergleich der PHP- und Laravel-Anforderungen.
Das eingebettete Paket und das Service-Modus-SDK haben eigene Supportverträge.
Die eingebetteten Zeilen dienen bestehenden Anwendungen: Die eingebettete Bibliothek ist eingefroren
und erhält Sicherheitskorrekturen, aber keine neuen Funktionen. Um eine Anwendung auf die
Laravel-Bridge des PHP-SDK umzustellen, folgen Sie
[Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/).

| Paketlinie | PHP | Laravel |
| --- | --- | --- |
| Eingebettetes Workflow 2.51.1 und später | PHP 8.2+ in 8.x; PHP 8.3+ für Laravel 13 | `^12.77.0` oder `^13.46.0` |
| Eingebettetes Workflow 2.49.0 bis 2.51.0 | PHP 8.2+ in 8.x; PHP 8.3+ für Laravel 13 | `^12.74.0` oder `^13.44.1` |
| Eingebettetes Workflow 2.48.2 bis 2.48.4 | PHP 8.2+ in 8.x; PHP 8.3+ für Laravel 13 | `^12.74.0` oder `^13.43.0` |
| Eingebettetes Workflow 2.28.1 bis 2.48.1 | PHP 8.2+ in 8.x; PHP 8.3+ für Laravel 13 | `^12.72.0` oder `^13.41.0` |
| Eingebettetes Workflow 2.20.5 | PHP `^8.1`, zusätzlich gilt das Framework-Minimum | `^10.50.4`, `^11.56.1`, `^12.69.0` oder `^13.30.0` |
| Veröffentlichtes PHP-SDK 3.51.0 und später | Reines SDK PHP `^8.1`; die Laravel-Bridge benötigt PHP `^8.2` und für Laravel 13 PHP 8.3+ | `^12.77.0` oder `^13.46.0` |
| Veröffentlichtes PHP-SDK 3.14 | Reines SDK PHP `^8.1`; die Laravel-Bridge benötigt PHP `^8.2` und für Laravel 13 PHP 8.3+ | `^12.69.0` oder `^13.30.0` |
| PHP-SDK 3.9.5 | Reines SDK PHP `^8.1`; die Laravel-Bridge beachtet ebenfalls das Framework-Minimum | `^10.50.4`, `^11.56.1`, `^12.69.0` oder `^13.30.0` |

Die älteren Zeilen dokumentieren die Anforderungen ihrer benannten Versionen.

Maßgeblich sind der [veröffentlichte eingebettete Upgrade-Vertrag](https://github.com/durable-workflow/workflow/blob/2.51.1/resources/laravel-embedded-upgrade-contract.json)
und die jeweilige `composer.json`. Das aktuelle eingebettete Release wurde mit
Laravel 12/PHP 8.2–8.4 und Laravel 13/PHP 8.3–8.4 geprüft. Es entfernt PHP 8.1
und Laravel 10/11. Die [historische stabile v1-Anleitung](/docs/1.x/installation/)
und die [eigenen PHP-SDK-Anforderungen](https://php.durable-workflow.com/) bleiben getrennt.

Workflow 2.51.1 und PHP-SDK 3.51.0 heben die Laravel-Mindestversionen auf
12.77.0 und 13.46.0 an, die Releases mit den Framework-Korrekturen für zehn
Laravel-Sicherheitshinweise. Workflow 2.51.1 enthält keine Codeänderungen,
daher fügt ein Upgrade von 2.51.0 keine Datenbankmigration hinzu.
Aktualisieren Sie Laravel vor Workflow.

Workflow 2.48.2 hob die Laravel-Mindestversionen auf 12.74.0 und 13.43.0 an,
die Releases mit zwei Sicherheitskorrekturen des Frameworks. Laufzeit- und
Schemadateien sind mit 2.48.1 identisch, daher fügt ein Upgrade von 2.48.1
keine Datenbankmigration hinzu. Das eigenständige Waterline-2.25.4-Image
enthält Laravel 12.75.0.

Workflow 2.28.1, ein reines Sicherheitsupdate, hob die Laravel-Mindestversionen
auf 12.72.0 und 13.41.0 an. Laufzeit- und Schemadateien sind mit 2.28.0
identisch, daher fügt ein Upgrade von 2.28.0 keine Datenbankmigration hinzu.
Die [Verifikation des veröffentlichten Pakets und fünf Upgrade-/Rollback-Abläufe](https://github.com/durable-workflow/workflow/pull/1141#issuecomment-6871390667)
qualifizieren dieses Paket.

Aktualisieren Sie PHP und Laravel zuerst auf eine unterstützte Kombination.
Solange das nicht möglich ist, hält `~2.20.5` Composer in der 2.20-Patchlinie,
ohne unbefristete Wartung zu versprechen. `^2.0` kann eine spätere Minor-Version
wählen, sobald die Plattform sie zulässt. Bewahren Sie die ursprüngliche
Laufzeit offener v1-Läufe und folgen Sie
[Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption) für Drain oder Koexistenz. Eine geänderte Composer-Anforderung migriert keinen
dauerhaften Verlauf.

PHP-SDK 3.10 hat die Laravel-Bridge für den Service-Modus auf dieselben PHP- und
Laravel-Mindestversionen wie Workflow 2.21 angehoben und den Support für
Laravel 10/11 entfernt; 3.11 bis 3.14 behalten sie bei. Ihr Provider verweigert nicht
unterstützte oder unbekannte Framework- und PHP-Versionen, bevor er
Konfiguration, Clients oder Worker registriert. Bestehende Anwendungen mit
SDK 3.9.x behalten ihren eigenen Vertrag, während die Plattform aktualisiert
wird. Siehe die [Upgrade-Hinweise zum PHP-SDK](./polyglot/php.md#upgrade-to-3-10-and-3-11).

Workflow 2.22 fügt keine Datenbankmigration hinzu und behält die
Mindestversionen von 2.21 bei. Sein eingebettetes Worker-Protokoll kündigt `1.22`
an und akzeptiert weiterhin Anfragen mit `1.20`. `1.22` ergänzt eine optionale
Frist pro Vorkommen, die externe Aufrufer für Bedingungswartevorgänge anfordern
können; der eingebettete Runner behält sein bisheriges Warteverhalten bei.
Sobald ein Workflow diese Richtlinie verwendet hat, ist ein Rollback auf ein
früheres Workflow-Release nur durch Wiederherstellen einer vor dem Upgrade
erstellten Sicherung möglich. Ältere Releases können die Richtlinie verwerfen
und die Wartekette durcheinanderbringen; ein erneutes Upgrade repariert diesen
Verlauf nicht. Siehe das
[Changelog zu 2.22.0](https://github.com/durable-workflow/workflow/blob/2.22.0/CHANGELOG.md).

Workflow 2.23 und 2.24 behalten die Mindestanforderungen von 2.21 und das eingebettete Worker-Protokoll `1.22` bei. 2.23 fügt keine Datenbankmigration hinzu. 2.24 fügt eine hinzu, führen Sie beim Upgrade also `php artisan migrate` aus. Sie ergänzt `activity_attempts` um die nullbaren Spalten `last_heartbeat_progress`, `last_heartbeat_progress_at` und `last_heartbeat_recorded_at`, ohne Backfill. Vor dem Upgrade zu prüfende Verhaltensänderungen:

- Ab 2.24 schreibt ein Heartbeat ein `ActivityHeartbeatRecorded`-Ereignis nur, wenn sich sein Fortschritt geändert hat, höchstens einmal pro max(Heartbeat-Timeout, 60 Sekunden). Siehe [Heartbeats](./features/heartbeats.md).
- Ab 2.24 löst das Anlegen eines Zeitplans mit einer bereits vergebenen ID, auch der eines gelöschten oder ausgeschöpften Zeitplans, `ScheduleAlreadyExistsException` aus, und das erneute Anwenden eines unveränderten Zeitplans zeichnet nichts auf.
- Ab 2.23.1 lässt eine neue Aktivität mit `maxAttempts` unter 1 die Ausführung fehlschlagen, statt einmal zu laufen. Für unbegrenzte Versuche lassen Sie `maxAttempts` weg und setzen `$tries` der Aktivitätsklasse auf 0. Früher aufgezeichnete Historien werden weiterhin abgespielt.
- Ab 2.23.1 läuft die eingebettete Saga-Kompensation unter einem Abbruchschutz, und ein Update, das angenommen wird, während die Ausführung endet, erhält trotzdem sein Ergebnis.

Siehe die Versionshinweise zu [2.23.0](https://github.com/durable-workflow/workflow/releases/tag/2.23.0), [2.23.1](https://github.com/durable-workflow/workflow/releases/tag/2.23.1), [2.23.2](https://github.com/durable-workflow/workflow/releases/tag/2.23.2) und [2.24.0](https://github.com/durable-workflow/workflow/releases/tag/2.24.0).

Workflow 2.25 und 2.26 behalten die Mindestanforderungen von 2.21 und das eingebettete Worker-Protokoll `1.22` bei. 2.25 fügt keine Datenbankmigration hinzu. 2.26 fügt eine hinzu, führen Sie beim Upgrade also `php artisan migrate` aus. Sie legt die Tabelle `workflow_child_supervisions` an. Vor dem Upgrade zu prüfende Änderungen:

- Ab 2.26 übergibt ein Elternworkflow, der mit Continue-as-new fortgesetzt wird, während von ihm gestartete Kinder noch offen sind, diese an den fortgesetzten Lauf. Der letzte Lauf der Kette wendet ihre Parent-close-Richtlinie an, und ein fehlschlagendes Kind wird weiterhin nach seiner aufgezeichneten Wiederholungsrichtlinie wiederholt. Siehe [Continue-as-new und offene Kinder](./features/child-workflows.md#continue-as-new-and-open-children).
- Ab 2.26 sperren die Migrationen früherer Releases, die bestehende Zeilen befüllen (`2026_07_13`, `2026_09_24`, `2026_09_29` und `2026_10_11`), die Tabelle nicht mehr für den gesamten Backfill. Sie fügen zuerst die Spalte hinzu, befüllen die Zeilen in kleinen Stapeln und bauen anschließend ihre Indizes auf, ohne Schreibzugriffe zu blockieren. Wird eine davon unterbrochen, führen Sie `php artisan migrate` erneut aus. Installationen, die sie bereits ausgeführt haben, sind nicht betroffen.
- Ab 2.26 verwendet Redrive einen untergeordneten Workflow wieder, der vor dem Fehler abgeschlossen wurde. Releases vor 2.26 spielen einen solchen Nachfolger nach dem wiederverwendeten Kind mit einer anderen Workflow-Zeit ab. Halten Sie Worker daher auf 2.26 oder neuer, sobald ein solcher existiert. Siehe [Fehlgeschlagenen Lauf per Redrive fortsetzen](./failures-and-recovery.md#redrive).
- Ab 2.26 lesen `historyBudgetAtStep()` und `shouldContinueAsNewAtStep()` das Historienbudget bei jedem Replay gleich. Verwenden Sie sie in Schleifen. Siehe [Historienbudget](./features/continue-as-new.md#history-budget).
- Ab 2.25 löst das Überschreiten einer festen Obergrenze für Memos oder Suchattribute `StructuralLimitExceededException` statt `InvalidArgumentException` aus, und der Standardwert von `memo_size_bytes` ist 65.536. Siehe [Strukturelle Grenzen](./constraints/structural-limits.md).

Siehe die Versionshinweise zu [2.25.0](https://github.com/durable-workflow/workflow/releases/tag/2.25.0) und [2.26.0](https://github.com/durable-workflow/workflow/releases/tag/2.26.0).

Workflow 2.27 behält die Mindestanforderungen von 2.21 und das eingebettete Worker-Protokoll `1.22` bei und fügt keine Datenbankmigration hinzu. Vor dem Upgrade zu prüfende Änderungen:

- Ab 2.27 repariert und führt eine eingebettete App Arbeit nur in ihren eigenen Namespaces aus. Startet, plant oder signalisiert die App Workflows in anderen Namespaces als `DW_V2_NAMESPACE`, führen Sie alle in `DW_V2_NAMESPACES` auf. Ein Prozess, der jeden Namespace bedient, setzt `DW_V2_ALL_NAMESPACES=true`. Siehe [Welche Namespaces eine App ausführt](./configuration/options.md#namespace-allowlist).
- Ab 2.27 kostet der Abschluss eines Kindes den Elternworkflow gleich viel Arbeit, egal wie viele Geschwister es gibt. Siehe [Kosten breiter Verzweigungen](./features/child-workflows.md#fan-out-cost).

Siehe die [Versionshinweise zu 2.27.0](https://github.com/durable-workflow/workflow/releases/tag/2.27.0).

Workflow 2.28.0 behält die Mindestanforderungen von 2.21 und das eingebettete Worker-Protokoll `1.22` bei und fügt keine Datenbankmigration hinzu. Vor dem Upgrade zu prüfende Verhaltensänderung:

- Ab 2.28 bricht ein Lauf, der abgeschlossen wird, fehlschlägt oder mit Continue-as-new fortgesetzt wird, die Aktivitäten und Timer, auf die er nie gewartet hat, etwa `select()`-Verlierer, in derselben Transaktion ab, statt sie weiterlaufen zu lassen. Ein verspätetes Ergebnis einer solchen Aktivität wird mit `run_closed` abgelehnt. Braucht ein Workflow die Wirkung eines Verlierers, warten Sie vor der Rückgabe auf ihn. Siehe [Verlierer beim Schließen des Laufs](./features/concurrency.md#selection-losers-at-close).

Siehe die [Versionshinweise zu 2.28.0](https://github.com/durable-workflow/workflow/releases/tag/2.28.0).

## Stabilitätsstufen {#stability-levels}

Jede öffentliche Durable-Workflow-Schnittstelle trägt genau eine dieser Stabilitätsstufen. Die Stufen sind explizit: Eine nicht klassifizierte Schnittstelle ist nicht öffentlich.

| Stufe | Bedeutung | Wann inkompatible Änderungen erlaubt sind |
|-------|---------|-----------------------------------|
| `frozen` | Übertragungsformat oder gespeicherte Struktur, die während der gesamten Workflow-Lebensdauer gleich dekodiert werden muss. Umbenennen, Entfernen oder Umwidmen eines Feldes ist ein Protokollbruch und niemals eine Nebenversionsänderung. | Nur durch Einführung eines **parallelen Primitivs** mit neuem Typnamen. Die ursprüngliche Struktur bleibt unbegrenzt dekodierbar. |
| `stable` | Öffentliche Schnittstelle unter der Semver-Garantie der Plattform. Additive Änderungen erscheinen in Nebenversionen. | Nur in einer Hauptversion. |
| `prerelease` | Funktionsvollständige öffentliche Schnittstelle, die sich vor der entsprechenden Veröffentlichung `1.0.0` / `2.0.0` noch ändern darf. | In klar gekennzeichneten Vorabversionen, mit Hinweis in den Veröffentlichungshinweisen. |
| `experimental` | Öffentliche, aber instabile Schnittstelle. Änderungen sind in jeder Veröffentlichung einschließlich Patches möglich. Aufrufer müssen über das experimentelle Kennzeichen der Schnittstelle ausdrücklich zustimmen. | In jeder Veröffentlichung, mit Hinweis in den Veröffentlichungshinweisen. |

Das Workflow-PHP-Paket ist für seine eigenen `@experimental`-Klassen, etwa die API für Geschäftszustandsautomaten und den nativen Kindstart, strenger als diese Untergrenze: Sie können sich in einem Minor-Release ändern, aber nie inkompatibel in einem Patch-Release. Die [API-Stabilitätshinweise](https://github.com/durable-workflow/workflow/blob/main/docs/api-stability.md#state-machines) des Pakets listen sie auf.

## Öffentliche Schnittstellenfamilien {#public-surface-families}

Dies ist die vollständige Liste öffentlicher Schnittstellenfamilien. Ergänzen, Entfernen oder Neuklassifizieren einer Familie erfordert eine Vertragsänderung: Versionserhöhung von `SurfaceStabilityContract`, diese Seite und der JSON-Spiegel im selben Commit.

| Familie | Stabilität | Maßgebliches Manifest in `/api/cluster/info` | Geltungsbereich |
|--------|-----------|-------------------------------------------|----------------|
| `server_api` | `stable` | `control_plane` | HTTP-API des eigenständigen Servers: Control-Plane-, Namespace-, Zeitplan- und Systemrouten sowie `/api/health`, `/api/ready`, `/api/cluster/info`. Die routenbezogene Version wird durch `control_plane.request_contract` und `control_plane.response.contract` bestimmt. Die übergeordnete Server-`version` ist die Build-Identität und nicht die maßgebliche Quelle der Clientkompatibilität. |
| `worker_protocol` | `stable` | `worker_protocol` | Worker-Plane-HTTP-API, mit der externe SDK-Worker sich registrieren, pollen, Heartbeats senden, Leases für Worker-Sitzungen verwalten und Workflow-, Aktivitäts- und Abfrageaufgaben abschließen oder fehlschlagen lassen. Umfasst die Laufzeitverträge `worker_sessions` und `local_activities` unter `worker_protocol.server_capabilities`. Beim nativen Server enthält `worker_protocol` nur `version`, `server_capabilities` und `negotiation`. PHP Server 2.x veröffentlichte zusätzlich `external_execution_surface_contract`, `external_executor_config_contract`, `invocable_carrier_contract`, `external_task_input_contract` und `external_task_result_contract`; der native Server veröffentlicht keinen davon. |
| `cli_json` | `stable` | Nicht anwendbar (siehe CLI-Referenz) | Die von `dw` ausgegebenen Strukturen `--output=json` und `--output=jsonl`. JSON-Exit-Codes und JSON-Feldnamen sind die dauerhafte Schnittstelle. Die menschenlesbare Form `--output=table` ist Dokumentation, kein Vertrag. |
| `waterline_api` | `stable` | Nicht anwendbar (siehe Waterline-Operator-API) | Waterlines HTTP-API für Beobachtbarkeit unter `/waterline/api/v2/*`, der Engine-Quellvertrag und Dashboard-JSON-Strukturen. Waterline muss zur Hauptversion des Workflow-Pakets passen. |
| `official_sdks` | `stable` | `client_compatibility` | Die offiziellen SDKs: Go `go.durable-workflow.com/sdk`, PHP `durable-workflow/sdk`, Python `durable_workflow`, Rust `durable-workflow` und TypeScript `@durable-workflow/sdk`. Die CLI `dw` ist der offizielle Befehlsclient. Die öffentliche Schnittstelle jedes SDKs wird durch dessen paketspezifisches Stabilitätsdokument bestimmt, das dieser Seite untergeordnet sein muss. |
| `history_event_wire_formats` | `frozen` | Nicht anwendbar (eingefrorene Strukturen; siehe Workflow `docs/api-stability.md`) | Die gespeicherte Struktur jeder Zeile in `workflow_history_events` und `workflow_schedule_history_events`. Sobald ein Workflow ein Ereignis schreibt, muss jedes künftige SDK es mit derselben Feldmenge dekodieren können. |
| `cluster_info_manifests` | `stable` | `client_compatibility`, `control_plane`, `worker_protocol`, `auth_composition_contract`, `principal_attribution_contract`, `service_catalog_read_contract`, `nexus_contract`, `message_streams_contract` | Die durch `GET /api/cluster/info` selbst veröffentlichten Protokollmanifeste. Jedes verschachtelte Manifest trägt seine eigene `version`, alle außer `control_plane` und `worker_protocol` auch ein eigenes `schema`; jedes entwickelt sich nach eigenen Vertragsregeln. Das Entfernen oder Umbenennen eines veröffentlichten Manifestschlüssels ist eine Major-Änderung; neue Schlüssel dürfen in einem Minor-Release hinzukommen. PHP Server 2.x veröffentlichte außerdem `surface_stability_contract`, `coordination_health`, `platform_protocol_specs` und `platform_conformance_suite`; der native Server veröffentlicht keines davon. |

### Paketspezifische Stabilitätsdokumente {#per-package-stability-documents}

Diese Dokumente ergänzen paketbezogene Details unter den Regeln dieser Seite:

- `durable-workflow/workflow` (PHP): [`docs/api-stability.md`](https://github.com/durable-workflow/workflow/blob/main/docs/api-stability.md). Maßgeblich für die PHP-Programmier-API, die serverseitigen Klassen `Support\*` und die eingefrorenen Tabellen der Übertragungsformate von Historienereignissen.
- `durable-workflow/sdk` (PHP): [`README.md`](https://github.com/durable-workflow/sdk-php/blob/main/README.md). Maßgeblich für die frameworkneutrale API für entfernte Clients und Worker aus Packagist.
- `durable-workflow/server`: [`README.md`](https://github.com/durable-workflow/server/blob/main/README.md) und `docs/contracts/*`. Maßgeblich für Anfrage-/Antwortverträge des eigenständigen Servers.
- CLI `dw`: [`/docs/polyglot/cli-reference`](/docs/polyglot/cli-reference). Maßgeblich für JSON-Ausgabestrukturen und Exit-Codes.
- Go-SDK: `README.md` in `durable-workflow/sdk-go`. Maßgeblich für die öffentliche API des Moduls `go.durable-workflow.com/sdk`.
- Python-SDK: `README.md` in `durable-workflow/sdk-python`. Maßgeblich für die öffentliche API des Pakets `durable_workflow`.
- Rust-SDK: `README.md` und `[package.metadata.durable-workflow]` in `durable-workflow/sdk-rust`. Maßgeblich für die öffentliche API der Crate `durable-workflow` und ihre Paketkompatibilitätserklärung.
- TypeScript-SDK: `README.md` und `package.json` in `durable-workflow/sdk-typescript`. Maßgeblich für die öffentliche API des Pakets `@durable-workflow/sdk`.

## Veröffentlichungsregeln {#release-rules}

Diese Regeln gelten für jede obige öffentliche Schnittstellenfamilie. Sie sind im JSON-Spiegel unter `release_rules` wiedergegeben.

### Patchversionen {#patch-releases}

Erlaubt:
- Fehlerkorrekturen, die den dokumentierten Vertrag erhalten
- Dokumentationskorrekturen
- Abhängigkeitsupdates ohne Änderung der öffentlichen Schnittstelle
- Änderungen an als `experimental` markierten Schnittstellen

Verboten:
- Entfernen oder Umbenennen von Feldern, Routen, Befehlen oder Klassen mit `stable` oder `frozen`
- Einschränken akzeptierter Eingaben einer `stable`-Route oder eines `stable`-Befehls
- Ändern der Bedeutung eines bestehenden `stable`-Feldes

### Nebenversionen {#minor-releases}

Erlaubt:
- Ergänzen neuer Felder, Routen, Befehle oder Klassen einer `stable`-Schnittstelle
- Ergänzen neuer optionaler Parameter mit sicheren Standardwerten
- Ergänzen neuer Fähigkeitskennzeichen in Ermittlungsantworten
- Hochstufen einer `prerelease`- oder `experimental`-Schnittstelle auf `stable`

Verboten:
- Entfernen oder Umbenennen von Feldern, Routen, Befehlen oder Klassen mit `stable` oder `frozen`
- Ändern der Bedeutung eines bestehenden `stable`- oder `frozen`-Feldes

### Hauptversionen {#major-releases}

Erlaubt:
- Entfernen, Umbenennen oder Einschränken einer `stable`-Schnittstelle
- Erhöhen der erforderlichen `control_plane.version` oder `worker_protocol.version`
- Aufgeben eines zuvor unterstützten SDK- oder CLI-Versionsbereichs

Erforderlich:
- Ankündigung in Veröffentlichungshinweisen mindestens eine Nebenversion vor der Hauptversion
- soweit möglich, Auslieferung der neuen neben der alten Schnittstelle in einer vorhergehenden Nebenversion, damit Aufrufer vor der Hauptversion migrieren können
- Dokumentation des Migrationswegs im [Migrationsleitfaden](/docs/migration) vor der Veröffentlichung

## Ausschließlich diagnostische und garantierte Felder {#diagnostic-only-versus-guaranteed-fields}

Jedes Feld jeder `stable`- oder `frozen`-Schnittstelle ist entweder **garantiert** oder **ausschließlich diagnostisch**. Dafür gelten unterschiedliche Änderungsregeln:

- **Garantierte Felder** sind Teil des dokumentierten Vertrags. Erzeuger müssen sie weiterhin in der dokumentierten Struktur ausgeben. Verbraucher dürfen sich auf Vorhandensein und Bedeutung verlassen. Entfernen oder Umbenennen eines garantierten Feldes einer `stable`-Schnittstelle ist eine Hauptversionsänderung.
- **Ausschließlich diagnostische Felder** dienen menschlicher Fehlereinordnung, Fehlersuche und Beobachtbarkeit. Sie dürfen in jeder Nebenversion ergänzt, umbenannt oder entfernt werden. Überall, wo sie dokumentiert sind, müssen sie als `diagnostic_only: true` oder entsprechend auf der Dokumentationsseite gekennzeichnet sein. **Verbraucher dürfen diagnostische Felder in produktiver Entscheidungslogik weder auswerten noch speichern noch für Verzweigungen verwenden.**

Ältere Verbraucher müssen unbekannte additive Felder einer `stable`- oder `frozen`-Struktur ignorieren (Vorwärtskompatibilität). Unbekannte Pflichtfelder müssen zur sicheren Ablehnung führen. SDKs und CLIs veröffentlichen ihr eigenes Vorwärtskompatibilitätsverhalten in den paketspezifischen Stabilitätsdokumenten.

## Kompatibilitätsmatrix {#compatibility-matrix}

Dies ist die operative Kompatibilitätsmatrix. Sie hält fest, welche Clientversionen gegen welche Server-Protokollmanifeste validiert sind. Komponenten prüfen die Matrix zur Laufzeit über `GET /api/cluster/info` und lehnen sicher ab, wenn die Manifeste nicht übereinstimmen.

### Zuletzt qualifiziertes reproduzierbares Tupel {#last-qualified-reproducible-tuple}

Die Tabelle zeigt die für diese Dokumentation geprüfte stabile Kombination aus [`stable-releases.json`](/stable-releases.json). Jede Komponente wird unabhängig versioniert. Eine kompatible Kombination kann daher unterschiedliche Paketversionen enthalten. Veröffentlichungs- und Qualifizierungsberichte bewahren die genauen Versionen und Image-Digests jeder abgeschlossenen Prüfung auf.

| Komponente | Unterstützte Version | Installationsidentität |
|-----------|-------------------|------------------|
| Server | `%%artifact.serverVersion%%` | `%%artifact.serverDockerHubImage%%` |
| Helm-Chart | `%%artifact.helmChartVersion%%` | `%%artifact.helmChartInstallIdentity%%` |
| CLI | `%%artifact.cliVersion%%` | `%%artifact.cliInstallerEnv%%` |
| Workflow-Engine (eingebettete Bibliothek, eingefroren) | `%%artifact.workflowVersion%%` | `%%artifact.workflowComposerPackage%%` |
| Waterline-Operator (eingebettetes Paket) | `%%artifact.waterlineVersion%%` | `%%artifact.waterlineComposerPackage%%` |
| Go-SDK | `%%artifact.goModuleVersion%%` | `%%artifact.goModulePin%%` |
| PHP-SDK | `%%artifact.phpSdkVersion%%` | `%%artifact.phpSdkComposerPackage%%` |
| Python-SDK | `%%artifact.pythonSdkVersion%%` | `%%artifact.pythonPackagePin%%` |
| Rust-SDK | `%%artifact.rustSdkVersion%%` | `%%artifact.rustCargoRequirement%%` |
| TypeScript-SDK | `%%artifact.typescriptSdkVersion%%` | `%%artifact.typescriptPackagePin%%` |

Der ausgewählte Server ist der native Server 3.x. Der PHP-Server 2.x ist bei 2.11.8 eingefroren und erhält keine weiteren Veröffentlichungen; bestehende PHP-Installationen können mit `upgrade-takeover` auf den nativen Server wechseln; folgen Sie dazu dem [Runbook zur nativen Übernahme](%%artifact.serverTakeoverRunbookUrl%%). Die Übernahme ist auf dem veröffentlichten 3.0.4-Image innerhalb des im Runbook angegebenen Umfangs qualifiziert; sie ist einseitig und erfordert vorab eine Sicherung.

PHP Server 2.11.8 bleibt für die Laravel-Sicherheitshinweise vom November ungepatcht. Bestehende fest gepinnte Deployments müssen die [Bedingungen und Stilllegungsmaßnahmen](./polyglot/server.md#retired-php-server-security) beachten; die historischen Takeover-Nachweise behalten ihre ursprünglichen Grenzen.

Die aufgezeichnete `appVersion` des Helm-Charts ist `%%artifact.helmChartAppVersion%%` und entspricht dem ausgewählten Server; das Chart betreibt standardmäßig den nativen Server. Sein [veröffentlichter Release-Bericht](%%artifact.helmChartQualificationUrl%%) dokumentiert den Release-Lauf des Charts, OCI-/Paket-Digests, die Quellidentität und eine kind-Installation in diesem Lauf; er ist keine Qualifizierung für einen Produktionscluster. Lesen Sie vor der Installation oder einem Image-Override die [Chart-Auswahl und Upgrade-Hinweise](./deployment.md#helm-chart-selection).


PyPI stellt die Python-Distributionsversion als `%%artifact.pythonRegistryVersion%%` dar. Die dokumentierte PEP-440-Installationsschreibweise `%%artifact.pythonSdkVersion%%` löst dieselbe Veröffentlichung auf. Diese Normalisierung erzeugt keine zweite unterstützte Version.

Die gewählte Kombination wird nach Qualifizierung der betroffenen Verbraucher weitergeführt. Die veröffentlichten Serverregistries und generierten Schnellstarts verwenden die gewählten Artefakte. Pakete können unabhängig veröffentlicht werden. Ihre Kompatibilität wird über Protokollmanifeste, Fähigkeiten und Verbraucherprüfungen bestätigt.

Frühere Alpha- und Beta-Artefakte sind historisch. Sie sind keine alternativen Einstiegsoptionen. Der Veröffentlichungsverlauf bleibt erhalten.

Jede stabile Komponente folgt semantischer Versionierung. Additive Fähigkeiten dürfen in kompatiblen Veröffentlichungen erscheinen. Inkompatible öffentliche Änderungen erfordern eine Hauptversion. Prüfen Sie vor der Aktivierung einer Funktion über Laufzeitermittlung, welche Fähigkeiten Ihr installierter Server und Ihre Worker bereitstellen.

### Protokollkompatibilität zur Laufzeit {#runtime-protocol-compatibility}

Übergeordnete Paketversionen wählen die unterstützte Versionslinie. Laufzeit-Protokollmanifeste bieten eine zweite Prüfung mit sicherer Ablehnung:

| Client | Produktlinie | Control Plane | Standardprotokoll der Worker-Registrierung |
|--------|---------------|---------------|--------------------------------------------|
| CLI | `%%artifact.cliVersion%%` | `2` | Nicht anwendbar |
| Go-SDK | `%%artifact.goModuleVersion%%` | `2` | `1.20` |
| PHP-SDK | `%%artifact.phpSdkVersion%%` | `2` | `1.20` |
| Python-SDK | `%%artifact.pythonSdkVersion%%` | `2` | `1.20` |
| Rust-SDK | `%%artifact.rustSdkVersion%%` | `2` | `1.20` |
| TypeScript-SDK | `%%artifact.typescriptSdkVersion%%` | `2` | `1.20` |

Die PHP-, Python- und Rust-SDKs unterstützen außerdem die explizite Auswahl des
Worker-Protokolls `1.19` für einen kompatiblen älteren Server. Das Go- und das
TypeScript-SDK registrieren sich immer mit `1.20`. Kooperativer Abbruch benötigt `1.20`;
die Auswahl von `1.19` stellt diese Fähigkeit nicht bereit. Einzelne Operationen
können ihre dokumentierte Mindestprotokollversion verwenden. Der
Registrierungsstandard bedeutet daher nicht, dass jede Worker-Anfrage `1.20`
sendet.

Der aktuell veröffentlichte Server weist die Worker-Protokollversion aus der obigen Tabelle der Autoritätsrollen aus. Er akzeptiert Anfrageheader derselben Hauptversion mit einer Nebenversionsnummer kleiner oder gleich der ausgewiesenen Nebenversionsnummer und gibt dann die ausgewiesene Version zurück. Fehlende oder fehlerhafte Header, andere Hauptversionen und höhere Worker-Nebenversionen als beim Server werden sicher abgelehnt. Die CLI validiert `control_plane.version: "2"`.

Die übergeordnete Server-`version` ist die Build-Identität. Clients müssen für die Protokollaushandlung die von `GET /api/cluster/info` zurückgegebenen Manifeste `control_plane`, `worker_protocol` und `client_compatibility` verwenden.

Workflow und Waterline müssen kompatible 2.x-Versionen verwenden. Laufzeitermittlung und Paketbedingungen bilden nach der stabilen Veröffentlichung die Kompatibilitätsgrenze.

### Waterline-Distributionen {#waterline-distributions}

| Distribution | Status | Unterstützung |
| --- | --- | --- |
| In den Server integriertes Waterline | Aktuell, ab Server 3.52.1. Standardmäßig deaktiviert; `DW_WATERLINE_ENABLED=true` aktiviert es. | Mit jeder Server-Version veröffentlicht und unterstützt. Nur auf Englisch. |
| Composer-Paket `durable-workflow/waterline` 2.x | Eingefroren | Unterstützt für eingebettete Laravel-Anwendungen. Sicherheitskorrekturen werden fortgesetzt; es gibt keine neuen Funktionen, und für bestehende Nutzer wird nichts entfernt. |
| Dienst-Image `durableworkflow/waterline` | Abgekündigt seit Server 3.52.1 (angekündigt am 2026-12-11) | Sicherheitskorrekturen bis 2027-06-30, danach nicht mehr unterstützt. Folgen Sie dem [Migrationsleitfaden](./waterline-migration.md). |

Die Waterline-Zeile in der obigen Tabelle steht für das eingebettete Paket und, bis zum Ende seiner Unterstützung, für das Dienst-Image. Das in den Server integrierte Waterline hat keine eigene Version: Die Server-Version identifiziert es.

### Beispiele zur Laufzeitvalidierung {#runtime-validation-examples}

Die SDKs validieren die Ermittlung vor der Worker-Registrierung. Ein inkompatibler Server erzeugt einen expliziten Kompatibilitätsfehler, statt einen alten Vorabversionspfad zu versuchen. Alle Worker-Anfragen senden `X-Durable-Workflow-Protocol-Version`. Control-Plane-Anfragen senden `X-Durable-Workflow-Control-Plane-Version: 2`.

Bevor eine Produktlinie hochgestuft wird, muss die Veröffentlichungsqualifizierung auf einer sauberen Maschine beginnen, ausschließlich die oben genannten veröffentlichten Artefakte installieren und die PHP-, Python- und Rust-Konformitätswege abschließen. Quellcode-Checkouts und unveröffentlichte Ersatzartefakte zählen nicht als Nachweis für öffentliche Artefakte.

Stabile Paketmetadaten und Laufzeitermittlung definieren jetzt die unterstützte 2.x-Kompatibilitätsgrenze. Die Veröffentlichungsqualifizierung installiert öffentliche Artefakte weiterhin vor der Veröffentlichung gemeinsam. Patch- und Nebenversionen folgen den folgenden Regeln semantischer Versionierung.

### Fortschreibung von Veröffentlichungen {#release-progression}

Patchversionen erhalten dokumentierte stabile Verträge. Nebenversionen dürfen Felder, Routen, Befehle, Klassen oder optionale Parameter mit sicheren Standardwerten ergänzen. Inkompatible stabile Änderungen erfordern eine Hauptversion und einen dokumentierten Migrationsweg. Eingefrorene Historienereignisstrukturen bleiben unbegrenzt dekodierbar. Neue Strukturen verwenden ein paralleles Primitiv, statt ein bestehendes Ereignis zu verändern.

Jede Veröffentlichung muss Paketmetadaten, Veröffentlichungshinweise, Installationsbefehle und sprachübergreifende Beispiele synchron halten.

### Prüfliste für Veröffentlichungen {#release-review-checklist}

- Bestätigen, dass der maschinenlesbare Kompatibilitätsvertrag mit dem Workflow-Manifest zur Schnittstellenstabilität übereinstimmt.
- Bestätigen, dass jede gewählte SDK-Version gegen den gewählten Server besteht.
- Bestätigen, dass Installationsbeispiele den stabilen Veröffentlichungskanal verwenden.
- Bestätigen, dass Paketmetadaten die genaue SDK-Veröffentlichung und Protokollversionen identifizieren. Spätere Serverqualifizierung im Kompatibilitätsnachweis festhalten.
- Bestätigen, dass die Konformitätsprüfung veröffentlichter Artefakte auf einer sauberen Maschine für PHP, Python und Rust besteht.
- Bestätigen, dass Veröffentlichungshinweise Ergänzungen nach der Ausgangsbasis beschreiben und ältere Vorabversionen nicht als unterstützte Optionen darstellen.

## Siehe auch {#see-also}

- [Servereinrichtung](/docs/polyglot/server): Bereitstellung des eigenständigen Servers
- [Server-API-Referenz](/docs/polyglot/server-api-reference): `GET /api/cluster/info` und die Protokollmanifeste
- [Go-SDK](/docs/polyglot/go): Go-Client und -Worker
- [PHP-SDK](/docs/polyglot/php): PHP-Client und -Worker
- [Python-SDK](/docs/polyglot/python): Python-Client und -Worker
- [Rust-SDK](/docs/polyglot/rust): Rust-Client und -Worker
- [CLI](/docs/polyglot/cli): Befehlszeilenschnittstelle
- [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption): Wechsel von Workflow v1 oder der eingebetteten Bibliothek
- [PHP-Workflow `docs/api-stability.md`](https://github.com/durable-workflow/workflow/blob/main/docs/api-stability.md): paketspezifische Stabilität des PHP-Workflow-Pakets
