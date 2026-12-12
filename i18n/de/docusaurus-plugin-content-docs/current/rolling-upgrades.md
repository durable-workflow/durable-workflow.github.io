---
sidebar_position: 15
title: Rollierende Upgrades
description: Ein selbstständig ausführbares rollierendes Upgrade nativer Durable-Workflow-Server-Replikate und Worker ohne Unterbrechung des laufenden Verkehrs durchführen.
tags:
  - operations
  - upgrades
  - rollouts
  - rollback
keywords:
  - rollierendes Upgrade
  - Rolloutsicherheit
  - Worker leerlaufen lassen
  - Schema-Fencing
  - Bereitschaftsvertrag
  - Rollback-Workflow
---

# Rollierende Upgrades {#rolling-upgrades}

## Replay vor einem Build-Wechsel {#replay-before-changing-builds}

Prüfen Sie vor der Promotion eines Kandidaten repräsentative offene und kürzlich geschlossene Historien gegen dessen genauen Anwendungscode. Prüfen Sie vor einem Rollback die Historien des neueren Builds gegen das ältere Artefakt. Nutzen Sie die [Replay-Prüfung](./testing.md#replay-before-deployment); eine kompatible Routing-Kohorte oder erfolgreiche Integritätsprüfung allein beweist keine Replay-Kompatibilität.

Führen Sie ein rollierendes Upgrade aus, wenn Sie native Server-Replikate oder Worker ersetzen möchten, ohne die Bereitstellung offline zu nehmen. Dieser Vertrag deckt die kleine Clusterform des Leitfadens [Selbsthosting-Bereitstellungen](/docs/deployment) und das Helm-Chart ab: zwei oder mehr native Server-Replikate hinter einem Load Balancer, eine gemeinsame externe MySQL- oder PostgreSQL-Datenbank, ein gemeinsames Payload-Volume und unabhängig skalierte Worker.

Ein rollierendes Upgrade wird unterstützt, wenn alle Garantien dieser Seite gelten. Verwenden Sie außerhalb dieser Grenzen stattdessen das Upgrade mit vollständiger Unterbrechung aus dem Bereitstellungsleitfaden.

## Bedeutung eines rollierenden Upgrades {#what-rolling-upgrade-means-here}

Ein **rollierendes Upgrade** ersetzt Prozesse einzeln und lässt jeden vor dem Stoppen auslaufen, während die übrige Flotte weiter Verkehr bedient. Dadurch entsteht für die Gesamtbereitstellung keine Ausfallzeit, bei einem begrenzten Überlappungsfenster mit alten und neuen Prozessen.

Der Vertrag umfasst zwei Prozessklassen, jeweils mit eigenem Rolloutverhalten:

- **Server-Replikate**: native Serverprozesse. Jedes Replikat bedient die HTTP-API und führt seine eigenen Wartungsdurchläufe aus; es gibt daher keinen separaten Scheduler, Queue-Worker oder Bootstrap-Prozess auszutauschen.
- **Worker**: SDK-Prozesse, die die Worker Plane abfragen und Aktivitäts- und Workflow-Aufgaben ausführen.

Server-Replikate und Worker werden unabhängig voneinander ausgetauscht.

## Regeln für kompatiblen Versionsversatz {#compatible-version-skew-rules}

Das Überlappungsfenster eines rollierenden Upgrades ist die Zeit, in der mehr als ein Serverimage oder Worker-Build aktiv ist. Das Fenster muss jede Regel dieses Abschnitts erfüllen.

### Serverimage {#server-image}

- **Nur dieselbe native Minor-Reihe.** Patch-Veröffentlichungen innerhalb einer nativen Minor-Reihe behalten das Schema, sodass ihre Replikate gemeinsam eine Datenbank bedienen können. Eine Veröffentlichung, deren Hinweise eine Schemaänderung ankündigen, benötigt `schema-upgrade`, wofür alle Server gestoppt sein müssen: Verwenden Sie für diese Veröffentlichung das Upgrade mit vollständiger Unterbrechung. Replikate verweigern eine Datenbank, deren Schema nicht zu ihrem Binärprogramm passt, mit `native_schema_upgrade_required` oder `native_schema_newer_than_binary`.
- **Benachbarte Versionen von Control Plane und Worker-Protokoll.** Jedes Replikat veröffentlicht seine unterstützten Werte `control_plane.version` und `worker_protocol.version` über `GET /api/cluster/info`. Der unterstützte Bereich des neuen Images muss sich mit dem Bereich jedes aktiven alten Replikats überschneiden. Ermitteln Sie den Bereich vor dem Rollout und brechen Sie ab, wenn er sich nicht überschneidet.
- **Gleiche Konfiguration.** Halten Sie Authentifizierungstokens, Payload-Codecs, Datenbankverbindung und Payload-Volume auf alten und neuen Replikaten identisch.

### Worker-SDK und Build-Identität {#worker-sdk-and-build-identity}

- **Worker kennzeichnen jeden Build.** Jeder Worker, der an einem rollierenden Upgrade teilnehmen kann, muss sich über `POST /api/worker/register` mit einer stabilen `build_id` registrieren. Die unversionierte Kohorte (`build_id: null`) ist der Standard vor dem Rollout; der [Leitfaden zum Build-ID-Rollout von Workern](/docs/polyglot/worker-build-id-rollout) erklärt die erste Umstellung.
- **Ursprüngliches Routing erhalten und geänderte Definitionen qualifizieren.** Ein Lauf behält seine Build-Bindung und den bei `WorkflowStarted` aufgezeichneten Fingerabdruck. Der native Server bevorzugt immer geeignete Worker mit der aufgezeichneten Definition. Ist keiner mehr vorhanden, darf ein Ersatz mit `workflow_entry_arguments_validation` unter den ursprünglichen Schutzregeln für Namespace, Warteschlange, Typ, Build und Replay übernehmen. Das SDK muss weiterhin die ursprüngliche Eingabe validieren und festgeschriebene Befehle wiedergeben. Folgen Sie dem [Definitionsrouting](./polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution) und der [Eingangskompatibilität](./features/versioning.md#service-sdk-entry-safeguard), und bewahren Sie Rollback-Artefakte auf, bis der neue Weg qualifiziert ist.

## Auslaufen und Zulassung im Überlappungsfenster {#drain-and-admission-during-the-overlap-window}

Lassen Sie alte Worker-Kohorten auslaufen, während neue Worker online gehen, um das Überlappungsfenster kurz zu halten. Verwenden Sie den Ablauf des [Build-ID-Rollouts von Workern](/docs/polyglot/worker-build-id-rollout):

```bash
dw task-queue:drain orders-critical --build-id orders-worker-2026-04-21-z9
```

Der `drain_intent` der Kohorte wechselt zu `draining`. Worker dieses Builds schließen laufende Arbeit ab, beanspruchen aber keine neuen Aufgaben. Warten Sie, bis `active_worker_count` und `draining_worker_count` der Kohorte null erreichen, bevor Sie die alten Worker-Prozesse stoppen.

Eine bereite Aufgabe, für deren erforderliche Kompatibilität kein aktiver Worker existiert, bleibt erhalten und wird in der Backlog-Metrik `compatibility_blocked_runs` gezählt, und die Health-Prüfung `worker_compatibility` meldet eine Warnung. Routingsicherheit führt nie stillschweigend zu Aufgabenverlust; die Garantie der mindestens einmaligen Ausführung gilt auch nach einem Routing-Auslauf.

## Bereitschaft und Umstellung {#readiness-and-cutover}

Entscheiden Sie anhand des Bereitschaftsvertrags – nicht nur anhand der Liveness-Prüfung –, wann Verkehr zu einem Replikat fließt.

- `GET /api/health` beweist, dass der Prozess HTTP bedient.
- `GET /api/ready` beweist, dass der Prozess seine Datenbank nutzen kann und das Schema zu seinem Binärprogramm passt.
- `GET /api/cluster/info` beweist, dass ein authentifizierter Client Build-Identität, Control-Plane-Protokoll, Worker-Protokoll, Payload-Codecs und Serverfähigkeiten ermitteln kann.
- `POST /api/worker/register` beweist, dass Worker sich im erwarteten Namespace und in der erwarteten Aufgabenwarteschlange authentifizieren können.

Umstellungsablauf für ein Server-Replikat:

1. Nehmen Sie das Replikat aus der Rotation des Load Balancers.
2. Lassen Sie laufende HTTP-Anfragen auslaufen. Die meisten Clients wiederholen bei einem Verbindungsabbruch; lang laufende Verbindungen (Worker-Long-Polls) verbinden sich mit dem Rest der Flotte neu.
3. Stoppen Sie den alten Container und starten Sie den neuen mit dem neuen Image.
4. Warten Sie, bis `GET /api/ready` 200 liefert und `GET /api/cluster/info` die neue Build-Identität meldet.
5. Nehmen Sie das Replikat wieder in die Rotation auf.

Wiederholen Sie dies für jeweils ein Replikat. Tauschen Sie das nächste Replikat erst aus, wenn das vorherige wieder in der Rotation ist und Verkehr sauber bedient. Unter Kubernetes folgt das rollierende Update des Helm-Charts mit `maxUnavailable: 0` derselben Reihenfolge.

Für Worker erfolgt die Umstellung je Kohorte:

1. Bringen Sie die neue Worker-Kohorte mit einer neuen `build_id` online.
2. Prüfen Sie mit `dw task-queue:build-ids <queue> --json`, dass beide Kohorten `rollout_status: "active"` und eine von null verschiedene `active_worker_count` melden.
3. Lassen Sie die alte Kohorte mit `dw task-queue:drain` auslaufen.
4. Warten Sie, bis `active_worker_count` und `draining_worker_count` der alten Kohorte null erreichen.
5. Stoppen Sie die alten Worker-Prozesse.

## Rollback {#rollback}

Planen Sie das Rollback, bevor Sie beginnen.

- **Rollback eines Replikats.** Innerhalb einer nativen Minor-Reihe ändert sich das Schema nicht, daher ist ein Rollback ein Imagewechsel: Ersetzen Sie jedes neue Replikat einzeln nach demselben Umstellungsablauf durch das vorherige Image.
- **Rollback des Schemas.** Es gibt kein Schema-Downgrade. Nach einem `schema-upgrade` mit vollständiger Unterbrechung bedeutet ein Zurück, die zuvor erstellte Sicherung wiederherzustellen, wodurch alles danach Geschriebene verworfen wird.
- **Rollback von Workern.** Setzen Sie die zuvor ausgelaufene Kohorte fort, lassen Sie die fehlerhafte Kohorte auslaufen und skalieren Sie den bekannten guten Build wieder hoch:

  ```bash
  dw task-queue:resume orders-critical --build-id orders-worker-2026-04-21-z9
  dw task-queue:drain  orders-critical --build-id orders-worker-2026-04-22
  ```

  Das Fortsetzen löscht `drain_intent` und `drained_at`, und jeder Worker, der unter der fortgesetzten `build_id` Heartbeats sendet, wechselt beim nächsten Poll zurück zu `active`. Beide Aufrufe sind idempotent.

## Überprüfung durch Operatoren {#operator-verification}

Prüfen Sie jede Phase des Rollouts über Operatoroberflächen, nicht über Protokolle.

| Frage | Oberfläche |
| --- | --- |
| Ist das neue Replikat bereit? | `GET /api/ready` liefert 200; `GET /api/cluster/info` meldet den neuen Build. |
| Ist die Kompatibilität in Ordnung? | `GET /api/system/operator-metrics` `workers.active_workers` und `workers.active_workers_supporting_required` stimmen bei einer von null verschiedenen Anzahl unterstützender Worker für die erforderliche Kompatibilitätsmarkierung überein. |
| Schreitet der Worker-Auslauf voran? | `dw task-queue:build-ids <queue> --json` zeigt sinkende Werte für `active_worker_count` und `draining_worker_count` der auslaufenden Kohorte. |
| Ist das Routing sicher? | `GET /api/system/operator-metrics` `backlog.compatibility_blocked_runs` bleibt nahe null; die Health-Prüfung `worker_compatibility` steht nicht auf `warning`. |
| Sind die Zeitpläne aktuell? | `GET /api/system/operator-metrics` `schedules.missed` ist null. |
| Häufen sich hängende Läufe? | `GET /api/system/operator-metrics` `runs.repair_needed` bleibt nahe dem Ausgangswert vor dem Rollout. |

`dw system:operator-metrics --json` stellt dieselbe Momentaufnahme der Operator-Metriken auf der Konsole bereit. Server-API und CLI sind im [Operator Operating Envelope](/docs/operator-operating-envelope) dokumentiert.

## Fehlermodi und Maßnahmen {#failure-modes-and-what-to-do}

| Symptom | Wahrscheinliche Ursache | Maßnahme |
| --- | --- | --- |
| Neues Replikat besteht `GET /api/ready` nicht und meldet `native_schema_upgrade_required` | Die neue Veröffentlichung ändert das Schema | Setzen Sie auf diesem Replikat wieder das alte Image ein und planen Sie ein Upgrade mit vollständiger Unterbrechung und `schema-upgrade`. |
| Health-Prüfung `worker_compatibility` meldet während des Rollouts `warning` | Für die erforderliche Kompatibilitätsmarkierung gibt es keinen aktiven unterstützenden Worker | Bringen Sie weitere Worker mit unterstützender `build_id` online; setzen Sie eine zuvor ausgelaufene Kohorte fort, wenn ein Rollback richtig ist. |
| `backlog.compatibility_blocked_runs` steigt | Aufgaben warten auf eine Markierung, die kein aktiver Worker unterstützt | Wie oben; Aufgaben bleiben erhalten und werden automatisch erneut zugestellt, sobald ein kompatibler Worker Heartbeats sendet. |
| `dw task-queue:drain` meldet Erfolg, aber Worker beanspruchen weiter Aufgaben | Der Worker-Prozess hat nach dem Auslauf keinen Heartbeat gesendet | Warten Sie einen Heartbeat-Zyklus ab; bleibt die Kohorte aktiv, starten Sie den Worker-Prozess neu, damit er die Auslaufabsicht übernimmt. |

Steht ein Symptom nicht in dieser Liste, behandeln Sie den Rollout als gescheitert: Fügen Sie keine neuen Prozesse mehr hinzu, lassen Sie alle gestarteten neuen Kohorten auslaufen und stellen Sie den vorherigen Build wieder her, bevor Sie weiter untersuchen.

## Verwandte Referenzen {#related-references}

- [Selbsthosting-Bereitstellungen](/docs/deployment) für die Bereitstellungsformen, die dieser Vertrag voraussetzt, und die Schema-Upgrades mit vollständiger Unterbrechung.
- [Build-ID-Rollout von Workern](/docs/polyglot/worker-build-id-rollout) für die Aufrufe zum Auslaufen und Fortsetzen je Kohorte.
- [Operator Operating Envelope](/docs/operator-operating-envelope) für den Diagnose-, Warteschlangen- und Neuaufbauvertrag, den Operatoren neben den Rollout-Signalen lesen.
- [Server-API-Referenz](/docs/polyglot/server-api-reference) für die Endpunkte zu Bereitschaft, Clusterinformationen und Operator-Metriken, mit denen jede Phase des Rollouts geprüft wird.
