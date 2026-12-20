---
sidebar_position: 4
title: Eine Laravel-Anwendung in den Dienstmodus überführen
description: Eine Laravel-Anwendung von Workflow v1 oder der eingebetteten 2.0-Bibliothek in den Dienstmodus überführen, mit der Laravel-Bridge des PHP SDK und einem selbst gehosteten Server, einschließlich Auslaufen, Umstellung und Rollback.
tags:
  - laravel
  - migration
  - service-mode
keywords:
  - Laravel Durable Workflow Migration
  - Laravel Dienstmodus
  - v1 zu Dienstmodus
  - eingebetteter Modus zu Dienstmodus
  - durable-workflow/sdk Laravel-Bridge
---

# Eine Laravel-Anwendung in den Dienstmodus überführen {#move-a-laravel-app-to-service-mode}

Laravel-Anwendungen betreiben Durable Workflow im Dienstmodus. Ein selbst
gehosteter Server verwaltet den dauerhaften Zustand, die Timer und die
Zustellung von Aufgaben. Ihre Laravel-Anwendung behält Dependency Injection,
Konfiguration, Artisan, Logging, Ereignisse und Test-Fakes und verwendet die
Laravel-Bridge des PHP SDK, um Workflows zu starten und Worker auszuführen.

Die eingebettete Laravel-Bibliothek (`durable-workflow/workflow`) führte die
Engine innerhalb der Anwendung aus. Sie ist eingefroren: Sie erhält
Sicherheitskorrekturen, aber keine neuen Funktionen, und für bestehende Nutzer
wird nichts entfernt. Diese Seite überführt eine bestehende Anwendung von dieser
Bibliothek, ob Workflow v1 oder die eingebettete 2.0-Linie, in den Dienstmodus.
Sie beginnen ein neues Projekt? Folgen Sie dem [Schnellstart](/docs/quickstart/)
und dem [Leitfaden zum PHP SDK](/docs/polyglot/php/).

## Ihren Ausgangspunkt bestimmen {#starting-point}

