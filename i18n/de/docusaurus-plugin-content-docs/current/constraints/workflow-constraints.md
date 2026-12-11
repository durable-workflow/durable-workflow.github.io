---
sidebar_position: 2
---

# Workflow-Einschränkungen {#workflow-constraints}

:::caution Eingebettete Laravel-Bibliothek

Die Konzepte auf dieser Seite gelten für jedes SDK. Die Beispiele verwenden die eingebettete Laravel-Bibliothek (`durable-workflow/workflow`). Sie ist eingefroren: Sie erhält Sicherheitskorrekturen, aber keine neuen Funktionen. Neue Projekte verwenden den Dienstmodus; siehe [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/).

:::

Eine Workflow-Klasse darf nicht von externen Zuständen oder Diensten abhängen, die sich ändern können. Das betrifft die aktuelle Uhrzeit, den angemeldeten Nutzer, externe Netzwerkressourcen und jede andere veränderliche Zustandsquelle.

Beispiele für Operationen, die nicht in den Workflow-Code gehören:

- Verwenden Sie nicht `Carbon::now()` für die aktuelle Uhrzeit. Jeder Aufruf kann ein anderes Ergebnis liefern. Nutzen Sie `Workflow\V2\Workflow::now()` oder die Hilfsfunktion `Workflow\V2\now()`. Beide liefern eine für Replay geeignete Workflow-Zeit.
- Verwenden Sie nicht `Auth::user()`. Das Ergebnis hängt vom gerade angemeldeten Nutzer ab. Übergeben Sie den Nutzer beim Start als Workflow-Eingabe.
- Führen Sie keine Netzwerkaufrufe zu externen Ressourcen aus. Verfügbarkeit und Laufzeit können schwanken. Übergeben Sie benötigte Daten beim Start oder lesen Sie sie in einer Aktivität.
- Verwenden Sie keine Zufallszahlengeneratoren oder andere Zufallsquellen außerhalb eines Side Effects. Jeder Aufruf kann ein anderes Ergebnis liefern. Übergeben Sie benötigte Zufallswerte als Eingabe.

## Logging aus Workflow-Code {#workflow-logging}

Die Engine spielt einen Workflow bei jedem Aufwachen aus seinem Verlauf erneut ab, daher wird ein gewöhnlicher Log-Aufruf im Workflow-Code für jeden abgeschlossenen Schritt erneut geschrieben. Ein Workflow mit 50 Schritten protokolliert seine erste Zeile 50-mal. Verwenden Sie stattdessen den replay-bewussten Logger. Er schreibt nur, wenn der Code zum ersten Mal ausgeführt wird. Die Logger für eingebettete Workflows, das PHP SDK und Rust ergänzen jede Zeile zusätzlich um die Identität des Laufs:

