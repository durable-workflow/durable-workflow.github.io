---
sidebar_position: 4
title: Vom Laravel-Paket umsteigen
description: Eine Laravel-Anwendung mit der Laravel-Bridge des PHP SDK Schritt für Schritt von Workflow v1 oder der eingebetteten 2.0-Bibliothek auf den Server umstellen.
tags:
  - laravel
  - migration
keywords:
  - Laravel Durable Workflow Migration
  - v1 zu Server
  - eingebettete Bibliothek zu Server
  - durable-workflow/sdk Laravel-Bridge
---

# Vom Laravel-Paket umsteigen

Ein selbst gehosteter Server verwaltet den dauerhaften Zustand, die Timer und
die Zustellung von Aufgaben. Ihre Laravel-Anwendung behält Dependency Injection,
Konfiguration, Artisan, Logging, Ereignisse und Test-Fakes und verwendet die
Laravel-Bridge des PHP SDK, um Workflows zu starten und Worker auszuführen.

Die eingebettete Laravel-Bibliothek (`durable-workflow/workflow`) führte die
Engine innerhalb der Anwendung aus. Sie ist eingefroren: Sie erhält
Sicherheitskorrekturen, aber keine neuen Funktionen, und für bestehende Nutzer
wird nichts entfernt. Diese Seite überführt eine bestehende Anwendung von dieser
Bibliothek, ob Workflow v1 oder die eingebettete 2.0-Linie, zum Server. Sie
beginnen ein neues Projekt? Folgen Sie dem [Schnellstart](/docs/quickstart/) und
dem [Leitfaden zum PHP SDK](/docs/polyglot/php/).

## Ihren Ausgangspunkt bestimmen {#starting-point}

