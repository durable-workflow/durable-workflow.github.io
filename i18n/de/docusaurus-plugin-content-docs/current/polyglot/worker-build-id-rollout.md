---
title: Worker und Server ohne Unterbrechung bereitstellen
description: Worker und Server nacheinander ersetzen, während Workflows offen sind, alte Läufe mit Build-IDs auf altem Worker-Code halten und zurückgehen, wenn etwas nicht stimmt.
tags:
  - deployment
  - upgrades
  - workers
  - operations
keywords:
  - rollierendes Upgrade
  - Build-ID
  - Rollback
  - Worker leeren
---

# Worker und Server ohne Unterbrechung bereitstellen {#worker-build-id-rollout}

Workflows können tagelang offen sein. Deshalb gibt es immer einen, der noch mit
dem alten Code begonnen hat. Sie müssen nicht auf ihn warten. Worker und Server
werden getrennt ersetzt. Wenn die neuen Worker eine neue SDK-Version verwenden,
[aktualisieren Sie zuerst den
Server](../compatibility.md#runtime-protocol-compatibility).

## Die Worker ersetzen {#replace-workers}

Was Sie brauchen, hängt von der Änderung ab:

| Der neue Code | Was zu tun ist |
| --- | --- |
| Kann Läufe des alten Codes fortsetzen | Ersetzen Sie die Worker nacheinander |
| Kann das nicht | [Geben Sie jeder Version eine Build-ID](#build-ids), damit alte Läufe auf alten Workern bleiben |

**Woher wissen Sie das?** Spielen Sie aufgezeichnete Läufe mit dem neuen Code
ab, bevor Sie ihn bereitstellen. Siehe [Die Änderung mit einem aufgezeichneten
Lauf testen](../features/versioning.md#test). Eine Änderung mit einem
[Versionsmarker](../features/versioning.md) kann alte Läufe fortsetzen, und dann
brauchen Sie keine Build-IDs.

Im ersten Fall:

1. Starten Sie Worker mit dem neuen Code neben den alten.
2. Halten Sie die alten Worker nacheinander mit SIGTERM an. Das SDK nimmt keine
   neuen Tasks an und schließt die laufenden ab.
3. Prüfen Sie, ob ein alter Lauf weiterläuft: Wenn er blockiert ist, zeigt
   `dw debug workflow <workflow-id>` ein fehlgeschlagenes Replay, und Waterline
   ebenso.

Was ein Worker nicht rechtzeitig abschließt, übernimmt ein anderer. Eine
Aktivität läuft nur dann erneut, wenn ihre
[Wiederholungsrichtlinie](../defining-workflows/activities.md#options) einen
weiteren Versuch erlaubt.

## Alte Läufe auf alten Workern halten {#build-ids}

Geben Sie den Workern jeder Version eine Build-ID, zum Beispiel den Namen des
Releases. Ein Lauf bleibt dann auf dem Build, mit dem er begonnen hat, samt
seinen Wiederholungen und Kind-Workflows.

| SDK | Einstellung |
| --- | --- |
| Go | `BuildID` in `worker.Config` |
| PHP | `buildId` des `Worker` |
| Python | `build_id` des `Worker` |
| Rust | `.build_id()` am `Worker` |
| TypeScript | `buildId` des `Worker` |

Eine neue Version stellen Sie dann so bereit:

1. **Starten Sie die neuen Worker** neben den alten, mit einer neuen Build-ID.
   Prüfen Sie, ob beide da sind:

   ```bash
   dw task-queue:build-ids orders
   ```

2. **Leiten Sie neue Läufe auf den neuen Build:**

   ```bash
   dw task-queue:promote orders --build-id orders-v2
   ```

3. **Lassen Sie die alten Worker laufen,** bis die alten Läufe beendet sind.
   Fragen Sie den Server, ob noch etwas sie braucht. Er zählt auch Läufe mit,
   die nur warten:

   ```bash
   dw task-queue:retirement orders --build-id orders-v1
   ```

4. **Legen Sie den alten Build still,** wenn nichts mehr übrig ist, und halten
   Sie erst danach seine Worker an. Solange ein Lauf den Build braucht, lehnt
   der Server das ab:

   ```bash
   dw task-queue:retire orders --build-id orders-v1
   ```

Lassen Sie Schritt 2 nicht aus. Wenn mehrere Builds aktiv sind und keiner
ausgewählt ist, bekommt ein neuer Lauf keine Build-ID, und jeder der Worker kann
ihn übernehmen. Der Server kann nicht einen Prozentsatz der Läufe an einen Build
geben. Wenn Sie einen Build mit wenigen Läufen ausprobieren möchten, geben Sie
ihm eine eigene Task-Queue.

### Worker ohne Build-ID {#first-cutover-unversioned-to-versioned}

Ein Lauf, der ohne Build-ID begonnen hat, ist an keinen Worker gebunden. Auch
neue Worker übernehmen ihn, und er ist blockiert, wenn sie ihn nicht abspielen
können. Geben Sie deshalb zuerst dem Code eine Build-ID, der schon läuft:

1. Starten Sie Worker mit demselben Code und der Build-ID `orders-v1`, leiten
   Sie neue Läufe auf diesen Build und halten Sie die Worker ohne Build-ID an.
2. Warten Sie, bis die Läufe von vorher beendet sind, oder sorgen Sie dafür,
   dass die nächste Version [sie fortsetzen kann](../features/versioning.md).
   Mit `--unversioned` anstelle von `--build-id orders-v1` sehen Sie diese
   Läufe:

   ```bash
   dw task-queue:retirement orders --unversioned
   ```

3. Von da an gelten die Schritte oben.

### Workflows, die nie enden {#move-a-chain-at-its-next-continuation}

Auch ein Workflow, der sich mit
[Continue-as-new](../features/continue-as-new.md) fortsetzt, bleibt auf seinem
alten Build. Soll er in diesem Moment zum ausgewählten Build wechseln, geben Sie
das im Aufruf von Continue-as-new an. Der neue Code muss die Argumente
verstehen, die der alte übergibt.

## Zu den alten Workern zurückkehren {#roll-back-a-bad-build}

1. Starten Sie die alten Worker wieder, falls sie nicht mehr laufen.
2. Leiten Sie neue Läufe auf sie und halten Sie den fehlerhaften Build an:

   ```bash
   dw task-queue:promote orders --build-id orders-v1
   dw task-queue:drain orders --build-id orders-v2
   ```

3. Läufe, die auf dem fehlerhaften Build begonnen haben, bleiben dort und
   warten. Korrigieren Sie den Code, stellen Sie ihn unter derselben Build-ID
   bereit und heben Sie den Stopp mit
   `dw task-queue:resume orders --build-id orders-v2` auf. Oder brechen Sie
   diese Läufe ab.

`drain` ist ein Notstopp: Die Worker dieses Builds bekommen sofort keine Tasks
mehr, und niemand sonst übernimmt sie. Verwenden Sie den Befehl nicht bei einer
normalen Bereitstellung.

Ohne Build-IDs starten Sie die alten Worker und halten die neuen an. Ein Lauf,
der schon einen neuen Schritt gemacht hat, ist dann [blockiert](../features/versioning.md#blocked-run),
bis der richtige Code wieder da ist. Dann geht er von selbst weiter.

## Die Server ersetzen {#replace-servers}

Dafür brauchen Sie zwei oder mehr Server hinter einem Load Balancer und eine
gemeinsame MySQL- oder PostgreSQL-Datenbank. **Lesen Sie zuerst die Release
Notes.** Wenn sie ein neues Datenbankschema ankündigen, müssen für das Upgrade
alle Server angehalten werden, siehe [Den Server
aktualisieren](../deployment.md#upgrading). Andernfalls gehen Sie bei einem
Server nach dem anderen so vor:

1. Nehmen Sie ihn aus dem Load Balancer.
2. Halten Sie ihn an und starten Sie die neue Version mit denselben
   Einstellungen.
3. Warten Sie, bis `GET /api/ready` mit 200 antwortet. Damit ist auch geprüft,
   dass das Datenbankschema zu dieser Version passt.
4. Nehmen Sie ihn wieder auf.

Worker verbinden sich von selbst mit einem anderen Server. Das
[Helm-Chart](../deployment.md#helm-chart-for-kubernetes) nimmt Ihnen diese vier
Schritte ab, wenn es zwei oder mehr Server betreibt.

Um zurückzugehen, machen Sie dasselbe mit der alten Version. Nach einem Upgrade
mit neuem Schema geht das nicht: Dann müssten Sie das Backup von davor
wiederherstellen.

## Wenn etwas wartet {#pending-workflow-tasks-by-cohort}

`dw task-queue:build-ids <queue>` listet jeden Build mit seinen Workern und
wartenden Tasks auf:

| Sie sehen | Bedeutung | Was zu tun ist |
| --- | --- | --- |
| `no_compatible_worker` | Tasks warten auf einen Build, der keinen Worker hat | Starten Sie einen Worker mit genau dieser Build-ID |
| `draining` | Jemand hat diesen Build angehalten | `dw task-queue:resume`, wenn das nicht gewollt war |
| `stale_only` | Seine Worker melden sich nicht mehr | Sehen Sie sich die Worker-Prozesse an |
| Ein Server antwortet mit `native_schema_upgrade_required` | Diese Version braucht ein neues Schema | Setzen Sie die alte Version wieder ein und planen Sie ein Upgrade, bei dem alle Server angehalten sind |

Ein Task, den kein Worker übernehmen darf, ist nicht verloren. Er wartet, aber
die Zeitlimits seines Workflows laufen weiter.

Die Routen hinter diesen Befehlen stehen in der
[API-Referenz](./server-api-reference.md).