- Eingebettete Workflows (Workflow 2.42.0 oder neuer): `$this->logger()` liefert einen PSR-3-Logger, der über den Laravel-Logger oder über den übergebenen Kanal schreibt, etwa `$this->logger('workflow')`. Jede Zeile enthält `workflow_instance_id`, `workflow_run_id`, `workflow_type` und `namespace`. `$this->replayState()` liefert `Workflow\V2\Enums\WorkflowReplayState` (`Replaying`, `Executing` oder `Unavailable`), und `$this->isReplaying()` ist die boolesche Form.
- PHP SDK: `$context->logger()` schreibt über den PSR-3-Logger des `Worker`. Siehe den [PHP-SDK-Leitfaden](../polyglot/php.md#workflow-logging).
- Python SDK: `ctx.logger`, der während eines Replays schweigt, aber keine Identität des Laufs ergänzt.
- Rust SDK: `ctx.logger()`. Siehe den [Workflow-Logger des Rust SDK 4.17](../polyglot/rust.md#workflow-logging).

```php
use function Workflow\V2\activity;
use Workflow\V2\Workflow;

final class ShipOrderWorkflow extends Workflow
{
    public function handle(string $orderId): string
    {
        $this->logger()->info('Shipping started', ['order_id' => $orderId]);
        $label = activity(PrintLabelActivity::class, $orderId);
        $this->logger()->info('Label printed', ['label' => $label]);

        return $label;
    }
}
```

Abfragen und Update-Validatoren protokollieren nie, weil sie immer ein Replay sind.

In eingebetteten Workflows werden die Zeilen geschrieben, nachdem die Datenbanktransaktion des Workflow-Tasks committet wurde; ein Task, der zurückgerollt wird, schreibt also nichts. Code, der auf einem ausstehenden `select()`-Handle wartet, ohne einen Schritt aufzuzeichnen, protokolliert einmal, und zwar in dem Task, der über das Warten hinauskommt. Zeilen aus einem live ausgeführten Update-Handler werden geschrieben, wenn das Update angewendet wird. Im PHP SDK werden die Zeilen geschrieben, nachdem der Server den Workflow-Task angenommen hat; siehe den [PHP-SDK-Leitfaden](../polyglot/php.md#workflow-logging).

Logging ist eine Prozessbeobachtung. Halten Sie dauerhafte Workflow-Befehle unabhängig von Replay-Zustandsbeobachtungen und der Log-Zustellung. Ein replay-bewusster Logger ist kein Exactly-once-Outbox: Stirbt ein eingebetteter Worker oder ein Worker des PHP SDK zwischen dem Commit bzw. der Annahme und dem Schreiben, gehen diese Zeilen verloren, und der Rust-Logger kann eine Meldung aus einem nicht committeten Versuch nach einem Absturz oder Retry wiederholen. Halten Sie Host-Handler begrenzt und nicht blockierend, damit Logging den Worker nicht aufhält. Legen Sie dauerhafte Geschäftseffekte stattdessen in die passende Aktivität oder aufgezeichnete Workflow-Operation.

## Prüfungen beim Anwendungsstart {#boot-time-guardrails}

Für unter `workflows.v2.types.workflows` registrierte Workflow-Klassen prüft das Paket beim Start offensichtliche Replay-unsichere Aufrufe wie `Carbon::now()`, `Auth::user()`, `DB::`, `Http::` und `random_int()`. Die Einstellung `workflows.v2.guardrails.boot` bestimmt die Behandlung:

| Modus | Verhalten |
| --- | --- |
| `warn` (Standard) | Pro Fund wird eine Warnung protokolliert. Der Anwendungsstart wird nicht blockiert. |
| `silent` | Die Startprüfung wird vollständig übersprungen. |
| `throw` | Beim ersten Fund wird eine `LogicException` ausgelöst. Geeignet für CI. |

```php
// config/workflows.php
'v2' => [
    'guardrails' => [
        'boot' => env('DW_V2_GUARDRAILS_BOOT', 'warn'),
    ],
],
```

Setzen Sie in CI `DW_V2_GUARDRAILS_BOOT=throw`, um Builds mit neuen Replay-unsicheren Aufrufen abzulehnen. In Produktion verhindert `warn`, dass eine bislang unentdeckte Stelle eine Bereitstellung blockiert.

### Was die Prüfung erkennt {#scan-coverage}

Die Prüfung ist lexikalisch. Sie liest nur die Workflow-Klasse, ihre Elternklassen und Traits und meldet:

- Zugriffe auf die aktuelle Zeit: `time()`, `date()`, `microtime()`, `hrtime()`, `today()`, statische Aufrufe wie `Carbon::now()` sowie `new DateTime()`, `new DateTimeImmutable()`, `new Carbon()` oder `new CarbonImmutable()` ohne Argument oder mit einer relativen Zeit wie `'now'` oder `'+1 day'`. Ein festes Datum wird nicht gemeldet.
- Zufall: `random_int()`, `random_bytes()`, `rand()`, `mt_rand()`, `uniqid()`, `shuffle()`, `array_rand()`, `str_shuffle()` und Helfer wie `Str::uuid()`.
- externer Zustand: `DB::`, `Cache::`, `Http::`, `Auth::`, `auth()` und `request()`.

Aufrufe über Hilfs- oder Service-Klassen, Werte, die vom Prozesszustand abhängen, etwa statische Eigenschaften oder die Reihenfolge ungeordneter Daten, und alles, was erst zur Laufzeit entschieden wird, erkennt sie nicht. Eine Prüfung ohne Befund beweist keinen Determinismus. Führen Sie die [Replay-Prüfung](../testing.md) gegen aufgezeichnete Verläufe aus, um den Rest zu finden.

Im Umfang der ersten Veröffentlichung ist die Startprüfung die einzige blockierende Schutzprüfung für den Workflow-Modus. Beim Beanspruchen einer Workflow-Aufgabe führt die Laufzeitumgebung keine zusätzliche Determinismusdiagnose aus. Diese Entscheidung für 2.0 erlaubt es, lokal registrierte PHP-Workflows vor der Bereitstellung zu prüfen. Waterline zeigt abweichende Definitionsfingerprints bei lang laufenden Workflows, ohne zusätzliche Bereitstellungsfehler durch Aufgaben verschiedener Builds zu erzeugen.

Auch Läufe ohne Fingerprint folgen einer vorsichtigen Regel. Erreicht ein Lauf einen neuen `getVersion()`-Zweig und stammt seine `WorkflowStarted`-Historie aus der Zeit vor dem Fingerprint-Snapshot, bleibt der Lauf auf `WorkflowStub::DEFAULT_VERSION`. Die aktuelle Definition wird nicht automatisch als sicher angenommen. Siehe [Versionierung](../features/versioning.md).

### Änderungen an Kommentaren und Formatierung {#comment-only-edits}

Standardmäßig erfasst ein Definitions-Fingerprint die unveränderten Quellzeilen. Das reine Bearbeiten von Kommentaren, Docblocks oder Leerraum in einer Workflow-Klasse, ihren Traits oder übergeordneten Workflow-Klassen oder innerhalb einer `await()`-Bedingungs-Closure gilt daher für laufende Läufe als Definitionsänderung: Ein fehlender `getVersion()`- oder `patched()`-Marker ergibt `WorkflowStub::DEFAULT_VERSION`, und eine geänderte Bedingungs-Closure lässt das Replay fehlschlagen.

Ab 2.34 können Worker stattdessen Fingerprints der PHP-Code-Tokens ohne Kommentare und Leerraum aufzeichnen (Präfix `sha256-tokens:`), die solche Änderungen nicht beeinflussen. Aktivieren Sie das mit `DW_DEFINITION_FINGERPRINT_VERSION=v2`, sobald alle Worker auf 2.34 oder neuer aktualisiert sind, denn ein älterer Worker behandelt einen solchen Lauf als geändert. Jeder Lauf behält die Fingerprint-Version, die er aufgezeichnet hat: Läufe, die vor der Umstellung gestartet wurden, bleiben empfindlich für Kommentaränderungen, und ein Zurückschalten auf `v1` ist sicher.
