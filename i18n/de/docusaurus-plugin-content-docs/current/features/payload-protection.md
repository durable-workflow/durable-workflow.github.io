---
sidebar_position: 22
tags:
  - payloads
  - encryption
---

# Workflow-Nutzdaten schützen

:::caution Eingebettete Laravel-Bibliothek

Diese Seite beschreibt die eingebettete Laravel-Bibliothek (`durable-workflow/workflow`). Sie ist eingefroren: Sie erhält Sicherheitskorrekturen, aber keine neuen Funktionen. Neue Projekte verwenden den Dienstmodus; siehe [Eine Laravel-Anwendung in den Dienstmodus überführen](/docs/laravel-adoption/).

:::

Aktiviere den Schutz in einer eingebetteten Laravel-Anwendung pro Workflow mit `withPayloadProtection()`. Die Anwendung verschlüsselt persistente Avro-Werte authentifiziert, bevor sie sie speichert. Jeder verschlüsselte Frame trägt die ID seines Schlüssels. Aufrufende Prozesse und Queue-Worker beziehen die Schlüssel vom anwendungseigenen Anbieter für den jeweiligen Namespace.

Du brauchst V2 aus Workflow ab Version 2.46.0, PHP mit `ext-sodium` sowie die Queue und Datenbank aus dem [Laravel-Schnellstart](../quickstart.md).

## Anwendungseigene Schlüssel konfigurieren

Das Beispiel nutzt den Namespace `default`. Erzeuge den ersten Schlüssel in einer lokalen Shell. Verwende dieselben Umgebungsvariablen für Tinker und die Queue-Worker. Verteile die Schlüssel im Produktivbetrieb über einen Secret Store. Verwende für das Beispiel keine gecachte Laravel-Konfiguration, damit neue Prozesse die geänderte Umgebung einlesen.

```bash
export WORKFLOW_DEMO_KEY_V1="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v1
```

Speichere den folgenden Inhalt als `config/payload-protection.php`.

```php
<?php

return [
    'active' => env('WORKFLOW_DEMO_ACTIVE_KEY', 'v1'),
    'keys' => [
        'v1' => env('WORKFLOW_DEMO_KEY_V1'),
        'v2' => env('WORKFLOW_DEMO_KEY_V2'),
    ],
];
```

Ergänze die Importe und die Bindung in `app/Providers/AppServiceProvider.php`. Wenn der Provider schon eine `register`-Methode hat, ergänze die Bindung dort.

```php
<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;
use InvalidArgumentException;
use Workflow\Serializers\PayloadProtection;
use Workflow\V2\Contracts\PayloadProtectionKeys;

final class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(PayloadProtectionKeys::class, function ($app) {
            $settings = $app['config']->get('payload-protection');
            $keys = [];
            foreach ($settings['keys'] as $id => $encoded) {
                if ($encoded === null) {
                    continue;
                }
                $key = base64_decode($encoded, true);
                if ($key === false || strlen($key) !== 32) {
                    throw new InvalidArgumentException('Invalid workflow protection key.');
                }
                $keys[$id] = $key;
            }
            $protection = new PayloadProtection($keys, $settings['active']);

            return new class($protection) implements PayloadProtectionKeys {
                public function __construct(private readonly PayloadProtection $protection)
                {
                }

                public function forNamespace(string $namespace): ?PayloadProtection
                {
                    return $namespace === 'default' ? $this->protection : null;
                }
            };
        });
    }
}
```

## Einen geschützten Workflow starten

Speichere die Klasse als `app/Workflows/ProtectedOrder.php`. Der Workflow wartet auf ein Signal der Anwendung mit einem ganzzahligen Argument.

```php
<?php

namespace App\Workflows;

use Workflow\V2\Attributes\Signal;
use Workflow\V2\Workflow;
use function Workflow\V2\await;

#[Signal('approve', [['name' => 'quantity', 'type' => 'int', 'allows_null' => false]])]
final class ProtectedOrder extends Workflow
{
    public function handle(string $order): array
    {
        $quantity = await('approve');

        return ['order' => $order, 'quantity' => $quantity];
    }
}
```

Starte `php artisan queue:work` mit aktivem `v1`. Starte in einem anderen Prozess mit derselben Schlüsselkonfiguration `php artisan tinker` und gib den folgenden Code ein. Warte vor der Rotation auf den Status `waiting`. Verwende bei einer Wiederholung eine neue Workflow-ID.

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default')
    ->withPayloadProtection();
$workflow->start('private order λ');
```

## Den Schlüssel rotieren und die Ausführung fortsetzen

Beende den Worker des Beispiels. Behalte `WORKFLOW_DEMO_KEY_V1`, füge den zweiten Schlüssel hinzu und starte einen neuen Worker mit aktivem `v2`. Verteile im Produktivbetrieb vor der Umstellung beide Schlüssel an alle aufrufenden Prozesse und Worker im Namespace. Starte langlebige Prozesse nach der Umstellung neu.

```bash
export WORKFLOW_DEMO_KEY_V2="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v2
php artisan queue:work
```

Starte Tinker mit der neuen Konfiguration und sende das Signal. Der Worker öffnet die vorherige Workflow-Eingabe mit `v1` und schreibt das neue Ergebnis mit `v2`.

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default');
$workflow->withRequestId('approve-once')->signal('approve', 7);
```

Lies nach Abschluss der Ausführung das Ergebnis in derselben Tinker-Sitzung.

```php
$workflow->refresh()->output();
// ['order' => 'private order λ', 'quantity' => 7]
```

## Schutzumfang und Aufbewahrung

Geschützte Ausführungen umfassen persistente Argumente und Ergebnisse von Workflows und gewöhnlichen Activities, gespeicherte Side-Effect-Ergebnisse und Werte aus Anwendungssignalen und -updates. Child Workflows und Continue-as-new übernehmen den Schutz. Bei der [externen Nutzdatenspeicherung](./external-payload-storage.md) erhält der Speichertreiber die verschlüsselten Bytes. Anwendungsabfragen rekonstruieren den Zustand mit den Schlüsseln im Arbeitsspeicher. Webhook-Eingänge und Abfragen über die Control Plane lehnen geschützte Ausführungen ab.

IDs, Namen, Queues, Suchattribute, Memo-Felder und Anwendungsfehlermeldungen bleiben sichtbar. Halte sensible Daten aus diesen Feldern und Logs heraus. Activity-Heartbeat-Details, Checkpoints und die gehostete Activity-Task-Bridge liegen außerhalb dieses Schutzumfangs. In der Betriebsansicht können verschlüsselte Werte mit einer Schutzmarkierung erscheinen.

Behalte jeden alten Schlüssel, bis alle Historien, externen Objekte und Wiederherstellungskopien, die ihn brauchen, abgelaufen oder entfernt sind. Fehlt ein Schlüssel, meldet die Anwendung `payload_key_unavailable` und der Wert bleibt unlesbar. Die Rotation bewahrt den ursprünglichen Chiffretext in der gespeicherten Historie.
