---
sidebar_position: 22
tags:
  - payloads
  - encryption
---

# Protéger les charges utiles des workflows

:::caution Bibliothèque Laravel embarquée

Cette page documente la bibliothèque Laravel embarquée (`durable-workflow/workflow`), qui est figée : elle reçoit les correctifs de sécurité, mais plus aucune nouvelle fonctionnalité. Les nouveaux projets utilisent le mode service ; consultez [Passer une application Laravel en mode service](/docs/laravel-adoption/).

:::

Dans Laravel embarqué, activez la protection par workflow avec `withPayloadProtection()`. L’application chiffre et authentifie les valeurs Avro durables avant de les enregistrer. Chaque trame porte l’identifiant de sa clé. Les appelants et les workers de file d’attente obtiennent leurs clés auprès du fournisseur d’application pour leur espace de noms.

Utilisez V2 de Workflow 2.46.0 ou d’une version ultérieure, PHP avec `ext-sodium` ainsi que la file d’attente et la base de données du [guide de démarrage Laravel](../quickstart.md).

## Configurer les clés de l’application

L’exemple utilise l’espace de noms `default`. Générez la première clé dans un shell local et gardez-la dans l’environnement commun aux sessions Tinker et aux workers. En production, distribuez les clés via un gestionnaire de secrets. Exécutez l’exemple avec la configuration Laravel hors cache, pour que les nouveaux processus lisent les variables modifiées.

```bash
export WORKFLOW_DEMO_KEY_V1="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v1
```

Enregistrez le fichier suivant dans `config/payload-protection.php`.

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

Ajoutez les imports et la liaison ci-dessous dans `app/Providers/AppServiceProvider.php`. Si le fournisseur possède déjà une méthode `register`, ajoutez-y la liaison.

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

## Démarrer un workflow protégé

Enregistrez cette classe dans `app/Workflows/ProtectedOrder.php`. Le workflow attend un signal applicatif muni d’un argument entier.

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

Démarrez `php artisan queue:work` avec `v1` active. Depuis un autre processus doté de la même configuration de clés, lancez `php artisan tinker` puis saisissez le code qui suit. Attendez le statut `waiting` avant la rotation. Choisissez un nouvel identifiant de workflow si vous répétez l’exemple.

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default')
    ->withPayloadProtection();
$workflow->start('private order λ');
```

## Renouveler la clé et reprendre l’exécution

Arrêtez le worker de l’exemple. Gardez `WORKFLOW_DEMO_KEY_V1`, ajoutez la deuxième clé et lancez un nouveau worker avec `v2` active. En production, distribuez les deux clés à tous les appelants et workers de l’espace de noms avant de basculer la clé d’écriture. Redémarrez les processus de longue durée après le basculement.

```bash
export WORKFLOW_DEMO_KEY_V2="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v2
php artisan queue:work
```

Ouvrez une nouvelle session Tinker avec la nouvelle configuration et envoyez le signal. Le worker ouvre l’ancienne entrée du workflow avec `v1` et écrit le résultat avec `v2`.

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default');
$workflow->withRequestId('approve-once')->signal('approve', 7);
```

Une fois l’exécution terminée, lisez le résultat dans la même session Tinker.

```php
$workflow->refresh()->output();
// ['order' => 'private order λ', 'quantity' => 7]
```

## Périmètre de protection et conservation

La protection couvre les arguments et résultats durables des workflows et des activités ordinaires, les résultats d’effets de bord enregistrés et les valeurs des signaux et des mises à jour applicatives. Les workflows enfants et les reprises par continue-as-new héritent de la protection. Le pilote de [stockage externe des charges utiles](./external-payload-storage.md) reçoit les octets chiffrés. Les requêtes applicatives reconstituent l’état en mémoire avec les clés. L’entrée par webhook et les requêtes du plan de contrôle refusent les exécutions protégées.

Les identifiants, noms, files d’attente, attributs de recherche, champs de mémo et messages d’erreur applicatifs restent visibles. Gardez les données sensibles en dehors de ces champs et des journaux. Les détails de heartbeat des activités, les points de contrôle et la passerelle hébergée de tâches d’activité sortent du périmètre. Les vues d’exploitation peuvent signaler les valeurs opaques comme protégées.

Gardez chaque ancienne clé jusqu’à l’expiration ou la suppression des historiques, objets externes et copies de restauration qui en dépendent. Une clé manquante produit `payload_key_unavailable` et la valeur reste illisible. La rotation conserve le texte chiffré d’origine dans l’historique retenu.