| Ausgangspunkt | Woran Sie ihn erkennen | Laufende Workflows | Details |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x. Workflows erweitern `Workflow\Workflow` und liefern Ergebnisse mit `yield` aus einem `execute()`-Generator. | Enden auf v1. v1-Historie lässt sich nicht in den Server importieren. | [Von Workflow v1](#from-v1) |
| Eingebettetes 2.0 | `durable-workflow/workflow` 2.x. Workflows erweitern `Workflow\V2\Workflow` und implementieren `handle()`. | Enden an Ort und Stelle, oder geeignete Läufe werden in den Server importiert. | [Von eingebettetem 2.0](#from-embedded-v2) |

Beide Wege führen zum selben Ziel und teilen die folgenden Schritte. Nur die
Codeänderungen und der Umgang mit laufenden Workflows unterscheiden sich.

## Was sich ändert {#what-changes}

| Thema | Vorher: v1 oder eingebettetes 2.0 | Nachher: Server |
| --- | --- | --- |
| Laufzeitverantwortlicher | Die Laravel-Anwendung betreibt Engine, Historie, Timer und Replay. | Ihr Team betreibt einen selbst gehosteten Server. Laravel führt Clients und Worker aus, nicht die Laufzeit. |
| Composer-Paket | `durable-workflow/workflow` | `durable-workflow/sdk`. Es hängt nicht von `durable-workflow/workflow` ab. |
| Prozesse | Web- und CLI-Prozesse sowie Laravel-Warteschlangen-Worker oder Horizon. | Web- und CLI-Prozesse sowie `php artisan durable-workflow:work` und der Server. |
| Zustand und Warteschlangen | Workflow-Zeilen in der Anwendungsdatenbank; Workflow-, Aktivitäts- und Timerjobs in Laravel-Warteschlangen. | Historie und Aufgabenzustand in der Persistenz des Servers. `DURABLE_WORKFLOW_TASK_QUEUE` benennt eine Aufgabenwarteschlange des Servers, keine Laravel-Warteschlangenverbindung. Ihre Datenbank benötigt keine Workflow-Tabellen. |
| Workflow- und Aktivitätsidentität | PHP-Klassennamen (v1) oder Aliasse unter `workflows.v2.types` (eingebettetes 2.0). | Typenschlüssel als Zeichenketten wie `#[Workflow('orders.fulfill')]`, die Worker in jeder Sprache bedienen können. |
| Operatoroberfläche | Das Waterline-Composer-Paket innerhalb der Anwendung. | [In den Server integriertes Waterline](/docs/monitoring/#built-in-waterline) ab 3.52.1, deaktiviert, bis Sie es einschalten. |

## Anforderungen {#requirements}

Die Laravel-Bridge in PHP SDK 3.51.0 und neuer benötigt Laravel 12.77.0 oder neuer in 12.x mit
PHP 8.2 oder neuer, oder Laravel 13.46.0 oder neuer in 13.x mit PHP 8.3 oder neuer. Siehe die
[Anforderungen des PHP SDK](/docs/polyglot/php/#install). Eine ältere v1-Anwendung
benötigt möglicherweise zuerst ein Framework-Upgrade. Bewahren Sie während dieses Upgrades ihre
v1-Laufzeit und offenen Läufe.

## 1. Einen Server starten {#start-a-server}

Starten Sie für die Entwicklung den [lokalen Server aus dem Schnellstart](/docs/quickstart/#start-the-local-server).
Stellen Sie für gemeinsame Umgebungen den [selbst gehosteten Server](/docs/polyglot/server/)
mit Rollenzugangsdaten, TLS und Sicherungen bereit und legen Sie den Namespace
an, den die Anwendung verwenden wird, zum Beispiel mit
`dw namespace:create production`. Betreiben Sie den Server neben der
bestehenden Anwendung: An der Anwendung ändert sich noch nichts.

## 2. Das PHP SDK und die Laravel-Bridge installieren {#install-the-sdk}

Installieren Sie das SDK in derselben Anwendung. Es verwendet den Namespace
`DurableWorkflow\` und lässt sich daher neben `durable-workflow/workflow`
installieren, sodass während des Übergangs beide Laufzeiten ihre eigenen Läufe
bedienen können:

<!-- docs-example id="laravel.adoption.service.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

Unterstützte Laravel-Versionen erkennen den Provider automatisch. Bei einer
nicht unterstützten oder unbekannten Laravel- oder PHP-Version bricht der
Provider ab, bevor er Konfiguration, Clients oder Worker registriert.
Veröffentlichen Sie die Paketkonfiguration mit
`php artisan vendor:publish --tag=durable-workflow-config` und listen Sie dann
die mit Attributen versehenen Handlerklassen auf:

<!-- docs-example id="laravel.adoption.service.config" -->
```php
<?php

return [
    'runtime_url' => env('DURABLE_WORKFLOW_SERVER_URL', 'http://localhost:8080'),
    'namespace' => env('DURABLE_WORKFLOW_NAMESPACE', 'production'),
    'task_queue' => env('DURABLE_WORKFLOW_TASK_QUEUE', 'orders'),
    'handlers' => [
        App\Workflows\FulfillOrderWorkflow::class,
        App\Activities\ReserveInventoryActivity::class,
    ],
    'poll_timeout_seconds' => 5,
];
```

Die Bridge liest die [Umgebungsvariablen, die alle SDKs gemeinsam verwenden](/docs/polyglot/sdk-environment/):

| Variable | Wert |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | Die Basis-URL des Servers, etwa `https://workflow.example.com`. |
| `DURABLE_WORKFLOW_NAMESPACE` | Der Namespace, den Sie angelegt haben. |
| `DURABLE_WORKFLOW_TASK_QUEUE` | Die Standardaufgabenwarteschlange für Worker und neue Starts. |
| `DURABLE_WORKFLOW_CLIENT_TOKEN` | Das Zugangsmerkmal für Web-, CLI- und Warteschlangenprozesse, die Workflows starten und untersuchen. |
| `DURABLE_WORKFLOW_WORKER_TOKEN` | Das Zugangsmerkmal für `durable-workflow:work`-Prozesse. |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | Ein Zugangsmerkmal für beide Rollen, wenn es bewusst für beide autorisiert ist. |

Für den lokalen Server genügen `DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080`
und `DURABLE_WORKFLOW_AUTH_TOKEN=dev-token`. Eine Anwendung, deren
`config/durable-workflow.php` von einer früheren SDK-Version veröffentlicht
wurde, liest weiterhin die Namen, mit denen sie veröffentlicht wurde;
veröffentlichen Sie sie erneut.

## 3. Workflow- und Aktivitätscode portieren {#port-the-code}

Schreiben Sie die neuen Klassen neben die alten, zum Beispiel unter einem neuen
Namespace `App\Durable`. Behalten Sie die alten Klassen, bis jeder auf der alten
Laufzeit gestartete Lauf beendet ist, denn diese Läufe spielen sie weiterhin per
Replay ab.

| Vorher | Nachher: PHP SDK |
| --- | --- |
| Eine Workflow-Klasse erweitert `Workflow\Workflow` (v1) oder `Workflow\V2\Workflow` (eingebettetes 2.0). | Eine einfache Klasse mit einer `#[Workflow('type.key')]`-Methode, die einen `WorkflowContext` erhält. |
| `yield activity(ReserveInventoryActivity::class, $id)` (v1) oder `activity(...)` (eingebettetes 2.0). | `$context->activity('orders.reserve', [$id])`, adressiert über den Typenschlüssel. |
| Eine Aktivität erweitert `Activity`, mit `execute()` (v1) oder `handle()` (eingebettetes 2.0). | Eine einfache Klasse mit einer `#[Activity('type.key')]`-Methode, die einen `ActivityContext` erhält. Laravel erstellt sie, Abhängigkeiten kommen also über den Konstruktor. |
| `WorkflowStub::make(...)->start(...)` | `LaravelWorkflowClientInterface` injizieren und `start()` aufrufen. |
| `$connection`, `$queue` oder `WorkflowOptions` wählen eine Laravel-Warteschlange. | Die Einstellung `task_queue` oder `DURABLE_WORKFLOW_TASK_QUEUE` wählt eine Aufgabenwarteschlange des Servers. |
| `'30 minutes'`-Strings in `timer()` und `await()`. | Dieselben Strings sowie `DateInterval` und `CarbonInterval`, ab PHP SDK 3.9.0. Schreiben Sie ISO-8601-Strings als `new DateInterval(...)` um. Siehe [Dauerangaben](https://php.durable-workflow.com/build/workflows-activities/#durations). |
| `WorkflowStub::fake()` | `DurableWorkflow::fake()` für Anwendungscode und die Worker-Testumgebung des SDK für Handler. |

Wählen Sie Typenschlüssel bewusst. Bei v1 legen Sie für jede Workflow- und
Aktivitätsklasse eine stabile Zeichenkette fest. Bei eingebettetem 2.0
übernehmen Sie die Aliasse unter `workflows.v2.types`, damit die Typenschlüssel
gleich bleiben. Signale, Abfragen, Updates, untergeordnete Workflows,
Seiteneffekte und Sagas behandelt der [Leitfaden zum PHP SDK](/docs/polyglot/php/).

Das folgende Beispiel reserviert Bestand für `orders.fulfill`.
Bestandsreservierung und alle Verbraucher von Geschäftsereignissen müssen
idempotent sein, da eine Aktivität nach einer Wiederholung oder einer verlorenen
Abschlussbestätigung mehrfach ausgeführt werden kann. Klappen Sie den Code Ihres
Ausgangspunkts auf, um ihn mit der neuen Version zu vergleichen.

<details>
<summary>Vorher: Code für Workflow v1</summary>

<!-- docs-example id="laravel.adoption.v1.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;
use Workflow\Activity;
use Workflow\Workflow;
use Workflow\WorkflowOptions;
use Workflow\WorkflowStub;
use function Workflow\activity;

final class FulfillOrderWorkflow extends Workflow
{
    public function execute(string $orderId): \Generator
    {
        return yield activity(ReserveInventoryActivity::class, $orderId);
    }
}

final class ReserveInventoryActivity extends Activity
{
    public function execute(
        OrderPolicy $orders,
        InventoryGateway $inventory,
        LoggerInterface $logger,
        Dispatcher $events,
        string $orderId,
    ): array {
        $orders->assertFulfillable($orderId);
        $reservation = $inventory->reserve($orderId);
        $logger->info('Inventory reserved', ['order_id' => $orderId]);
        $events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}

final class StartOrderFulfillment
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function start(string $orderId): void
    {
        $workflow = WorkflowStub::make(FulfillOrderWorkflow::class);
        $workflow->start($orderId, new WorkflowOptions('redis', 'orders'));
        $this->logger->info('Order workflow started', ['order_id' => $orderId]);
    }
}
```

</details>

<details>
<summary>Vorher: Code für eingebettetes 2.0</summary>

<!-- docs-example id="laravel.adoption.v2-embedded.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;
use Workflow\V2\Activity;
use Workflow\V2\Workflow;
use Workflow\V2\WorkflowStub;
use function Workflow\V2\activity;

final class FulfillOrderWorkflow extends Workflow
{
    public ?string $connection = 'redis';
    public ?string $queue = 'orders';

    public function __construct(private readonly OrderPolicy $orders)
    {
    }

    public function handle(string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);

        return activity(ReserveInventoryActivity::class, $orderId);
    }
}

final class ReserveInventoryActivity extends Activity
{
    public ?string $connection = 'redis';
    public ?string $queue = 'orders';

    public function __construct(
        private readonly OrderPolicy $orders,
        private readonly InventoryGateway $inventory,
        private readonly LoggerInterface $logger,
        private readonly Dispatcher $events,
    ) {
    }

    public function handle(string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);
        $reservation = $this->inventory->reserve($orderId);
        $this->logger->info('Inventory reserved', ['order_id' => $orderId]);
        $this->events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}

final class StartOrderFulfillment
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function start(string $orderId): void
    {
        WorkflowStub::make(FulfillOrderWorkflow::class, "order-{$orderId}")
            ->start($orderId);
        $this->logger->info('Order workflow started', ['order_id' => $orderId]);
    }
}
```

</details>

Der neue Workflow und die neue Aktivität verwenden Typenschlüssel als
Zeichenketten. Laravel erstellt beide Klassen, sodass ihre Abhängigkeiten
normale Konstruktoren verwenden. Alles, was ein per Replay ausgeführter Workflow
liest, muss deterministisch und konfigurationsgestützt bleiben; Datenbank,
Netzwerk, Uhrzeit und andere Seiteneffekte gehören in Aktivitäten:

<!-- docs-example id="laravel.adoption.service.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;

final class FulfillOrderWorkflow
{
    public function __construct(private readonly OrderPolicy $orders)
    {
    }

    #[Workflow('orders.fulfill')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);

        return $context->activity('orders.reserve', [$orderId]);
    }
}

final class ReserveInventoryActivity
{
    public function __construct(
        private readonly OrderPolicy $orders,
        private readonly InventoryGateway $inventory,
        private readonly LoggerInterface $logger,
        private readonly Dispatcher $events,
    ) {
    }

    #[Activity('orders.reserve')]
    public function run(ActivityContext $context, string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);
        $reservation = $this->inventory->reserve($orderId);
        $this->logger->info('Inventory reserved', ['order_id' => $orderId]);
        $this->events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}
```

Anwendungscode injiziert die Laravel-native SDK-Schnittstelle, statt über eine
Fassade zuzugreifen oder einen Transportclient zusammenzusetzen. Die mit
Attribut versehene Klasse liefert den Workflow-Typ, und die veröffentlichte
Konfiguration liefert die Standardaufgabenwarteschlange:

<!-- docs-example id="laravel.adoption.service.client" -->
```php
<?php

use DurableWorkflow\Bridge\Laravel\LaravelWorkflowClientInterface;
use DurableWorkflow\WorkflowHandleInterface;

final class StartOrderFulfillment
{
    public function __construct(
        private readonly LaravelWorkflowClientInterface $workflows,
    ) {
    }

    public function start(string $orderId): WorkflowHandleInterface
    {
        return $this->workflows->start(
            FulfillOrderWorkflow::class,
            [$orderId],
            workflowId: "order-{$orderId}",
        );
    }

    public function handle(string $orderId): WorkflowHandleInterface
    {
        return $this->workflows->handle(
            FulfillOrderWorkflow::class,
            "order-{$orderId}",
        );
    }
}
```

Der mitgelieferte Fassaden-Fake ersetzt dieselbe injizierte Schnittstelle, die
der Anwendungscode verwendet:

<!-- docs-example id="laravel.adoption.service.fake" -->
```php
<?php

use DurableWorkflow\Bridge\Laravel\Facades\DurableWorkflow;

$workflows = DurableWorkflow::fake()
    ->setWorkflowResult('order-1001', ['status' => 'fulfilled']);

app(StartOrderFulfillment::class)->start('1001');
$result = app(StartOrderFulfillment::class)->handle('1001')->result();

$this->assertSame(['status' => 'fulfilled'], $result);
$workflows->assertWorkflowStarted(
    FulfillOrderWorkflow::class,
    ['1001'],
    workflowId: 'order-1001',
);
$workflows->assertResultRequested('order-1001');
```

Verwenden Sie für Workflow- und Aktivitätshandlerbefehle die Worker-Testumgebung
des SDK; der Client-Fake führt keinen entfernten Worker-Code aus.

## 4. Worker ausführen {#run-workers}

Speichern Sie nach der Konfigurationsveröffentlichung ausschließlich nicht
geheime Einstellungen im Konfigurationscache. Starten Sie den Worker
ausschließlich mit seinem Worker-Rollen-Zugangsmerkmal:

<!-- docs-example id="laravel.adoption.service.worker" -->
```bash
php artisan vendor:publish --tag=durable-workflow-config
env -u DURABLE_WORKFLOW_AUTH_TOKEN \
  -u DURABLE_WORKFLOW_CLIENT_TOKEN \
  -u DURABLE_WORKFLOW_WORKER_TOKEN \
  DURABLE_WORKFLOW_SERVER_URL="$SERVER_URL" \
  DURABLE_WORKFLOW_NAMESPACE=production \
  DURABLE_WORKFLOW_TASK_QUEUE=orders \
  php artisan config:cache
env -u DURABLE_WORKFLOW_CLIENT_TOKEN \
  DURABLE_WORKFLOW_WORKER_TOKEN="$WORKER_SECRET" \
  php artisan durable-workflow:work
```

Ohne Überschreibung durch `--queue` fragt der Artisan-Worker die konfigurierte
Aufgabenwarteschlange `orders` ab. Seine Diagnose zu Registrierung und Polling
nennt vor dem normalen Polling Laufzeit, Namespace, Warteschlange, die mit
Attributen versehenen Workflow- und Aktivitätstypen und die Worker-Zugangsrolle.
Prüfen Sie, dass jeder Typ aufgeführt ist, den die Anwendung benötigt.

Der Worker schreibt Diagnosen zu Lebenszyklus, Wiederholung, Handlerfehler und
Herunterfahren über Laravels PSR-Logger und sendet
`DurableWorkflow\Bridge\Event\WorkerDiagnosticEvent` über Laravel-Ereignisse.

Lassen Sie die alten Laravel-Warteschlangen-Worker daneben weiterlaufen: Ihnen
gehört weiterhin jeder Lauf, der auf der alten Laufzeit gestartet wurde.

## 5. Schritt für Schritt umziehen {#drain-cut-over-roll-back}

Das alte Paket und der Server sind zwei getrennte Systeme. Ein Lauf bleibt dort,
wo er gestartet wurde, und eine geänderte Composer-Abhängigkeit verschiebt
nichts.

1. **Probieren Sie es mit einer Bestellung aus.** Starten Sie einen Lauf mit
   einer Workflow-ID, die Sie wiedererkennen, und warten Sie auf sein Ergebnis.
   `dw workflow:describe <workflow-id>` und Waterline zeigen jeden Schritt.
2. **Stellen Sie neue Starts um, eine Art von Workflow nach der anderen.**
   Sorgen Sie dafür, dass dieselbe Bestellung nicht in beiden Systemen starten
   kann.
3. **Senden Sie Signale, Abfragen und Abbrüche an das System, in dem der Lauf
   gestartet wurde.** Ihre Anwendung muss sich merken, welches das ist.
4. **Lassen Sie die alten Läufe enden.** Behalten Sie bis zum letzten Lauf die
   alten Klassen, die Laravel-Queue-Worker, die Daten der Queue, die
   Workflow-Tabellen und den ursprünglichen `APP_KEY`.
5. **Entfernen Sie das alte Paket,** sobald kein Lauf mehr offen ist: Stoppen
   Sie seine Queue-Worker, und entfernen Sie dann `durable-workflow/workflow`,
   die alten Klassen und das Waterline-Paket. Bewahren Sie ein Backup der alten
   Tabellen auf, solange Sie die Aufzeichnungen brauchen.

**Um zurückzugehen,** richten Sie neue Starts wieder auf den alten Code. Läufe,
die auf dem Server gestartet wurden, bleiben dort. Lassen Sie sie enden, oder
brechen Sie sie ab.

### Von Workflow v1 {#from-v1}

Läufe können nur auf v1 enden. Der Server kann sie nicht importieren, und Worker
in anderen Sprachen können sie nicht lesen.

### Von eingebettetem 2.0 {#from-embedded-v2}

Läufe, die bald enden, können bleiben, wo sie sind. Die anderen können umziehen,
während sie offen sind: Ein Lauf, der auf ein Signal, einen Timer oder eine
Aktivität wartet, geht auf dem Server weiter, mit derselben Workflow-ID und
Historie. Dafür brauchen Sie Server 3.75.0 oder neuer.

Der Server prüft zuerst, ob er den Lauf fortsetzen kann. Falls nicht, nennt er
den Grund und speichert nichts. Auch beendete Läufe können importiert werden,
damit alle Aufzeichnungen an einem Ort liegen. Für sie genügen der Export aus
Schritt 2 und die Schritte 3 und 4.

1. **Halten Sie einen Worker bereit.** Er hat den [portierten Workflow und die
   Aktivitäten](#port-the-code) unter denselben Typschlüsseln, und sie gehen
   dieselben Schritte in derselben Reihenfolge wie der alte Code. Ein Lauf, der
   gestartet wurde, bevor sein Workflow einen Typschlüssel hatte, trägt den
   Klassennamen. Registrieren Sie den Workflow dann unter diesem Namen:

   ```php
   #[Workflow('App\\Workflows\\ProcessOrderWorkflow')]
   ```

2. **Stoppen Sie die Queue-Worker, und exportieren Sie den Lauf.** Lassen Sie
   die Worker ihre laufende Arbeit beenden. Senden Sie dem Lauf ab jetzt keine
   Signale, Updates oder Abbrüche mehr, denn sie gingen verloren.

   ```bash
   php artisan workflow:v2:history-export order-201 \
     --output=storage/workflow-history/order-201.json
   ```

   Schwärzen Sie den Export nicht. Der Server braucht die echten Eingaben und
   Ergebnisse.

3. **Testen Sie den Import.** Dabei ändert sich nichts. `SERVER` ist die Adresse
   des Servers, `ADMIN_TOKEN` ein Admin-Token und `import_id` ein Name Ihrer
   Wahl:

   ```bash
   curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover" \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "X-Namespace: production" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     --data-binary @storage/workflow-history/order-201.json
   ```

   Die Antwort ist `200` mit `"eligible": true` oder `422` mit einer `rule` und
   einer Meldung zu jedem Grund.

4. **Importieren Sie den Lauf.** Senden Sie dieselbe Anfrage ohne
   `dry_run=true&`. Die Antwort ist `201`. Senden Sie sie noch einmal, ist sie
   `200` mit `already_imported`, und nichts ändert sich.

5. **Beenden Sie die alte Kopie.** Tun Sie das, bevor Sie die Queue-Worker
   wieder starten. Sonst setzen beide Seiten den Lauf fort und rufen seine
   Aktivitäten doppelt auf:

   ```php
   use Workflow\V2\WorkflowStub;

   WorkflowStub::load('order-201')->terminate('Imported into the Server');
   ```

6. **Prüfen Sie, ob der Lauf weitergeht,** mit `dw workflow:describe order-201`.
   Signale, Abfragen, Updates und Abbrüche gehen ab jetzt an den Server. Ein
   Timer behält seinen ursprünglichen Zeitpunkt. Ist dieser während des Umzugs
   verstrichen, geht der Workflow sofort weiter.

#### Läufe, die der Server nicht übernimmt {#open-runs-not-imported}

Lassen Sie diese Läufe in Ihrer Anwendung enden:

| Der offene Lauf | `rule` in der Antwort |
| --- | --- |
| wartet auf eine Bedingung oder hat auf eine gewartet (`await` mit einer Closure) | `open_run.condition_wait` |
| hat einen Kind-Workflow gestartet oder ist selbst einer | `open_run.child_workflow`, `open_run.child_of_parent` |
| wartet mit einem Zeitlimit auf ein Signal oder hat vergeblich auf eines gewartet | `open_run.signal_timeout` |
| wartet mit `select()` auf das erste von mehreren Ergebnissen | `open_run.selection` |
| hat eine parallele Gruppe, die nicht nur Aktivitäten und Timer enthält, oder eine Gruppe in einer Gruppe | `open_run.group_member`, `open_run.nested_group` |
| hat ein Zeitlimit für den ganzen Workflow | `open_run.workflow_timeout` |
| räumt nach einem Abbruch bereits auf | `open_run.cancellation_delivered` |
| hat einen abgebrochenen Timer | `open_run.timer_cancelled` |
| verwendet einen Nachrichtenstrom | `open_run.message_stream` |
| hat ein Update angenommen, das der Workflow noch nicht angewendet hat | `open_run.update_not_applied` |
| hat eine fehlgeschlagene Workflow- oder Aktivitätsaufgabe | `open_run.task_failed` |
| ist an einen Kompatibilitätsmarker für Worker gebunden | `open_run.compatibility` |

Diese Fälle können Sie selbst lösen:

| `rule` in der Antwort | Was zu tun ist |
| --- | --- |
| `tasks.leased_task_present` | Ein Queue-Worker hatte noch eine Aufgabe. Stoppen Sie die Worker, warten Sie, bis sie erledigt ist, und exportieren Sie erneut |
| `bundle.redacted_payloads` | Exportieren Sie erneut, ohne zu schwärzen |
| `bundle.integrity_failed` | Die Datei wurde nach dem Export geändert. Exportieren Sie erneut |
| `workflow.non_terminal_not_current` | Der Workflow hat einen neueren Lauf. Exportieren Sie diesen |
| `workflow.source_runtime_unsupported` | Nur Läufe des eingebetteten 2.0-Pakets können importiert werden, keine von Workflow v1 oder von einem Server |

## Worker in anderen Sprachen {#other-languages}

Sobald eine Workflow-Familie auf dem Server läuft, können Worker in Go, Python,
Rust oder TypeScript denselben Namespace, dieselbe Aufgabenwarteschlange und dieselben
Typenschlüssel bedienen wie Ihre Laravel-Worker. Halten Sie Aktivitätseingaben
und -ausgaben sprachneutral: Arrays, Objekte, Zeichenketten, Zahlen, boolesche
Werte und null. Laravel-für-Go- und Laravel-für-Rust-Anwendungen haben eigene
Integrationen: siehe die [Laravel-Go-Integration](/docs/polyglot/go/#laravel-go)
und [Umstieg von Laravel-Workflows (Rust)](/docs/polyglot/rust-coming-from-laravel-workflows/).

## Siehe auch {#related-guides}

- [PHP SDK](/docs/polyglot/php/) und seine [Handler der Laravel-Bridge](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes)
- [Den Server in Produktion betreiben](/docs/deployment/)
- [Dokumentation zu Workflow v1](https://github.com/durable-workflow/workflow/tree/1.x), für den Code, von dem
  Sie umsteigen