| Ausgangspunkt | Woran Sie ihn erkennen | Laufende Workflows | Details |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x. Workflows erweitern `Workflow\Workflow` und liefern Ergebnisse mit `yield` aus einem `execute()`-Generator. | Enden auf v1. v1-Historie lässt sich nicht in den Server importieren. | [Von Workflow v1](#from-v1) |
| Eingebettetes 2.0 | `durable-workflow/workflow` 2.x. Workflows erweitern `Workflow\V2\Workflow` und implementieren `handle()`. | Enden an Ort und Stelle, oder geeignete Läufe werden in den Server importiert. | [Von eingebettetem 2.0](#from-embedded-v2) |

Beide Wege führen zum selben Ziel und teilen die folgenden Schritte. Nur die
Codeänderungen und der Umgang mit laufenden Workflows unterscheiden sich.

## Was sich ändert {#what-changes}

| Thema | Vorher: v1 oder eingebettetes 2.0 | Nachher: Dienstmodus |
| --- | --- | --- |
| Laufzeitverantwortlicher | Die Laravel-Anwendung betreibt Engine, Historie, Timer und Replay. | Ihr Team betreibt einen selbst gehosteten Server. Laravel führt Clients und Worker aus, nicht die Laufzeit. |
| Composer-Paket | `durable-workflow/workflow` | `durable-workflow/sdk`. Es hängt nicht von `durable-workflow/workflow` ab. |
| Prozesse | Web- und CLI-Prozesse sowie Laravel-Warteschlangen-Worker oder Horizon. | Web- und CLI-Prozesse sowie `php artisan durable-workflow:worker` und der Server. |
| Zustand und Warteschlangen | Workflow-Zeilen in der Anwendungsdatenbank; Workflow-, Aktivitäts- und Timerjobs in Laravel-Warteschlangen. | Historie und Aufgabenzustand in der Persistenz des Servers. `DURABLE_WORKFLOW_TASK_QUEUE` benennt eine Aufgabenwarteschlange des Servers, keine Laravel-Warteschlangenverbindung. Ihre Datenbank benötigt keine Workflow-Tabellen. |
| Workflow- und Aktivitätsidentität | PHP-Klassennamen (v1) oder Aliasse unter `workflows.v2.types` (eingebettetes 2.0). | Typenschlüssel als Zeichenketten wie `#[Workflow('orders.fulfill')]`, die Worker in jeder Sprache bedienen können. |
| Operatoroberfläche | Das Waterline-Composer-Paket innerhalb der Anwendung. | [In den Server integriertes Waterline](/docs/monitoring/#built-in-waterline) ab 3.52.1, deaktiviert, bis Sie es einschalten. |

## Anforderungen {#requirements}

Die Laravel-Bridge in PHP SDK 3.51.0 und neuer benötigt Laravel 12.77.0 oder
neuer in 12.x mit PHP 8.2 oder neuer, oder Laravel 13.46.0 oder neuer in 13.x
mit PHP 8.3 oder neuer. Siehe die [Anforderungen des PHP SDK](/docs/polyglot/php/#requirements)
und die [veröffentlichten Laravel-Supportlinien](/docs/compatibility/#laravel-support).
Eine ältere v1-Anwendung benötigt möglicherweise zuerst ein Framework-Upgrade.
Bewahren Sie während dieses Upgrades ihre v1-Laufzeit und offenen Läufe.

## 1. Einen Server starten {#start-a-server}

Starten Sie für die Entwicklung den [lokalen Server aus dem Schnellstart](/docs/quickstart/#2-start-the-local-server).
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
| `DURABLE_WORKFLOW_WORKER_TOKEN` | Das Zugangsmerkmal für `durable-workflow:worker`-Prozesse. |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | Ein Zugangsmerkmal für beide Rollen, wenn es bewusst für beide autorisiert ist. |

Für den lokalen Server genügen `DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080`
und `DURABLE_WORKFLOW_AUTH_TOKEN=dev-token`. Eine Anwendung, deren
`config/durable-workflow.php` von einer früheren SDK-Version veröffentlicht
wurde, liest weiterhin die Namen, mit denen sie veröffentlicht wurde;
veröffentlichen Sie sie erneut.

## 3. Workflow- und Aktivitätscode portieren {#port-the-code}

Schreiben Sie die Klassen für den Dienstmodus neben die alten, zum Beispiel
unter einem neuen Namespace `App\Durable`. Behalten Sie die alten Klassen, bis
jeder auf der alten Laufzeit gestartete Lauf beendet ist, denn diese Läufe
spielen sie weiterhin per Replay ab.

| Vorher | Nachher: PHP SDK |
| --- | --- |
| Eine Workflow-Klasse erweitert `Workflow\Workflow` (v1) oder `Workflow\V2\Workflow` (eingebettetes 2.0). | Eine einfache Klasse mit einer `#[Workflow('type.key')]`-Methode, die einen `WorkflowContext` erhält. |
| `yield activity(ReserveInventoryActivity::class, $id)` (v1) oder `activity(...)` (eingebettetes 2.0). | `$context->activity('orders.reserve', [$id])`, adressiert über den Typenschlüssel. |
| Eine Aktivität erweitert `Activity`, mit `execute()` (v1) oder `handle()` (eingebettetes 2.0). | Eine einfache Klasse mit einer `#[Activity('type.key')]`-Methode, die einen `ActivityContext` erhält. Laravel erstellt sie, Abhängigkeiten kommen also über den Konstruktor. |
| `WorkflowStub::make(...)->start(...)` | `LaravelWorkflowClientInterface` injizieren und `start()` aufrufen. |
| `$connection`, `$queue` oder `WorkflowOptions` wählen eine Laravel-Warteschlange. | Die Einstellung `task_queue` oder `DURABLE_WORKFLOW_TASK_QUEUE` wählt eine Aufgabenwarteschlange des Servers. |
| `'30 minutes'`-Strings in `timer()` und `await()`. | Dieselben Strings sowie `DateInterval` und `CarbonInterval`, ab PHP SDK 3.9.0. Schreiben Sie ISO-8601-Strings als `new DateInterval(...)` um. Siehe [Dauerangaben](/docs/polyglot/php/#durations). |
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
Ausgangspunkts auf, um ihn mit der Version für den Dienstmodus zu vergleichen.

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

Workflow und Aktivität im Dienstmodus verwenden Typenschlüssel als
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

## 4. Worker im Dienstmodus ausführen {#run-workers}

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
  php artisan durable-workflow:worker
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

## 5. Auslaufen, umstellen und zurückrollen {#drain-cut-over-roll-back}

Eine geänderte Composer-Anforderung verschiebt weder einen laufenden Workflow
noch seine Historie, einen verzögerten Timer, eine Aktivitätswiederholung oder
einen bereiten oder reservierten Warteschlangenjob. Behandeln Sie die alte
Laufzeit und den Server während des gesamten Übergangs als getrennte dauerhafte
Systeme.

### 1. Konsistenten Wiederherstellungsstand festlegen {#1-establish-the-recovery-cut}

Vor der Verkehrsänderung:

- Erfassen Sie die v1- oder eingebettete Datenbankverbindung, alle konfigurierten
  Workflow- und Aktivitätswarteschlangen, Konto/Region/Präfix des
  Warteschlangenbackends, Cache-Sperren und die Secret-Manager-Referenz des
  ursprünglichen `APP_KEY`.
- Blockieren Sie neue Starts und Nachrichteneingänge lange genug, um die Quelle
  stillzulegen. Stoppen Sie jeden Worker nach seiner aktuellen Jobgrenze;
  `queue:restart` allein stellt nicht still, wenn ein Supervisor den Prozess
  sofort ersetzt.
- Lassen Sie entweder alle Quellläufe auslaufen oder erfassen Sie einen
  anwendungskonsistenten Wiederherstellungsstand mit SQL und jedem bereiten,
  verzögerten und reservierten Warteschlangenjob. Eine reine Datenbanksicherung
  stellt warteschlangenbasierte Timer, Wiederholungen oder Aktivitäten nicht
  wieder her.
- Halten Sie fest, welche Laufzeit jede nichtterminale Workflow-ID verwaltet.
  Signale, Abfragen, Updates, Abbruch, Terminierung, Reparatur und Ergebnisabrufe
  müssen dieser Zuordnung weiter folgen.

### 2. Die Regel für Ihren Ausgangspunkt anwenden {#2-apply-the-rule-for-your-starting-point}

#### Von Workflow v1 {#from-v1}

- **Laufende Workflows** enden auf v1. Behalten Sie das v1-Paket, seine Tabellen,
  die Laravel-Warteschlangenverbraucher und den Warteschlangenzustand sowie den
  ursprünglichen `APP_KEY`, bis jeder v1-Lauf terminal ist. Der Server kann
  v1-Historie nicht importieren, und Nicht-PHP-Worker können sie nicht per
  Replay abspielen.
- **Neue Läufe** starten über den PHP-SDK-Client, sobald ein Canary bestanden ist.
- **Zurückrollen** Sie, indem Sie neue Starts wieder auf den v1-Starter lenken:
  Die v1-Laufzeit ist noch intakt. Bereits auf dem Server gestartete Läufe
  bleiben dort; lassen Sie sie von ihren Workern beenden oder brechen Sie sie
  ab. Stellen Sie SQL nicht über neueren Warteschlangenzustand wieder her.

#### Von eingebettetem 2.0 {#from-embedded-v2}

- **Laufende Workflows** enden an Ort und Stelle auf der eingebetteten Laufzeit
  oder wechseln über den unterstützten Export, Probelauf und atomaren Import
  eines geeigneten, stillgelegten Laufs auf den Server. Folgen Sie dem
  [Import geeigneter eingebetteter Läufe](/docs/polyglot/embedded-to-server/#phase-e-import-eligible-embedded-v2-runs).
  Der Import lehnt geschwärzte Historie, Aufgaben mit Lease, laufende
  Aktivitätsversuche und andere unsichere Momentaufnahmen ab. Ein
  Historienexport allein sind Auditdaten; nur der validierte Import erzeugt
  serververwalteten Zustand.
- **Neue Läufe** starten über den PHP-SDK-Client, nachdem Serverermittlung,
  Namespace, Worker-Registrierung und Prüfung der Aufgabenwarteschlange
  bestanden sind.
- **Zurückrollen** Sie, indem Sie neue Starts wieder auf den eingebetteten
  Starter lenken. Ein fehlgeschlagener Import schreibt keinen Teillauf. Nach
  einem bestätigten Import verwaltet der Server diesen Lauf; nehmen Sie die
  eingebettete Kopie nicht wieder auf.

### 3. Den Dienstmodus vor dem Verkehrswechsel nachweisen {#3-prove-service-mode-before-switching-traffic}

1. Einen Namespace, eine Aufgabenwarteschlange und einen stabilen
   Workflow-/Aktivitätstypensatz konfigurieren.
2. Den Server und seine SDK-Worker neben der alten Laufzeit starten.
3. Serverermittlung, Rollenzugangsdaten, Worker-Registrierung, ausgewiesene
   Typenschlüssel, Sichtbarkeit der Aufgabenwarteschlange und
   Laravel-Diagnosen prüfen.
4. Einen eindeutig identifizierten Shadow-/Canary-Auftrag senden und in der
   Operatoroberfläche des Ziels auf ein terminales Ergebnis warten.
5. Neue Starts Workflow-Familie für Workflow-Familie umstellen. Den Start
   desselben Geschäftsschlüssels in beiden Laufzeiten verhindern.
6. Quell-Worker, Warteschlangenzustand, Zugangsdaten, Logs/Ereignisse und die
   alte Operatoroberfläche erhalten, bis jeder quellverwaltete Lauf terminal ist
   oder einen unterstützten Selbsthosting-Import abgeschlossen hat.

### 4. Die alte Laufzeit stilllegen {#4-retire-the-old-runtime}

Wenn jeder Lauf der alten Laufzeit terminal ist oder importiert wurde, stoppen
Sie deren Warteschlangen-Worker und entfernen dann `durable-workflow/workflow`,
die alten Workflow- und Aktivitätsklassen und das Waterline-Composer-Paket.
Bewahren Sie eine Sicherung der alten Workflow-Tabellen so lange auf, wie Ihre
Audit-Richtlinie es verlangt, bevor Sie sie löschen. Ein Paket, eine
Warteschlange, Tabelle, ein Geheimnis oder eine Waterline-Bereitstellung wird
zuletzt stillgelegt; dies ist nie der Umstellungsmechanismus.

## Worker in anderen Sprachen {#other-languages}

Sobald eine Workflow-Familie auf dem Server läuft, können Worker in Go, Python,
Rust oder TypeScript denselben Namespace, dieselbe Aufgabenwarteschlange und dieselben
Typenschlüssel bedienen wie Ihre Laravel-Worker. Halten Sie Aktivitätseingaben
und -ausgaben sprachneutral: Arrays, Objekte, Zeichenketten, Zahlen, boolesche
Werte und null. Laravel-für-Go- und Laravel-für-Rust-Anwendungen haben eigene
Integrationen: siehe die [Laravel-Go-Integration](/docs/polyglot/go/#laravel-go)
und [Umstieg von Laravel-Workflows (Rust)](/docs/polyglot/rust-coming-from-laravel-workflows/).

## Verwandte Leitfäden {#related-guides}

- [PHP SDK](/docs/polyglot/php/) und seine [Handler der Laravel-Bridge](/docs/polyglot/php/#laravel-bridge-handlers)
- [Selbst gehosteter Server](/docs/polyglot/server/)
- [SDK-Umgebungsvariablen](/docs/polyglot/sdk-environment/)
- [Migration von eingebettetem Betrieb zu Server](/docs/polyglot/embedded-to-server/):
  die serverseitige Betriebsanleitung, einschließlich des Imports geeigneter
  eingebetteter Läufe
- [Workloads zwischen Laufzeiten im Dienstmodus verschieben](/docs/polyglot/runtime-migration/)
- [Dokumentation zu Workflow v1](https://github.com/durable-workflow/workflow/tree/1.x), für den Code, von dem
  Sie umsteigen
