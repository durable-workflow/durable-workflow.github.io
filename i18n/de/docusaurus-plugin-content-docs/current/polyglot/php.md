---
sidebar_position: 9
title: PHP SDK
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - Durable Workflow PHP SDK
  - entfernter PHP-Worker
  - PHP-Client für eigenständigen Server
---

# PHP SDK {#php-sdk}

Dieses offizielle
SDK ist frameworkunabhängig: Es bietet Control-Plane-Client, Authentifizierung,
Transport, öffentlichen Nutzlast-Codec, Replay-Handler und verwalteten
Remote-Worker-Lebenszyklus, ohne Laravel vorauszusetzen.

## Die Sample App ausprobieren {#try-the-sample-app}

Die Anwendung [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) der Sample App ist eine
Standard-Laravel-Anwendung, die ihren Workflow mit dem PHP SDK im Dienstmodus
ausführt. Klonen Sie die Sample App oder
[öffnen Sie sie in GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
und führen Sie Folgendes aus:

<!-- docs-example id="sdk.php.sample-app-php-laravel" -->
```bash
scripts/dev php-laravel
```

Der Befehl startet einen lokalen Server und Waterline, danach die Anwendung und
ihren Worker. Die README der Anwendung nennt die Dateien, die Sie zuerst lesen
sollten, und `scripts/dev test php-laravel` führt das gemeinsame
Bestellfreigabe-Szenario gegen sie aus.

Der paketeigene Schnellstart und die API-Referenz unten bleiben der direkte Weg,
um das SDK ohne Sample App zu einem bestehenden Projekt hinzuzufügen.

Für schrittweisen Einstieg, Framework-Wege, Tests, Bereitstellung und
Fehlerbehebung nutzen Sie das redaktionelle
[PHP-Entwicklerportal](https://php.durable-workflow.com/). Genaue
Konstruktorsignaturen, Rückgabetypen und Ausnahmeklassen stehen in dessen
separater [generierter API-Referenz](https://php.durable-workflow.com/api/).
Der [maschinenlesbare Vertrag](https://php.durable-workflow.com/quickstart-contract.json)
des Portals beschreibt Paket, Laufzeitformen, Rollen-Zugangsdaten, mitgelieferte
Quelldateien, erwartetes Ergebnis und Smoke-Test veröffentlichter Artefakte als
einen getesteten Weg.

Die Beispiele unten verwenden dasselbe SDK mit lokalen selbst gehosteten Werten.

Sie stellen eine Anwendung von der eingebetteten Laravel-Bibliothek
(`durable-workflow/workflow`) oder von Workflow v1 um? Folgen Sie
[Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/).

## Voraussetzungen {#requirements}

- PHP 8.1 oder neuer für das Framework-neutrale SDK
- Für die Laravel-Service-Modus-Brücke ab PHP SDK 3.51.0: PHP 8.2 oder neuer und
  Laravel 12.77.0 oder neuer in 12.x oder Laravel 13.46.0 oder neuer in 13.x mit
  PHP 8.3 oder neuer
- Ein erreichbarer [selbst gehosteter Server](/docs/polyglot/server/)

## Installation {#install}

Installieren Sie das aktuell veröffentlichte PHP SDK. Die genaue Anforderung
unten wird aus der über Registries aktualisierten maßgeblichen Quelle für
veröffentlichte Artefakte erzeugt. Composer hält das aufgelöste Paket in
`composer.lock` fest:

<!-- docs-example id="php.sdk.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

Das SDK verwendet das offizielle Composer-Paket `apache/avro` für die öffentliche
Nutzlast-Envelope. Sein Produktionsabhängigkeitsgraph enthält weder Laravel
noch Illuminate, `durable-workflow/workflow` oder `durable-workflow/server`.

Ab 3.61.0 setzt der binäre Avro-Decoder die Grenzen durch, die alle
Durable-Workflow-SDKs teilen. Eine Nutzlast dekodiert zu höchstens 1.048.576
Werten, wobei jeder Wert und jeder Map-Schlüssel einmal zählt; andernfalls wird
sie mit `avro_value_limit_exceeded` abgelehnt. Ein Array- oder Map-Block, der
mehr Elemente angibt, als Bytes in der Nutzlast übrig sind, wird mit
`avro_block_count_exceeds_input` abgelehnt, bevor etwas allokiert wird, und die
Verschachtelung bleibt auf 1.024 Ebenen begrenzt. Jede Ablehnung ist eine
`CodecException`, deren Meldung mit ihrem Code beginnt.
`new AvroPayloadCodec(maxValues: ..., maxDepth: ...)`, als `Client(codec: ...)`
übergeben, legt die Grenzen fest. `maxDepth` kann die Verschachtelungsgrenze
nur senken, zum Beispiel auf 64, und eine niedrigere Grenze lehnt auch
Nutzlasten ab, die bereits in Workflow-Historien aufgezeichnet sind.

## Einen Workflow starten und untersuchen {#start-and-inspect-a-workflow}

Der SDK-eigene Schnellstart erstellt ein sauberes Composer-Projekt, definiert
einen Workflow und eine Aktivität mit Attributen, startet den Worker und einen
eindeutigen Workflow und wartet auf das Ergebnis. Dieselben mitgelieferten
Dateien `bootstrap.php`, `worker.php` und `client.php` werden aus dem Paket
installiert und durch den geschützten Smoke-Test veröffentlichter Artefakte
ausgeführt. Diese Seite pflegt deshalb keine zweite Codeauflistung.

Wählen Sie nur den Verbindungswert zur Laufzeitumgebung:

| Laufzeitumgebung | An `Client` übergebener Wert | Verhalten des SDK-Anfragepfads |
| --- | --- | --- |
| Selbst gehosteter Server | Bloßer Ursprung wie `http://localhost:8080` | Fügt ein `/api`-Segment hinzu; Aufrufer hängen `/api` nicht an. |

Öffnen Sie den [getesteten PHP-Weg](https://php.durable-workflow.com/) für genaue
Befehle und sichtbaren Quellcode. Client-Operationen lesen
`DURABLE_WORKFLOW_CLIENT_TOKEN`, Worker-Abfragen lesen
`DURABLE_WORKFLOW_WORKER_TOKEN`. Der Leitfaden hält diese Zugangsdaten in
getrennten Prozessen, ohne einen Wert auszugeben oder zu committen.

`Worker::register()` erkennt `#[Workflow]`- und `#[Activity]`-Handler in derselben
Quelldatei. Der Leitfaden dokumentiert auch die direkte Alternative
`registerWorkflow()`/`registerActivity()` für Code mit Callables. Der Bootstrap
erspart Nutzern die Auswahl des Autoloader-Pfads, wenn die mitgelieferten
Dateien in einem eigenständigen Projekt, SDK-Checkout, installierten Paket oder
einer Testumgebung/einem Container neben dem Composer-Verzeichnis `vendor/` laufen.

`WorkflowHandle` folgt dem aktuellen Lauf nach einem Continue-as-new-Übergang.
Verwenden Sie seine Methoden für ausgewählte Läufe, wenn eine Operation auf
einen bestimmten Lauf abgesichert bleiben muss.

## Lebenszyklus, Updates, Zeitpläne und Einblick {#lifecycle-updates-schedules-and-visibility}

Der aktuelle öffentliche Client bietet mehr als Ergebnisse ausgewählter Läufe:

- `WorkflowHandle` bietet `describe`, `result`, `signal`, `query`, `cancel` und
  `terminate` mit Varianten für ausgewählte Läufe zur laufspezifischen Absicherung.
- `Client` bietet `listWorkflows` mit Server-Filterung und Seitennavigation,
  `workflowHistory`, `updateWorkflow`, `cancelWorkflow` und `terminateWorkflow`.
- `requestCancellation()` fordert begrenzte Bereinigung durch kooperierende
  Worker an. Das bestehende `cancel()` und `cancelWorkflow()` schließen den
  Lauf sofort. Den Implementierungs- und Wiederherstellungsvertrag beschreibt
  [Kooperativer Abbruch](/docs/polyglot/cancellation). Workflow-Code bricht
  einen Teil von sich selbst mit einem
  [Abbruchbereich](/docs/polyglot/cancellation#cancellation-scopes) ab.
- Zeitplanmethoden decken Erstellen, Beschreiben, Auflisten, Aktualisieren,
  Pausieren, Fortsetzen, Auslösen, Nachholen und Löschen ab.
- Betriebliche Einsicht umfasst `listNamespaces`, `listWorkers` und
  `listTaskQueues` mit passenden Beschreibungsmethoden.

Entfernte Worker registrieren Workflow-, Aktivitäts-, Abfrage- und Update-Handler
über `registerWorkflow`, `registerActivity`, `registerQuery` und `registerUpdate`.
Vollständige Parameter und Rückgabetypen stehen in der generierten
[PHP-SDK-API-Referenz](https://php.durable-workflow.com/api/).

## Update-Validatoren {#update-validators}

Ab PHP SDK 3.32.0 kann ein Workflow ein Update ablehnen, bevor es angenommen wird. Setzen Sie `#[UpdateValidator]` auf eine Methode der Workflow-Klasse, neben ihren `#[Update]`-Handler. Die Low-Level-Form ist `Worker::registerUpdateValidator($workflowType, $updateName, $callable)`, aufgerufen nach `registerUpdate()`.

```php
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Worker\QueryContext;

final class OrderWorkflow
{
    #[Update('approve')]
    public function approve(QueryContext $context, int $amount): int
    {
        return $amount;
    }

    #[UpdateValidator('approve')]
    public function validateApprove(QueryContext $context, int $amount): void
    {
        if ($amount <= 0) {
            throw new \DomainException('The amount must be positive.');
        }
    }
}
```

Der Validator erhält einen `QueryContext` mit dem persistierten Verlauf des Laufs, gefolgt von den Argumenten des Updates. Der Worker meldet den Validator beim Server an und fragt Workflow- und Update-Validierungs-Tasks gemeinsam ab. Die Registrierung wird mit `update_validation_tasks_unavailable` abgelehnt, wenn der Server keine synchrone Update-Validierung anbietet. Für jeden Validierungs-Task führt der Worker nur den Validator aus:

- Kehrt er normal zurück, genehmigt er das Update, und der Server nimmt es an.
- Wirft er eine Exception oder gibt `false` zurück, wird das Update mit `update_validator_rejected`, der Exception-Meldung und -Klasse sowie etwaigen Feldfehlern aus einer `errors()`-Methode der Exception abgelehnt. Das Update wird nie angenommen, und sein Handler läuft nie. Der Server zeichnet die Ablehnung nur als Audit-Ereignis `UpdateRejected` auf.
- Der Versuch, dauerhafte Arbeit einzuplanen, wird mit `UpdateValidatorCommandRefused` verweigert und lehnt das Update ab.

Auf dem Client wirft `updateWorkflow()` eine `UpdateFailed`. `rejectedByValidator()` erkennt eine Validator-Ablehnung, und `validationErrors()` liefert ihre Feldfehler. `validationFailed()` ist wahr, wenn der Server nicht rechtzeitig eine Entscheidung erhalten konnte; es wurde nichts angenommen, also wiederholen Sie mit derselben Request-ID.

Validatoren laufen nie während eines Replays. Jede Validierung sieht nur den Verlauf, der vor ihrem eigenen Task persistiert wurde, daher können zwei gleichzeitige Validierungen beide eine Prüfung bestehen, die nur eine von ihnen bestehen sollte. Ein Worker mit Validatoren verwendet keine mitgeführten Workflow-Polls. Worker-Interceptors umschließen Update-Validierungs-Tasks über `executeUpdateValidation()`; sie sehen die Entscheidung des Validators, können sie aber nicht ändern.

## Replay-bewusstes Workflow-Logging {#workflow-logging}

Der Worker spielt einen Workflow bei jedem Workflow-Task aus seinem Verlauf erneut ab, daher wiederholt sich ein gewöhnlicher Log-Aufruf im Workflow-Code für jeden abgeschlossenen Schritt. Ab PHP SDK 3.32.0 gibt es `$context->logger()`. Es liefert einen PSR-3-Logger, der über den Logger schreibt, den Sie dem `Worker` übergeben (das benannte Argument `logger`), und zwar nur, wenn der Code über den persistierten Verlauf des Laufs hinaus ausgeführt wird:

```php
use DurableWorkflow\Worker\WorkflowContext;

function approve(WorkflowContext $context, string $orderId): string
{
    $context->logger()->info('Approval started', ['order_id' => $orderId]);
    $decision = $context->activity('review', [$orderId]);
    $context->logger()->info('Review finished', ['decision' => $decision]);

    return $decision;
}
```

Jede Zeile enthält `namespace`, `workflow_type`, `workflow_id` und `workflow_run_id`. `$context->replayState()` liefert `WorkflowReplayState::Replaying`, `Executing` oder `Unavailable`, und `isReplaying()` ist die boolesche Form. Verwenden Sie sie nur zur Diagnose; wählen Sie Workflow-Befehle nie danach aus.

Zeilen werden erst geschrieben, nachdem der Worker den Workflow-Task, der den Code ausgeführt hat, übermittelt und der Server ihn angenommen hat. Ein überholtes Replay, ein spekulatives Replay, das der Server ablehnt, und ein verweigerter Abschluss schreiben nichts. Code, der auf einem ausstehenden Child- oder Operations-Handle wartet, ohne einen Schritt aufzuzeichnen, protokolliert einmal, und zwar in dem Task, der über das Warten hinauskommt. Ein `logger()`-Aufruf innerhalb einer Side-Effect-Closure schreibt nichts.

Stirbt der Worker zwischen der Annahme durch den Server und dem Schreiben, gehen diese Zeilen verloren. Dies ist ein Prozess-Logger, kein Outbox für Geschäftseffekte. Halten Sie Log-Handler schnell und nicht blockierend: Ein Handler, der auf das Netzwerk wartet, blockiert den Worker und kann ihn die Task-Lease kosten. Fehler des Loggers werden abgefangen und ändern nie die Befehle des Workflows.

## Wiederholungskontext und zugehöriger Lauf einer Aktivität {#activity-retry-context}

Seit Native Server 3.35.0 gilt für neu geplante Remote-Aktivitäten ohne Start-to-close-, Schedule-to-close- oder Heartbeat-Zeitlimit eine Stunde pro Versuch. Siehe [Namespace-Einstellung und Zeitlimitregeln](./activity-options.md#default-remote-activity-deadline). Ohne Wiederholungsrichtlinie bekommt eine Aktivität [einen Versuch](./activity-options.md#default-attempts).

Das PHP SDK **ab 3.6.1** stellt `$context->retryInfo`, `$context->workflowId` und `$context->runId` in Aktivitäten im Service-Modus bereit. Mit `$context->retryInfo->isLastConfiguredAttempt() === true` erkennen Sie den letzten konfigurierten Versuch einer begrenzten Richtlinie. `attemptNumber` bewahrt die ursprünglich empfangene Versuchsnummer.

Der Snapshot unterscheidet drei Zustände: `policyProvided === false` bedeutet, dass die Richtlinie im Claim fehlt. Ein übergebener Wurzelwert `null` bezeichnet eine unbekannte ältere Richtlinie. Ein Objekt mit explizitem `max_attempts: null` bedeutet unbegrenzte Versuche. Ein Rückgabewert `null` von `maxAttempts()` allein belegt keine unbegrenzten Wiederholungen. Das SDK erfindet kein Standardbudget. Abbruch, nicht wiederholbare Fehler, das Ende des Workflows und abgelaufene Fristen können die Ausführung vor Ausschöpfung des Budgets beenden.

Workflow- und Lauf-ID bezeichnen den ursprünglichen zugehörigen Lauf. Fehlende ältere Identitäten bleiben `null`. Lokale Aktivitäten behalten bekannte Eltern-IDs, ohne eine Richtlinie für entfernte Aktivitäten zu erben. Prüfen Sie vor einem Signal an den zugehörigen Workflow beide IDs, binden Sie das Signal an `runId` und verwenden Sie über Wiederholungen hinweg dieselbe stabile Request-ID des Geschäftsereignisses.

Verarbeiten Sie Signale für das Geschäftsereignis idempotent. Eine stabile Request-ID allein garantiert keine einmalige Signalannahme.

Die [vollständigen Beispiele zum letzten Versuch und zum Signal an den eigenen Lauf](https://php.durable-workflow.com/build/workflows-activities/) stehen im PHP-SDK-Leitfaden.

## Logische Activity-Ausführungsidentität {#activity-identity}

PHP SDK **3.10.0 oder neuer** stellt die schreibgeschützte nullable Eigenschaft `ActivityContext::activityExecutionId` aus dem Activity-Claim bereit. Sie identifiziert die logische Activity über Wiederholungen hinweg. `workflowId` und `runId` bezeichnen die besitzende Workflow-Instanz und ihren Lauf; `activityAttemptId` bezeichnet einen Versuch. Ersetzen Sie eine fehlende logische Ausführungs-ID nicht durch eine Task-, Versuchs- oder Session-ID.

Das SDK erhält die empfangene nichtleere Zeichenfolge exakt. Fehlende, null, leere oder nicht als String empfangene Identitätswerte ergeben `null`. Verwenden Sie dann einen anwendungseigenen Geschäftsschlüssel. Das [Service-Key-Beispiel des SDKs](https://php.durable-workflow.com/build/workflows-activities/#inspect-retry-budget-and-the-owning-workflow) zeigt diesen Fallback; die [Eigenschaftsreferenz](https://php.durable-workflow.com/api/classes/DurableWorkflow-Worker-ActivityContext.html#property_activityExecutionId) definiert die öffentliche API. Begrenzen Sie Schlüssel auf Anwendung und Effekt, verwenden Sie verschiedene Schlüssel für verschiedene Effekte und gleichen Sie ungewisse Ergebnisse mit dem Ziel ab. Identität ist öffentliche Metadateninformation, keine Claim-Autorität oder Garantie genau einmal ausgeführter externer Effekte.

Gewöhnliche und kooperativ überwachte Remote-Callbacks lesen das tatsächliche Claim-Feld. Session-Callbacks liefern es nur, wenn ihr Claim es enthält. Inline-lokale und Server-freie Callbacks ohne Server-Zulassung haben `null` als Ausführungsidentität, auch bei bekannten Eltern-Workflow-/Run-IDs. Historischer Prepared-local-Quellcode reicht seine validierte Zulassungs-ID weiter; dieses Quellverhalten belegt keine native Prepared-local-Unterstützung. Dies sind Quell-/Datenflussgrenzen, keine installierten Retry-Beobachtungen für jeden Ausführungsmodus.

## Aktivitäts-Heartbeats {#activity-heartbeats}

Rufen Sie bei entfernten Aktivitäten `ActivityContext::heartbeat($details)` während begrenzter Aktivitätsarbeit deutlich vor dem konfigurierten Heartbeat-Zeitlimit auf. Das erste Zeitfenster beginnt mit der Beanspruchung durch die Laufzeit, nicht beim Empfang der Aufgabe in PHP. Anfragelatenz, Pausen und Transportwiederholungen verbrauchen dieses Zeitfenster. Beachten Sie die [Taktempfehlungen](../features/heartbeats.md#heartbeat-cadence-and-receipts).

Die Methode gibt `void` zurück. Im direkten Handler-Pfad löst eine Stoppantwort `ActivityCancelled` aus. HTTP- und Transportfehler von `Client::heartbeatActivityTask()` erscheinen als `ServerException`. Ein kooperativ überwachter Worker kann seinen Callback bei einem fehlgeschlagenen Heartbeat oder einer Besitzprüfung stoppen oder aufgeben, statt dem Aktivitätscode eine normale Antwort zuzustellen. Verlassen Sie sich nicht darauf, dass Bereinigungscode immer läuft. Unterdrücken Sie keinen Fehler wegen verlorener Befugnis und melden Sie danach keinen Erfolg.

### Nach einem bestätigten Heartbeat fortsetzen {#resume-activity-checkpoint}

Wenn Worker und Server Version 1 der Heartbeat-Wiederaufnahme unterstützen, kann ein Heartbeat mit Anwendungsdaten einen Prüfpunkt für die logische Aktivitätsausführung speichern. Lies zu Beginn eines Wiederholungsversuchs mit `$context->lastHeartbeatCheckpoint()` die feste Momentaufnahme und den ursprünglichen Bestätigungszeitpunkt. Ein unterstützter Versuch ohne gespeicherte Details liefert `null`. Ein Kontext ohne Unterstützung meldet `ActivityHeartbeatResumeUnavailable`.

Geht die Heartbeat-Bestätigung verloren, setze mit dem fort, was der Server gespeichert hat. Wiederholungsrichtlinie und Fristen gelten weiter. Verwende stabile Idempotenzschlüssel und prüfe den Beleg des Anbieters, bevor du einen externen Vorgang wiederholst. Der externe Vorgang hat eine eigene Commit-Grenze. [Wiederholungsversuche und Idempotenz](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [SDK-Beispiel für Prüfpunkte](https://github.com/durable-workflow/sdk-php/blob/3.33.0/docs/sdk-reference.md#resume-an-activity-from-its-last-acknowledged-heartbeat).

Wenn ein externer Vorgang exklusiven Besitz voraussetzt, lass den Anbieter veraltete Fencing-Token ablehnen.

## Einen entfernten PHP-Worker ausführen {#run-a-remote-php-worker}

Workflow-Handler sind gewöhnliche Callables, die als geradliniger Code in einer
verwalteten Fiber laufen. Rufen Sie Operationen wie `WorkflowContext::activity()`
direkt auf. Das SDK pausiert die Fiber bei dauerhaften Entscheidungen und gibt
beim Replay aufgezeichnete Ergebnisse zurück, ohne externe Aktivitäten zu
wiederholen. Deklarieren Sie einen Workflow nicht als Generator und geben Sie
keine `WorkflowContext`-Befehle mit yield aus: Generator-Ergebnisse werden
abgelehnt. Der verwaltete Worker registriert Workflow- und Aktivitätstypnamen,
fragt das öffentliche Worker-Protokoll ab, sendet Heartbeats, schließt Tasks ab
oder meldet Fehler und fährt bei verfügbarem `pcntl` geordnet herunter.

### Auswahl des ersten Abschlusses {#first-completion-selection}

Mit `WorkflowContext::select()` starten Sie zwei unabhängige Mitglieder, etwa
eine Aktivität, einen Kind-Workflow, einen Timer, eine Bedingungswarteoperation
oder eine Gruppe von Kind-Workflows, und setzen beim ersten dauerhaft
festgeschriebenen Gewinner fort. Native Server lässt nur die Paare zu, die er in
`selection_member_pairs` auflistet, und lehnt andere Formen ab; siehe
[Auswahlpaare](../features/concurrency.md#selection-pairs).
Das zurückgegebene `SelectionResult` enthält stabile Mitgliedsschlüssel und
-identitäten sowie ein Handle je Mitglied:

```php
$selected = $ctx->select([
    'resolver' => fn () => $ctx->activity('resolve-request', [$requestId]),
    'deadline' => fn () => $ctx->sleep(2),
]);

if ($selected->key === 'deadline') {
    $selected->handles['resolver']->cancel();
}
```

Die Auswahl bricht Nichtgewinner nicht ab. Rufen Sie `await()` auf einem Handle
auf, um dessen späteres Ergebnis zu erhalten, oder `cancel()`, um expliziten
Abbruch aufzuzeichnen. Ein kalter Worker oder ein Replay abgeschlossener Historie
verwendet den aufgezeichneten Gewinner, selbst wenn doppelte oder spätere
Eingabe- und Terminalereignisse in anderer Reihenfolge zugestellt werden.
`cancel()` liefert void und meldet sein terminales Ergebnis nicht. Nur die
Historie `SelectionOperationCancelled` belegt, dass Abbruch gewonnen hat.
Replay geht über eine unmarkierte Abbruchanfrage hinweg. Wurde die Operation
zuerst abgeschlossen, liefert `await()` weiterhin dieses Ergebnis.

### Dauerangaben {#durations}

Ab PHP SDK 3.9.0 akzeptieren Workflow-Timer und -Zeitlimits Dauer-Strings und
Intervalle. `sleep()`, `deferTimer()`, der `timeout` von
`waitCondition()` und `deferCondition()`, die Optionen für Aktivitätszeitlimits,
die Kind-Workflow-Optionen `execution_timeout_seconds` und `run_timeout_seconds`
sowie die Service-Operation-Option `wait_timeout_seconds` akzeptieren Sekunden
als int oder float, einen String wie `'30 minutes'` oder ein `DateInterval` bzw.
`CarbonInterval`:

```php
use Carbon\CarbonInterval;

$verified = $ctx->waitCondition(
    static fn (): bool => $ctx->signals('verify') !== [],
    key: 'email-verified',
    timeout: '30 minutes',
);

$ctx->sleep(CarbonInterval::hours(2));

$receipt = $ctx->activity('payments.capture', [$orderId], [
    'start_to_close_timeout' => '30 seconds',
    'schedule_to_close_timeout' => '10 minutes',
]);
```

Jeder Wert wird einmalig in ganze Sekunden umgerechnet und dabei aufgerundet.
Daher zeichnen `'30 minutes'`, `1800` und `CarbonInterval::minutes(30)`
dieselbe Historie auf. Strings werden genau wie bei `timer()` und `await()` in der
eingebetteten Laravel-Bibliothek umgerechnet, sodass Dauerangaben beim Wechsel
in den Dienstmodus unverändert übernommen werden. Das SDK lehnt ISO-8601-Strings wie `'PT30M'` (übergeben
Sie stattdessen `new DateInterval('PT30M')`), negative Werte, Bruchteile eines
Monats oder einer längeren Kalendereinheit, Angaben mit mehr als 15 ganzzahligen Ziffern und
nicht parsebaren Text ab. Ein numerischer String wie `'30'` behält seine
bisherige Bedeutung: Timer und Bedingungszeitlimits runden ihn auf ganze
Sekunden auf, und Aktivitäts- und Kind-Workflow-Optionen geben ihn unverändert
weiter. Eine Dauer von null ist für Timer, Bedingungswarteoperationen und
`wait_timeout_seconds` gültig; Zeitlimits von Aktivitäten und Kind-Workflows
benötigen mindestens eine Sekunde. Frühere SDK-Releases akzeptieren nur
Sekunden. PHP SDK 3.9.0 fügt `nesbot/carbon` als erforderliche Abhängigkeit
zum Parsen von Dauerangaben hinzu. PHP SDK 3.52.0 und neuer erfordern Carbon
3.15.2 oder neuer (`^3.15.2`) und unterstützen Carbon 2 nicht mehr, da Carbon 2
keine Korrektur für
[GHSA-5m4p-gmwq-gpww](https://github.com/advisories/GHSA-5m4p-gmwq-gpww) oder
[GHSA-2v85-79j8-g549](https://github.com/advisories/GHSA-2v85-79j8-g549) enthält. Wenn
andere Abhängigkeiten Ihrer Anwendung Carbon auf 2.x festhalten, stellen Sie die
Anwendung auf Carbon 3 um, bevor Sie das SDK aktualisieren. Sehr große Dauer-Strings mit
Millisekunden- oder Mikrosekundenanteilen können unter Carbon 3 in andere ganze
Sekunden umgerechnet werden als unter Carbon 2. Bevor Worker mit Carbon 3 unter
Carbon 2 aufgezeichnete Historien im Replay verarbeiten, prüfen Sie diese
Dauerangaben oder stellen Sie sie auf ganzzahlige Sekunden um. Die
[Dauerreferenz des PHP SDK](https://php.durable-workflow.com/build/workflows-activities/#durations)
listet alle Einheiten auf.

## Replay-sichere Workflow-Zeit {#replay-safe-workflow-time}

`WorkflowContext::replayNow()` liefert replay-sichere UTC-Geschäftszeit als
`DateTimeImmutable`. Beim normalen Einstieg ist es der Start des Runs (bei einem Redrive-Nachfolger der Start des ursprünglichen Runs) aus dem
`replay_clock` der Aufgabe (Server 3.6.0 und neuer). Nach jedem unterstützten
verarbeiteten dauerhaften Schritt (Aktivitäten, Timer, Child-Workflows,
validierte Gruppen) ist es dessen aufgezeichnete Zeit. Ein
Bedingungswartevorgang, der für die v1-Auflösungsuhr markiert ist, liefert
seinen aufgezeichneten Auflösungszeitpunkt, wenn ein Signal ihn erfüllt (PHP SDK
3.39.0 und neuer, mit nativem Server 3.34.0 oder Workflow 2.48.0). Jeder andere
erfüllte Bedingungswartevorgang behält den vorherigen Wert, und ein
Bedingungswartevorgang mit Zeitüberschreitung liefert die aufgezeichnete Zeit
seines Timeout-Timers (PHP SDK 3.37.0 und neuer). Siehe
[Bedingungswartevorgänge](./python.md#condition-wait-clock).
Wiederholte Lesevorgänge zwischen dauerhaften Schritten liefern denselben Wert,
und jedes Replay liefert dieselben Werte. Nach `select()` liefert die Uhr die aufgezeichnete Zeit der Auswahlentscheidung (PHP SDK 3.36.0 und neuer), auch wenn ein unterlegenes Element später fertig wird. Ordnen Sie ausgegebene Ereignisse nach Stream-Offset, Outbox-Sequenz oder einem Workflow-lokalen Zähler, nicht nach diesem Zeitstempel.

Wo das SDK die Zeit nicht nachweisen kann, wirft es
`DurableWorkflow\Exception\ReplayClockUnavailable`. Das umfasst Seiteneffekte,
Versionsmarker und lokale Aktivitäten, die nicht verfügbar bleiben, bis Core
für sie eine gespeicherte Zeit festlegt. Eine Uhrlesung direkt nach einem
solchen Schritt ist weder zwischen Runnern noch in gemischten Flotten portabel;
siehe
[Uhrlesungen nach Inline-Schritten sind nicht portabel](./python.md#inline-step-clock-reads).
Query- und Update-Handler lesen
Historien-Snapshots und bauen den Workflow-Körper nie neu auf. Die vollständige
Liste, den Release-Status und den Upgrade-Hinweis finden Sie in der
[SDK-übergreifenden Uhrsemantik](./python.md#advancing-replay-clock).

## Timeout-Cleanup und das Historienbudget {#timeout-cleanup-and-history-budget}

PHP SDK 3.63.0 und neuer setzt beim Start ein
[fristgesteuertes Cleanup](../features/timeouts.md#timeout-cleanup).
`Client::startWorkflow()`, `signalWithStart()` und `prepareSignalWithStart()`
nehmen `timeoutCleanupSeconds` entgegen, das nur gesendet wird, wenn es gesetzt
ist. Ein Kind-Workflow nimmt die Option `timeout_cleanup_seconds` entgegen, in
Sekunden oder in jeder Dauerform. Das SDK lehnt ein Budget außerhalb von 1 bis
86.400 Sekunden oder eines, das nicht kürzer als jeder gesetzte Timeout ist, ab,
bevor es die Anfrage sendet. Wenn kein aktiver Worker an der Queue
Timeout-Cleanup meldet, wirft der Start
`DurableWorkflow\Exception\TimeoutCleanupNotSupported`. Das ist die Ablehnung
`422 timeout_cleanup_not_supported` des Servers, mit der Queue in `$taskQueue`.
Ein PHP-Worker meldet Timeout-Cleanup, wenn er mit
`enableCooperativeCancellation: true` läuft.

```php
$client->startWorkflow('orders.process', $orderId, 'orders',
    executionTimeoutSeconds: 3600,
    timeoutCleanupSeconds: 120,
);
```

`WorkflowContext::historyBudget()` gibt das
[Historienbudget](../features/continue-as-new.md#history-budget) des Servers für
den aktuellen Workflow-Task zurück: `eventCount`, `sizeBytes`, `fanOut`,
`pressure`, `pressureDimensions` und `continueAsNewRecommended`. Die erste
Ausführung zeichnet den gelesenen Wert als Seiteneffekt in der Historie auf, und
jedes Replay gibt den aufgezeichneten Wert zurück. Eine Schleife, die auf die
Empfehlung hin als neuer Lauf fortsetzt, setzt daher bei jedem Replay in
derselben Iteration fort. Jeder Aufruf zeichnet ein Ereignis auf.

## Kompatibilität am Einstieg und Wiederherstellung {#entry-compatibility-and-recovery}

**Veröffentlichte Unterstützung.** PHP SDK 2.5.4 hat den nachfolgenden Einstiegsschutz eingeführt, ergänzt durch Routing und Wiederherstellung in Server 2.9.9. Dies sind die Mindestversionen für diese Funktionen. Installieren Sie aktuelle stabile Versionen, um Sicherheitskorrekturen zu erhalten.

Der verwaltete Worker prüft die aufgezeichnete positionelle Eingabe des Handlers vor dem Eintritt in dessen Fiber. Fehlende erforderliche Argumente oder inkompatible deklarierte PHP-Typen lösen `DurableWorkflow\Exception\WorkflowEntryArgumentsMismatch` aus und melden den Aufgabengrund `workflow_entry_arguments_mismatch`. Optionale Standardwerte gelten nur für ausgelassene Eingaben; sie ersetzen niemals einen inkompatiblen aufgezeichneten Wert. Ein `TypeError` nach erfolgreichem Einstieg bleibt ein Anwendungsfehler.

Der Worker kündigt `workflow_entry_arguments_validation` automatisch an. Mit der passenden Serverunterstützung wird eine abgelehnte Aufgabe für Replay blockiert, während der ursprüngliche Lauf nichtterminal bleibt. Eine ältere Laufzeit kann die fehlgeschlagene Aufgabe stattdessen wiederholen; ein SDK-Upgrade allein belegt daher nicht den vollständigen Wiederherstellungsvertrag.

Prüfen Sie das Original mit `Client::describeWorkflow($workflowId, $runId)` und dem Debug-Endpunkt für den ausgewählten Lauf. Stellen Sie kompatiblen Code wieder her, bevor Sie `Client::repairWorkflow($workflowId, $runId)` aufrufen. Prüfen Sie anschließend, dass derselbe Lauf fortgesetzt wird, ohne Eingabe, Historie, Routing-Identität oder Fristen zu ändern. Fangen Sie diesen Fehler nicht im Workflow-Rumpf ab und reparieren Sie inkompatiblen Code nicht immer wieder. Siehe [Wiederherstellung im Servicemodus](../failures-and-recovery.md#service-entry-recovery) und [Routing nach Definition](./worker-compatibility-routing.md#definition-fingerprint-evolution).

## Laravel- und Symfony-Brücken {#laravel-and-symfony-bridges}

Dasselbe Paket liefert offizielle Brücken für den
[Laravel-Service-Modus](https://github.com/durable-workflow/sdk-php#laravel-service-mode)
und den [Symfony-Service-Modus](https://github.com/durable-workflow/sdk-php#symfony-service-mode).

Ab PHP SDK 3.51.0 liest die Laravel-Brücke die
[Umgebungsvariablen, die alle SDKs gemeinsam verwenden](./sdk-environment.md),
für Server-URL, Zugangsdaten, Namespace und Task-Queue.

Um eine bestehende Laravel-Anwendung von Workflow v1 oder der eingebetteten
Bibliothek auf diese Brücke umzustellen, einschließlich Auslaufen und Rollback,
folgen Sie [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/).

### Handler der Laravel-Brücke registrieren {#laravel-bridge-handlers}

Der Laravel-Worker im Service-Modus bedient nur die Klassen, die unter `handlers` in
`config/durable-workflow.php` aufgeführt sind. Er löst jede aufgeführte Klasse aus dem
Container auf und registriert ihre `#[Workflow]`- und `#[Activity]`-Methoden. Die Anwendung
wird nicht nach attributierten Klassen durchsucht. Eine Klasse, die nicht aufgeführt ist, wird
daher nie bedient, und der Worker warnt nicht davor. Tragen Sie jede neue Workflow- oder
Aktivitätsklasse in derselben Änderung in die Liste ein:

```php
// config/durable-workflow.php
'handlers' => [
    App\Workflows\OrderWorkflow::class,
    App\Activities\OrderActivities::class,
],
```

Sobald sich `php artisan durable-workflow:worker` beim Server registriert hat, gibt er die
Workflow- und Aktivitätstypen aus, die er bedient:

```text
Registered and polling: runtime=localhost:8080 namespace=default queue=php-workers workflows=[orders.process] activities=[orders.charge, orders.refund] credential_role=worker.
```

Prüfen Sie, dass jeder Typ, den das Deployment braucht, in `workflows=[...]` oder
`activities=[...]` erscheint, auch Aktivitäten, die Rust- oder Python-Workflows aufrufen. Der
Worker protokolliert dieselben Werte außerdem als `worker.registered_and_polling`, mit
`workflow_types` und `activity_types` im Log-Kontext, sodass eine Deployment-Prüfung sie aus dem
Log lesen kann. Mit einer leeren `handlers`-Liste startet der Worker nicht.
[Aktivitätsoptionen in den SDKs](./activity-options.md) ordnet die Optionen einander zu, die
PHP-, Python- und Rust-Workflows an dieselbe Aktivität übergeben.

## Worker-Interceptors {#worker-interceptors}

Worker-Interceptors sind ab PHP SDK 3.32.0 verfügbar. Übergeben
Sie geordnete `interceptors` an `Worker::create()` (oder den `Worker`-Konstruktor),
um Audit-Logging, Metrik-Tags, Mandantenkontext oder Tracing einmal um jeden Task
herum hinzuzufügen, statt in jedem Handler. Jeder Interceptor implementiert
`DurableWorkflow\Worker\Interceptor\WorkerInterceptor`; erweitern Sie
`PassthroughWorkerInterceptor`, um nur die benötigten Hooks zu implementieren. Die
Form der Hooks entspricht den Interceptors des [Python](./python.md#worker-interceptors)-
und des [Rust](./rust.md#worker-interceptors)-SDK.

Dieser Audit-Interceptor protokolliert jedes Ergebnis eines Workflow-Tasks und
jeden Aktivitätsversuch:

```php
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Interceptor\ActivityInterceptorContext;
use DurableWorkflow\Worker\Interceptor\PassthroughWorkerInterceptor;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskInterceptorContext;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskOutcome;
use Psr\Log\LoggerInterface;

final class AuditInterceptor extends PassthroughWorkerInterceptor
{
    public function __construct(private readonly LoggerInterface $audit)
    {
    }

    public function executeWorkflowTask(WorkflowTaskInterceptorContext $context, callable $next): WorkflowTaskOutcome
    {
        $outcome = $next($context);
        $this->audit->info('workflow task', [
            'workflow_id' => $context->workflowId,
            'workflow_type' => $context->workflowType,
            'attempt' => $context->workflowTaskAttempt,
            'replayed_history' => $context->replaying,
            'commands' => $outcome->commandTypes(),
        ]);

        return $outcome;
    }

    public function executeActivity(ActivityInterceptorContext $context, callable $next): mixed
    {
        $this->audit->info('activity started', [
            'activity_type' => $context->activityType,
            'attempt' => $context->attemptNumber,
            'workflow_id' => $context->workflowId,
        ]);
        try {
            return $next($context);
        } finally {
            $this->audit->info('activity finished', ['activity_type' => $context->activityType]);
        }
    }
}

$worker = Worker::create($client, 'orders', container: $container,
    interceptors: [AuditInterceptor::class]);
```

| Hook | Kontext | Rückgabe von `$next` |
| --- | --- | --- |
| `executeWorkflowTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `workflowId`, `runId`, `workflowTaskAttempt`, `historyLength`, `replaying` (auch `replayState()`), `updateId`, `observabilitySupported` | `WorkflowTaskOutcome` mit einer Kopie der Befehle |
| `executeActivity($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `activityType`, `arguments`, `attemptNumber`, `taskId`, `activityAttemptId`, `workflowId`, `runId`, `local`, `activityContext`, `observabilitySupported` | das Aktivitätsergebnis |
| `executeQueryTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `queryName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | das Abfrageergebnis |
| `executeUpdateValidation($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `updateName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | `UpdateValidationOutcome` mit `approved`, `reason`, `message`, `failureType`, `validationErrors` |

Interceptors laufen in der angegebenen Reihenfolge. Der erste Interceptor ist der
äußerste Wrapper: Er läuft vor dem Task als erster und nach ihm als letzter. Jeder
Hook ruft `$next($context)` auf, um die Kette fortzusetzen. Ist Tracing
konfiguriert, bleiben die eingebauten Worker-Spans am weitesten außen, sodass
Interceptors innerhalb des aktiven Task-Spans laufen.

Interceptors für Workflow-Tasks können den Determinismus nicht verletzen:

- `executeWorkflowTask` umschließt den Workflow-Code, der die Befehle eines
  Workflow-Tasks erzeugt, einmal pro Task-Versuch. `replaying` ist `true`, wenn
  frühere Workflow-Tasks bereits Befehle aufgezeichnet haben, sodass der
  Workflow-Code zuerst dieses festgeschriebene Präfix erneut ausgeführt hat. Das
  Ergebnis enthält nur die Befehle, die dieser Task hinzufügt; wiedergegebene
  Befehle werden nie erneut übermittelt.
- `replayState()` meldet dasselbe als `WorkflowReplayState`, den auch
  `WorkflowContext::replayState()` verwendet: `Replaying` oder `Executing`.
- Ein wiederholter Versuch (`workflowTaskAttempt > 1`) kann ein Ergebnis
  wiederholen, dessen Task fehlgeschlagen ist; gestalten Sie externe
  Audit-Schreibvorgänge daher idempotent.
- Update-Tasks (`updateId` gesetzt) führen den Update-Handler gegen den
  festgeschriebenen Zustand aus, ohne den Workflow-Rumpf erneut auszuführen; bei
  ihnen meldet `replaying` nur, dass frühere Befehle existieren.
- Der Worker übermittelt genau die Befehle, die der Workflow-Code erzeugt hat. Das
  Ergebnis ist eine Kopie; die Rückgabe eines anderen Ergebnisses oder die
  Übergabe eines anderen Kontexts an `$next` ändert nichts.
- Ein Fehler aus dem Workflow-Code erreicht den Worker unverändert, selbst wenn
  ein Interceptor ihn abfängt und normal zurückkehrt.
- Eine von einem Interceptor ausgelöste Ausnahme lässt den Workflow-Task
  fehlschlagen. Es wird nichts aufgezeichnet, und der Server wiederholt den Task.
  Wird `$next` übersprungen oder mehr als einmal aufgerufen, schlägt der Task mit
  `WorkflowTaskInterceptorViolation` fehl.

Update-Validierungs-Interceptors (`executeUpdateValidation()`) umschließen die
Ausführung des Validators eines Updates, bevor der Server das Update annimmt.
Sie sehen die Entscheidung als schreibgeschütztes `UpdateValidationOutcome` und
können weder die Entscheidung noch die Argumente des Updates oder die Historie
ändern, die der Validator liest: Der Validator läuft immer schreibgeschützt in
seiner eigenen Fiber mit der Kopie des Tasks, die der Worker hält, und der
Worker antwortet mit der eigenen Entscheidung des Validators. Eine Ausnahme aus
dem Interceptor oder ein übersprungener oder mehrfacher Aufruf von `$next`
(`UpdateValidationInterceptorViolation`) beantwortet den Task mit
`update_validation_worker_failed`; das Update wird also nicht angenommen, und
der Aufrufer kann es erneut versuchen.

Aktivitäts- und Abfrage-Interceptors dürfen Argumente mit
`$context->withArguments(...)` ändern und den Rückgabewert verändern, weil
Aktivitätsergebnisse einmal aufgezeichnet werden und Abfragen nichts aufzeichnen.
Aktivitätsausnahmen durchlaufen jeden Interceptor, sofern keiner sie behandelt.
Aktivitäts-Interceptors umschließen entfernte und lokale Aktivitäten; `local`
unterscheidet sie. Bei kooperativem Abbruch laufen die Callbacks entfernter,
kooperativer lokaler und vorbereiteter lokaler Aktivitäten samt ihren
Interceptors im Kindprozess der Aktivität, sodass Speicheränderungen dort den
Worker-Prozess nicht erreichen.

### Container- und Framework-Konfiguration {#worker-interceptor-configuration}

Übergeben Sie Interceptor-Instanzen oder Klassennamen. Klassennamen werden aus
dem an den Worker übergebenen PSR-11-Container aufgelöst, genauso wie Handler mit
Attributen. Ohne Container darf ein Klassenname keine erforderlichen
Konstruktorargumente haben.

Im Service-Modus von Laravel und Symfony listen Sie Interceptor-Klassen unter
`worker.interceptors` auf. Sie werden in dieser Reihenfolge aus dem
Framework-Container aufgelöst:

```php
// config/durable-workflow.php
'worker' => [
    'interceptors' => [App\Durable\AuditInterceptor::class],
],
```

```yaml
# config/packages/durable_workflow.yaml
durable_workflow:
  worker:
    interceptors:
      - App\Durable\AuditInterceptor
```

Die [PHP-SDK-Referenz](https://github.com/durable-workflow/sdk-php/blob/main/docs/sdk-reference.md#worker-interceptors)
enthält den vollständigen Interceptor-Vertrag.

## Query-Ergebnisse mit Binärwerten {#query-binary-results}

PHP SDK 3.18.2 korrigiert Query-Completions für gültige Avro-Ergebnisse mit verschachtelten `AvroBinaryValue`-Bytes. `result_envelope` bleibt maßgeblich. Das SDK lässt nur die optionale einfache `result`-Projektion weg, wenn sie nicht JSON-kodiert werden kann; gewöhnliche JSON-kompatible Ergebnisse behalten diese Projektion.

[Kontrollen mit veröffentlichtem, installiertem PHP 3.18.2 / nativem Server 3.9.1](https://github.com/durable-workflow/sdk-php/pull/415#issuecomment-6858062312) (PHP 8.3.36, linux/amd64, SQLite) prüfen einen tatsächlichen Worker-Roundtrip für verschachtelte Binärbytes, gewöhnliches JSON, vorzeichenbehaftete Null und `null` sowie Workflow-Abschluss und geordnete Worker-Abmeldung. Dies ist eine kompatible Query-Korrektur; sie fügt keine Capability hinzu und belegt weder vollständige Request-Key- noch Timeout-Cleanup-Unterstützung. Siehe den [PHP-Query-Leitfaden](https://php.durable-workflow.com/build/messages/#register-a-read-only-query).

## Ein akzeptiertes Update später lesen {#read-an-update-outcome}

Das ausgewählte PHP SDK %%artifact.publishedPhpSdkVersion%% liest ein aufbewahrtes Update anhand seiner stabilen ID, ohne es erneut anzunehmen. `Client::updateOutcome($workflowId, $updateId)` verwendet standardmäßig `waitFor: 'completed'`: Ausstehende Arbeit löst `UpdateStillPending` aus; ein abgeschlossenes Ergebnis darf `null` sein. `updateOutcomeReceipt()` verwendet standardmäßig `waitFor: 'accepted'` und liefert den Server-Beleg, sodass `update_status` und `wait_timed_out` getrennt vom abgeschlossenen Ergebnis geprüft werden können.

Diese GET-Lesezugriffe benötigen die Capability `update_outcome_reads` (nativer Server ab 3.6.0). Ohne sie wirft das SDK `LogicException` und sendet das Update nicht erneut. Eine ausstehende erste `updateWorkflow()`-Annahme behält die Request-ID des Aufrufers. Ein ausstehender GET-Lesezugriff behält `updateId`, aber der ursprüngliche Request-Key kann fehlen: `$pending->requestId` ist dann `''`, also unbekannt. Lesen Sie mit dieser Update-ID weiter; senden Sie niemals einen leeren, abgeleiteten oder internen gehashten Schlüssel als ursprüngliche Request-ID.

Der [veröffentlichte PHP-Leitfaden](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update) zeigt Handler und Client-Ablauf. [Kontrollen mit installiertem PHP 3.18.1 / nativem Server 3.9.1](https://github.com/durable-workflow/sdk-php/pull/411#issuecomment-6855609359) prüfen den Übergang von ausstehend zu abgeschlossenem null ohne zweite Update-Annahme sowie die [Behandlung der Completion-Größe](./server-config-reference.md#workflow-task-completion-size). Diese Nachweise belegen weder die vollständige Request-Key-Akzeptanz unter dem gemeinsamen #216 noch native Timeout-Cleanup-Unterstützung.

### Fehler bei Update-Eingaben und beim Replay {#update-input-and-replay-failures}

Seit PHP-SDK 3.44.0 meldet ein Worker, der die Argumente eines zugewiesenen Updates nicht dekodieren oder binden kann, vor dem Handler-Aufruf `update_argument_decode_failed` mit einem festen Text. Das Update schlägt fehl und der Lauf wird fortgesetzt. Beim Replay führen unlesbare, festgeschriebene Update-Argumente zu einem Workflow-Task-Fehler mit `payload_type_mismatch` und der Sequenznummer des Verlaufsereignisses. Ein kompatibler Worker kann denselben Lauf fortsetzen. PHP liest aufgezeichnete Updates mit `updates()`, ohne ihre Handler erneut auszuführen.

Ohne Payload-Schutz lehnt Native Server beim Absenden Argumente, die nicht zum Handler-Vertrag des Laufs passen, mit `invalid_update_arguments` ab. Das Update wird keinem Worker zugewiesen. Mit Payload-Schutz prüft der Worker die Argumente.

In Native Server 3.35.0 enthält der Fehlerbeleg für den Aufrufer eine Meldung und eine Fehler-ID. Der Ausnahmetyp steht nur beim ungeschützten Ereignis `UpdateCompleted` im Verlauf. Mit Payload-Schutz zeichnet Native `ProtectedUpdateFailed` auf und gibt die allgemeine Meldung „Protected update execution failed.“ zurück. [Server #1508](https://github.com/durable-workflow/server/issues/1508) verfolgt den Erhalt des festen Codes für geschützte Fehler.

## Upgrade auf PHP-SDK 3.12 bis 3.14 {#upgrade-to-3-12-through-3-14}

PHP `^8.1`, die Mindestanforderungen der Laravel-Bridge, Worker-Protokoll `1.20` und Steuerungsebene `2` sind gegenüber 3.11 unverändert. Prüfen Sie vor dem Deployment diese Verhaltensänderungen:

- **Updates, die länger als ihr Warten dauern.** Ab 3.13 werfen `Client::updateWorkflow()` und `WorkflowHandle::update()` `UpdateStillPending`, wenn ein Warten mit `waitFor: 'completed'` endet, bevor das Update fertig ist. Frühere Versionen gaben die Server-Quittung zurück, als wäre sie das Ergebnis des Updates. Um weiter zu warten, rufen Sie das Update erneut mit `$pending->requestId` auf. Das wendet das Update nicht zweimal an.
- **Veraltete Worker-Registrierung.** Ab 3.13 registriert sich `Worker::run()` nach `stale_worker_registration` erneut, statt anzuhalten. Aufgaben des abgegrenzten Workers werden ohne Abschluss verworfen. Workflow-Aufgaben bietet der Server erneut an, und einer Aktivität gibt er einen weiteren Versuch, wenn ihre [Wiederholungsrichtlinie](./activity-options.md#default-attempts) einen erlaubt. Jede Wiederherstellung protokolliert `worker.reregistered` und erhöht `durable_workflow_worker_reregistrations`. Übergeben Sie `stopOnStaleRegistration: true`, um das alte Verhalten beizubehalten.
- **Backoff lokaler Aktivitäten.** Ab 3.13 wiederholt eine lokale Aktivität mit mehr Wiederholungen als Einträgen in `backoff_seconds` die letzte Verzögerung, statt sofort erneut zu versuchen, wie vom Server geplante Aktivitäten.
- **Bedingungswartevorgänge in Gruppen auf dem nativen Server.** Der native Server akzeptiert noch keine Bedingungs- oder Signalwartevorgänge innerhalb von `all()` oder `parallel()`. Ab 3.13.1 lässt der Worker diese Workflow-Aufgabe mit `grouped_condition_wait_unsupported` fehlschlagen und läuft weiter, statt sich zu beenden. Warten Sie auf die Bedingung außerhalb der Gruppe.

Neu in diesen Versionen:

- **Sticky-History-Suffixe (3.14).** Worker melden `sticky_history_suffix`. Auf Server 3.5.0 oder neuer erhält ein Worker, der die Historie einer Ausführung bereits hält, nur die Ereignisse nach der zwischengespeicherten Sequenz. Ein Suffix, das die zwischengespeicherte Historie nicht exakt fortsetzt, wird verworfen und die vollständige Historie abgerufen. Ältere Server senden weiterhin die vollständige Historie.
- **Zeitplanursprung (3.13).** `WorkflowContext::scheduleOrigin()` liefert die Zeitplan-ID, den Auslösezeitpunkt und die Auslösenummer des Zeitplanlaufs, der die Ausführung gestartet hat, oder `null` bei einem gewöhnlichen Start. Der Wert ist beim Replay derselbe. Ab Server 3.5.0 behält eine mit Continue-as-new fortgesetzte Ausführung ihren Zeitplanursprung.
- **Aktivitätsfortsetzungen (3.12).** Übergeben Sie dem `Worker`-Konstruktor `enableActivityContinuation: true`, um die nächsten Workflow-Befehle zusammen mit einem erfolgreichen Aktivitätsergebnis zu senden, wenn der Server `activity_workflow_continuation` meldet (nativer Server 3.4.0 oder neuer). Standard ist `false`. Das Aktivieren kostet derzeit Durchsatz: In unserem Benchmark unter Last liefen Workflows damit 24–49 % langsamer und benötigten doppelt so viele Datenbanktransaktionen ([Messung](https://github.com/durable-workflow/server/issues/1078)). Verwenden Sie 3.12.1 oder neuer, wenn Sie es aktivieren, und leeren oder deaktivieren Sie solche Worker, bevor Sie den Server zurückstufen oder ältere Server-Knoten hinzufügen. Ab PHP SDK 3.38.0 verwendet eine weggelassene Option Aktivitätsfortsetzung Version 2, wenn der Server sie aushandelt, und behält sonst den gewöhnlichen Abschluss bei. Übergeben Sie `false`, um sie abzuschalten ([Worker-Leitfaden](https://github.com/durable-workflow/sdk-php/blob/main/docs/portal/build/workers.md#activity-continuations)).

Die vollständige Liste steht im [Changelog zu 3.14.0](https://github.com/durable-workflow/sdk-php/blob/3.14.0/CHANGELOG.md).

## Upgrade auf PHP SDK 3.10 und 3.11 {#upgrade-to-3-10-and-3-11}

Lesen Sie vor der Bereitstellung den [Upgrade-Leitfaden des PHP SDK](https://github.com/durable-workflow/sdk-php/blob/3.11.0/docs/portal/operate/upgrading.md).
Aktualisieren Sie alle Worker, die Arbeit aus einer Task-Warteschlange erhalten
können, gemeinsam, einschließlich Standby- und Autoscaling-Pools.

- **Laravel-Brücke.** Ab 3.10 folgt die Laravel-Service-Modus-Brücke
  Workflow 2.21: PHP `^8.2` und gepatchtes Laravel `^12.69.0|^13.30.0`. Laravel
  10 und 11 werden nicht mehr unterstützt. Der Provider verweigert nicht
  unterstützte oder unbekannte Framework- und PHP-Versionen, bevor er
  irgendetwas registriert. Das reine SDK behält die Unterstützung für PHP
  `^8.1` und Symfony 6.4/7/8 bei.
- **Bedingungs-Fingerprints.** Ab 3.10 zeichnen neue Bedingungswarteoperationen
  v2-Prädikat-Fingerprints (`dwphp2:sha256:`) auf. Ältere Worker lehnen sie ab;
  ein Zurückrollen der Worker unter 3.10, nachdem v2-Warteoperationen
  existieren, kann daher das Replay fehlschlagen lassen. Stoppen Sie ältere
  Worker oder lassen Sie sie auslaufen, bevor Ersatz-Worker starten, stellen Sie
  PHP-Quellen atomar bereit und starten Sie jeden langlebigen Worker neu,
  einschließlich Workern mit OPcache. Worker, die v2-Warteoperationen erneut
  abspielen, benötigen den Tokenizer von PHP. Bestehende
  v1-Warteoperationen erfordern weiterhin eine exakte Übereinstimmung der
  Quellzeile.
- **Statische Anmeldedaten.** Ab 3.10 werden statische Anmeldedaten so
  validiert, wie sie übergeben werden. Fehlerhaftes UTF-8, Unicode-Leerraum an
  einem der Ränder und eingebettete Steuerzeichen führen jetzt zu einem Fehler,
  statt entfernt oder ignoriert zu werden. Prüfen Sie vor dem Upgrade gemeinsame
  Werte sowie Client-, Worker- und Framework-Werte für die Übergabe zwischen
  Prozessen.
- **Fristen pro Vorkommen.** In 3.11 behält eine neue Bedingungswarteoperation
  auf oberster Ebene ihre erste Frist über falsche Aufweckvorgänge hinweg bei,
  wenn der Server `condition_wait_occurrence_deadline` ankündigt (nativer
  Server 3.3.0 oder neuer). Ohne diese Fähigkeit senden Worker dieselben Befehle
  wie bisher. Gruppierte Bedingungswarteoperationen nehmen noch nicht daran
  teil. Aktualisieren Sie bei einem älteren Server zuerst jeden Worker der
  Warteschlange auf 3.11, bevor Sie den Server aktualisieren. Bei einem Server,
  der die Fähigkeit bereits ankündigt, lassen Sie jeden älteren Worker auslaufen
  oder stoppen ihn, bevor irgendein 3.11-Worker die Warteschlange verarbeitet.
  Sobald eine verankerte Warteoperation existiert, rollen Sie die Worker dieser
  Warteschlange nicht unter 3.11 zurück.

PHP SDK 3.10 ergänzt außerdem `WorkflowContext::startChildWorkflow()`. Die
Methode gibt ein `ChildWorkflowHandle` zurück, sobald der Start des
Kind-Workflows festgeschrieben ist, und benötigt eine Laufzeit, die
`child_workflow_start_turn` ankündigt. Weitere Ergänzungen sind
`ActivityContext::activityExecutionId`, optionale typisierte Deklarationen für
`upsertSearchAttributes()`, verzögert ladende Iteratoren für Workflow-Listen und
Verlauf sowie die Worker-Option `enableCompletionPipelining`, deren Standardwert
`false` ist. Mit Abschlüssen übertragene Polls werden nur verwendet, wenn die
Laufzeit sie ankündigt. Die vollständige Liste finden Sie im
[Changelog zu 3.11.0](https://github.com/durable-workflow/sdk-php/blob/3.11.0/CHANGELOG.md).

## Protokoll- und Release-Grenze {#protocol-and-release-boundary}

Das SDK deklariert seinen unterstützten Server-Bereich, die Worker-Protokollversion,
Control-Plane-Version und Nutzlast-Codecs in Composer-Metadaten. Der Server
veröffentlicht seine akzeptierten Protokolle und Codecs zusätzlich über
`GET /api/cluster/info`. Prüfen Sie die Laufzeiterkennung bei der Bereitstellung,
statt Kompatibilität aus einer Server-Patchversion abzuleiten.

Das PHP SDK wird unabhängig vom Laravel-Paket versioniert. Behalten Sie die
genaue veröffentlichte Versionsbindung in ausführbaren Beispielen bei und
prüfen Sie bei SDK-Upgrades die Release Notes. Kompatibilität folgt dem
deklarierten SDK-Vertrag, nicht übereinstimmenden Paketversionsnummern.

## Verwandte Referenzen {#related-references}

- [Eigenständiger Server](/docs/polyglot/server/)
- [Bereitstellungsmodi](/docs/polyglot/deployment-modes/)
- [Worker-Protokoll](/docs/polyglot/worker-protocol/)
- [Fähigkeitsindex](/docs/capabilities/)
- [PHP-Entwicklerportal](https://php.durable-workflow.com/)
- [PHP-API-Referenz](https://php.durable-workflow.com/api/)
- [Ausführbarer PHP-Schnellstartvertrag](https://php.durable-workflow.com/quickstart-contract.json)
- [PHP-SDK-Quellcode](https://github.com/durable-workflow/sdk-php)

## Offene Läufe auf einem Versionszweig {#workflow-version-usage}

PHP-SDK 3.19.0 und neuer bieten `Client::workflowVersionUsage($workflowType, $changeId, $minVersion, $state, $limit, $cursor)`. Die Methode liefert eine typisierte Seite offener Läufe: Zählungen für legacy-, current- und unknown-Läufe, Zustand, aufgezeichnete Version und unknown-Grund jedes Laufs sowie einen opaken `nextCursor`. Sie erfordert einen Server, der `capabilities.workflow_version_usage` ankündigt (Server 3.12.0 oder neuer). Ältere Server lösen `ServerCapabilityUnavailable` aus, bevor eine Nutzungsanfrage gesendet wird. Verwenden Sie sie für die [Versionsnutzungsprüfung](/docs/features/versioning/#check-version-usage), bevor Sie einen Versionszweig ausmustern.

## Seiten für Workflow-Listen und Verlauf {#workflow-list-and-history-pages}

Diese veröffentlichten Aufrufe liefern **eine Seite**, keinen automatischen vollständigen Abruf: `Client::listWorkflows(...)` / `Client::workflowHistory(...)`. Setzen Sie mit dem zurückgegebenen undurchsichtigen Token fort und behalten Sie Namespace, Filter und Workflow/Lauf bei. Enden Sie beim letzten null/leeren Token und behandeln Sie Seitenfehler ausdrücklich. Eine Teilseite ist kein Replay-Bundle. Nutzen Sie für Offline-Replay die Verlaufsexport-API des SDK. Der [veröffentlichte Client PHP 3.2.0](https://github.com/durable-workflow/sdk-php/blob/3.2.0/src/Client.php) definiert die Seitenparameter.

PHP SDK 3.10.0 und neuer bieten zusätzlich `Client::iterateWorkflows()` und `Client::iterateWorkflowHistory()`. Sie lesen eine vollständige Workflow-Liste oder den Verlauf eines exakten Laufs verzögert, Seite für Seite, und behalten dabei den undurchsichtigen Cursor, Namespace und Filter bei. Fehler auf späteren Seiten werden weitergegeben; fehlerhafte Fortsetzungen oder Token-Zyklen werden abgelehnt, statt die Ausgabe abzuschneiden oder in eine Schleife zu geraten. Siehe den [veröffentlichten Client PHP 3.11.0](https://github.com/durable-workflow/sdk-php/blob/3.11.0/src/Client.php).

Eine regulär aus der Registry installierte Beobachtung mit PHP SDK **3.18.2** und nativem Server **3.8.0** lieferte 5 gefilterte Workflows über 3 Listenseiten mit je zwei Einträgen sowie alle 3 Ereignisse des ursprünglichen Laufs über 2 Seiten mit je zwei Einträgen. Sie prüfte verzögerte Erstellung und erste Ausgabe, den Ausschluss eines fremden Typs und die Abmeldung des Workers. Siehe den [Installationsnachweis](https://github.com/durable-workflow/sdk-php/pull/425#issuecomment-6941089985) und den [PHP-Client-Leitfaden](https://php.durable-workflow.com/getting-started/client-setup/). Dieser Nachweis gilt nur für sein benanntes Tupel und qualifiziert keine andere Sprachbindung oder Runtime.

## Begrenzte Fehlerberichte {#bounded-failure-reports}

Das PHP SDK **3.5.0** führte begrenzte ausgehende Fehlerberichte ein. Standardmäßig gelten **62 KiB UTF-8 für die Meldung**, **128 KiB für den Stack**, **64 KiB für gemeinsam serialisierte optionale Details und Diagnosen** und **1 MiB für den vollständigen JSON-codierten Body**. Markierungen, JSON-Escaping, die Claim-Identität und weitere Befehle im Batch zählen zum Body-Limit. Ein niedrigeres konfiguriertes oder vom Transport gemeldetes Limit hat Vorrang. Fehlertyp, Klasse, Code, Retry-Regeln und Claim-Identität bleiben erhalten.

`withFailureReportLimit()` gibt einen neuen Client mit einem kleineren Budget für die gesamte Anfrage zurück, von 1 bis 1.048.576 Bytes. Verwenden Sie die zurückgegebene Instanz. Ein vom Transport gemeldetes niedrigeres Limit gilt ebenfalls.

```php
<?php

use DurableWorkflow\Client;

$client = (new Client(
    baseUri: 'https://workflow.example.com',
    controlToken: 'operator-token',
    workerToken: 'worker-token',
))->withFailureReportLimit(512 * 1024);
```

Eine sichtbare Kürzungsmarkierung und die ursprünglichen Byte-Anzahlen kennzeichnen gekürzte Felder. Avro-Details bleiben vollständig erhalten oder werden als Ganzes weggelassen. Ein nicht darstellbarer erforderlicher Umschlag löst vor der HTTP-Übertragung `DurableWorkflow\Exception\FailureReportRefused` aus. Lokale Fehler werden normalisiert, bevor der Workflow-Code sie beobachtet. Dadurch sehen die erste Ausführung und ein kalter Replay dieselbe gespeicherte Meldung. Eine bereits beobachtete lokale Meldung bleibt bei der abschließenden Größenanpassung des Batches unveränderlich.

## Ursachen von Aktivitätsfehlern {#activity-failure-causes}

PHP SDK **3.53.0** und neuer kann mit einer Kette portabler Ursachen melden, warum eine Aktivität fehlgeschlagen ist. Verketten Sie `FailureCause`-Exceptions über `previous` unter der `ActivityFailure`, die unmittelbare Ursache zuerst:

```php
use DurableWorkflow\Exception\ActivityFailure;
use DurableWorkflow\Exception\FailureCause;

throw new ActivityFailure('ledger.limit_exceeded', 'The ledger limit was exceeded', 7,
    previous: new FailureCause('ledger.storage_busy', 'Storage busy.',
        new FailureCause('ledger.connection_reset', 'Connection reset.')));
```

Workflow-Code liest sie mit `ActivityFailed::causes()`, das `ActivityFailureCause`-Objekte mit `failureType` und `message` zurückgibt:

```php
use DurableWorkflow\Exception\ActivityFailed;

$reasons = [];
try {
    $context->activity('ledger.post', [$entry]);
} catch (ActivityFailed $failure) {
    foreach ($failure->causes() as $cause) {
        $reasons[] = $cause->failureType.': '.$cause->message;
    }
}
```

Der Worker sendet Ursachen nur, wenn der Server die Fähigkeit `activity_failure_cause_chain` ankündigt. Dafür ist der native Server 3.54.0 oder neuer mit `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` nötig. Mit Payload-Schutz sendet er keine. Die Liste endet am ersten Glied, das keine `FailureCause` ist, und an der ersten Ursache, die nicht in die angekündigten Grenzen passt. Zeichenketten werden nie gekürzt oder abgeschnitten. Lehnt der Server die Liste ab, protokolliert der Worker `worker.activity_failure_causes_refused` und meldet denselben Fehler noch einmal ohne Ursachen. Ursachen ändern nie den gemeldeten Typ, die Details oder die Wiederholungsentscheidung.

Workflow-Worker registrieren `activity_failure_cause_chain_reader`. Aktualisieren Sie sie, bevor Sie die Server-Einstellung einschalten. Ein Lauf mit gespeicherten Ursachen wird nur als portabler Umschlag exportiert: `Client::exportPortableWorkflowHistory($workflowId, $runId)` fordert ihn an und prüft ihn, und `Replayer::replayPortableHistory()` spielt ihn ab. Die Einführungsreihenfolge beschreibt [Ursachenketten von Aktivitätsfehlern](../failures-and-recovery.md#activity-failure-cause-chains).
