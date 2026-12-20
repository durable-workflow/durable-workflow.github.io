---
sidebar_position: 4
title: Passer une application Laravel en mode service
description: Faire passer une application Laravel de Workflow v1 ou de la bibliothèque embarquée 2.0 au mode service, avec la passerelle Laravel du SDK PHP et un Server auto-hébergé, y compris le drainage, la bascule et le retour arrière.
tags:
  - laravel
  - migration
  - service-mode
keywords:
  - migration Laravel Durable Workflow
  - mode service Laravel
  - v1 vers le mode service
  - embarqué vers le mode service
  - passerelle Laravel durable-workflow/sdk
---

# Passer une application Laravel en mode service {#move-a-laravel-app-to-service-mode}

Les applications Laravel exécutent Durable Workflow en mode service. Un Server
auto-hébergé détient l'état durable, les temporisateurs et la livraison des
tâches. Votre application Laravel conserve son injection de dépendances, sa
configuration, Artisan, sa journalisation, ses événements et ses simulations
de test, et utilise la passerelle Laravel du SDK PHP pour démarrer des
workflows et exécuter des workers.

La bibliothèque Laravel embarquée (`durable-workflow/workflow`) exécutait le
moteur dans l'application. Elle est figée : elle reçoit les correctifs de
sécurité, mais plus aucune nouvelle fonctionnalité, et rien n'est retiré pour
les utilisateurs existants. Cette page fait passer une application existante
de cette bibliothèque, Workflow v1 ou la branche embarquée 2.0, au mode
service. Vous démarrez un nouveau projet ? Suivez le
[démarrage rapide](/docs/quickstart/) et le [guide du SDK PHP](/docs/polyglot/php/).

## Identifier votre point de départ {#starting-point}

| Point de départ | Comment le reconnaître | Exécutions en cours | Détails |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x. Les workflows étendent `Workflow\Workflow` et utilisent `yield` dans un générateur `execute()`. | Se terminent sur v1. L'historique v1 ne peut pas être importé dans le Server. | [Depuis Workflow v1](#from-v1) |
| Embarqué 2.0 | `durable-workflow/workflow` 2.x. Les workflows étendent `Workflow\V2\Workflow` et implémentent `handle()`. | Se terminent sur place, ou les exécutions éligibles sont importées dans le Server. | [Depuis l'embarqué 2.0](#from-embedded-v2) |

Les deux parcours mènent à la même destination et partagent les étapes
ci-dessous. Seuls les changements de code et le traitement des exécutions en
cours diffèrent.

## Ce qui change {#what-changes}

| Sujet | Avant : v1 ou embarqué 2.0 | Après : mode service |
| --- | --- | --- |
| Propriétaire du runtime | L'application Laravel exécute le moteur, l'historique, les temporisateurs et la relecture. | Votre équipe exploite un Server auto-hébergé. Laravel exécute des clients et des workers, pas le runtime. |
| Paquet Composer | `durable-workflow/workflow` | `durable-workflow/sdk`. Il ne dépend pas de `durable-workflow/workflow`. |
| Processus | Processus web et CLI, plus des workers de file Laravel ou Horizon. | Processus web et CLI, plus `php artisan durable-workflow:worker` et le Server. |
| État et files | Lignes de workflows dans la base de l'application ; jobs de workflow, d'activité et de temporisateur dans les files Laravel. | Historique et état des tâches dans la persistance du Server. `DURABLE_WORKFLOW_TASK_QUEUE` désigne une file de tâches du Server, pas une connexion de file Laravel. Votre base de données n'a besoin d'aucune table de workflows. |
| Identité des workflows et des activités | Noms de classes PHP (v1), ou alias sous `workflows.v2.types` (embarqué 2.0). | Clés de type sous forme de chaînes, comme `#[Workflow('orders.fulfill')]`, que des workers de n'importe quel langage peuvent servir. |
| Interface opérateur | Le paquet Composer Waterline dans l'application. | [Waterline intégré au Server](/docs/monitoring/#built-in-waterline) à partir de 3.52.1, désactivé tant que vous ne l'activez pas. |

## Prérequis {#requirements}

La passerelle Laravel du SDK PHP 3.51.0 et des versions ultérieures nécessite
Laravel 12.77.0 ou une version ultérieure de la branche 12.x avec PHP 8.2 ou
ultérieur, ou Laravel 13.46.0 ou une version ultérieure de la branche 13.x
avec PHP 8.3 ou ultérieur. Consultez les
[prérequis du SDK PHP](/docs/polyglot/php/#requirements) et la
[prise en charge publiée de Laravel](/docs/compatibility/#laravel-support).
Une ancienne application v1 peut nécessiter d'abord une mise à niveau du
framework. Préservez son runtime v1 et ses exécutions ouvertes pendant cette
mise à niveau.

## 1. Démarrer un Server {#start-a-server}

En développement, démarrez le [Server local du démarrage rapide](/docs/quickstart/#2-start-the-local-server).
Pour les environnements partagés, déployez le [Server auto-hébergé](/docs/polyglot/server/)
avec des identifiants par rôle, TLS et des sauvegardes, puis créez l'espace de
noms que l'application utilisera, par exemple avec
`dw namespace:create production`. Exécutez le Server à côté de l'application
existante : rien ne change encore dans l'application.

## 2. Installer le SDK PHP et la passerelle Laravel {#install-the-sdk}

Installez le SDK dans la même application. Il utilise l'espace de noms PHP
`DurableWorkflow\` : il s'installe donc à côté de `durable-workflow/workflow`,
et chaque runtime peut servir ses propres exécutions pendant la transition :

<!-- docs-example id="laravel.adoption.service.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

Les versions compatibles de Laravel découvrent automatiquement le fournisseur.
Si la version de Laravel ou de PHP n'est pas prise en charge ou est inconnue,
le fournisseur la refuse avant d'enregistrer la moindre configuration, le
moindre client ou worker. Publiez la configuration du paquet avec
`php artisan vendor:publish --tag=durable-workflow-config`, puis listez les
classes de gestionnaire munies d'attributs :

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

La passerelle lit les [variables d'environnement communes à tous les SDK](/docs/polyglot/sdk-environment/) :

| Variable | Valeur |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | L'URL de base du Server, par exemple `https://workflow.example.com`. |
| `DURABLE_WORKFLOW_NAMESPACE` | L'espace de noms que vous avez créé. |
| `DURABLE_WORKFLOW_TASK_QUEUE` | La file de tâches par défaut des workers et des nouveaux démarrages. |
| `DURABLE_WORKFLOW_CLIENT_TOKEN` | L'identifiant des processus web, CLI et de file qui démarrent et inspectent des workflows. |
| `DURABLE_WORKFLOW_WORKER_TOKEN` | L'identifiant des processus `durable-workflow:worker`. |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | Un identifiant unique pour les deux rôles, lorsqu'il est volontairement autorisé pour les deux. |

Pour le Server local, `DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080` et
`DURABLE_WORKFLOW_AUTH_TOKEN=dev-token` suffisent. Une application dont le
fichier `config/durable-workflow.php` a été publié par une version antérieure
du SDK continue de lire les noms avec lesquels il a été publié ; publiez-le de
nouveau.

## 3. Porter le code des workflows et des activités {#port-the-code}

Écrivez les classes en mode service à côté des anciennes, par exemple dans un
nouvel espace de noms PHP `App\Durable`. Conservez les anciennes classes
jusqu'à la fin de chaque exécution démarrée sur l'ancien runtime, car ces
exécutions les relisent encore.

| Avant | Après : SDK PHP |
| --- | --- |
| Une classe de workflow étend `Workflow\Workflow` (v1) ou `Workflow\V2\Workflow` (embarqué 2.0). | Une classe ordinaire dotée d'une méthode `#[Workflow('type.key')]` qui reçoit un `WorkflowContext`. |
| `yield activity(ReserveInventoryActivity::class, $id)` (v1) ou `activity(...)` (embarqué 2.0). | `$context->activity('orders.reserve', [$id])`, désignée par sa clé de type. |
| Une activité étend `Activity`, avec `execute()` (v1) ou `handle()` (embarqué 2.0). | Une classe ordinaire dotée d'une méthode `#[Activity('type.key')]` qui reçoit un `ActivityContext`. Laravel la construit : ses dépendances passent donc par le constructeur. |
| `WorkflowStub::make(...)->start(...)` | Injectez `LaravelWorkflowClientInterface` et appelez `start()`. |
| `$connection`, `$queue` ou `WorkflowOptions` sélectionnent une file Laravel. | Le paramètre `task_queue` ou `DURABLE_WORKFLOW_TASK_QUEUE` sélectionne une file de tâches du Server. |
| Chaînes `'30 minutes'` dans `timer()` et `await()`. | Les mêmes chaînes, ainsi que `DateInterval` et `CarbonInterval`, à partir du SDK PHP 3.9.0. Réécrivez les chaînes ISO 8601 sous la forme `new DateInterval(...)`. Consultez les [durées](/docs/polyglot/php/#durations). |
| `WorkflowStub::fake()` | `DurableWorkflow::fake()` pour le code applicatif, et le banc de test worker du SDK pour les gestionnaires. |

Choisissez délibérément les clés de type. Depuis v1, choisissez une chaîne
stable pour chaque classe de workflow et d'activité. Depuis l'embarqué 2.0,
réutilisez les alias définis sous `workflows.v2.types` pour que les clés de
type restent identiques. Les signaux, requêtes de lecture, mises à jour,
workflows enfants, effets de bord et sagas sont traités dans le
[guide du SDK PHP](/docs/polyglot/php/).

L'exemple ci-dessous réserve du stock pour `orders.fulfill`. La réservation de
stock et tout consommateur d'événements métier doivent être idempotents : une
activité peut s'exécuter plusieurs fois après une nouvelle tentative ou la
perte d'un accusé d'achèvement. Développez le code dont vous partez pour le
comparer à la version en mode service.

<details>
<summary>Avant : code Workflow v1</summary>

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
<summary>Avant : code embarqué 2.0</summary>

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

Le workflow et l'activité en mode service utilisent des clés de type sous
forme de chaînes. Laravel construit les deux classes : leurs dépendances
utilisent donc des constructeurs ordinaires. Toute lecture d'un workflow relu
doit rester déterministe et fondée sur la configuration. Base de données,
réseau, horloge et autres effets de bord appartiennent aux activités :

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

Le code applicatif injecte l'interface SDK native Laravel au lieu de passer par
une façade ou d'assembler un client de transport. La classe munie d'attributs
fournit le type de workflow et la configuration publiée fournit la file de
tâches par défaut :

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

La simulation de façade fournie remplace la même interface injectée que le
code applicatif :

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

Utilisez le banc de test worker du SDK pour tester les commandes des
gestionnaires de workflow et d'activité ; la simulation client n'exécute pas
le code du worker distant.

## 4. Exécuter les workers en mode service {#run-workers}

Après publication de la configuration, ne mettez en cache que les paramètres
non secrets. Démarrez le worker avec seulement son identifiant de rôle
worker :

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

Sans option `--queue`, le worker Artisan interroge la file de tâches `orders`
configurée. Son diagnostic d'enregistrement et d'interrogation indique le
runtime, l'espace de noms, la file, les types de workflow et d'activité munis
d'attributs et le rôle de l'identifiant worker avant le début de
l'interrogation normale. Vérifiez que chaque type nécessaire à l'application
y figure.

Le worker écrit les diagnostics de cycle de vie, de nouvelle tentative,
d'échec de gestionnaire et d'arrêt via le logger PSR de Laravel et émet
`DurableWorkflow\Bridge\Event\WorkerDiagnosticEvent` via les événements
Laravel.

Laissez les anciens workers de file Laravel tourner à côté : ils détiennent
toujours chaque exécution démarrée sur l'ancien runtime.

## 5. Drainer, basculer et revenir en arrière {#drain-cut-over-roll-back}

Modifier une dépendance Composer ne déplace ni workflow en cours, ni
historique, temporisateur différé, nouvelle tentative d'activité ou job prêt
ou réservé. Traitez l'ancien runtime et le Server comme des systèmes durables
séparés pendant toute la transition.

### 1. Établir le point de reprise cohérent {#1-establish-the-recovery-cut}

Avant de changer le trafic :

- Inventoriez la connexion de base de données v1 ou embarquée, toutes les
  files de workflow et d'activité configurées, le compte, la région et le
  préfixe du backend de file, les verrous de cache et la référence, dans le
  gestionnaire de secrets, de l'`APP_KEY` d'origine.
- Bloquez les nouveaux démarrages et l'entrée des messages assez longtemps
  pour immobiliser la source. Arrêtez chaque worker après la fin de son job
  courant ; `queue:restart` seul n'immobilise rien si un superviseur remplace
  immédiatement le processus.
- Terminez toutes les exécutions source, ou capturez un point de reprise
  cohérent au niveau applicatif comprenant SQL et tous les jobs prêts,
  différés et réservés. Une sauvegarde de la base seule ne recrée pas les
  temporisateurs, nouvelles tentatives ou activités portés par les files.
- Consignez le runtime propriétaire de chaque identifiant de workflow non
  terminal. Signaux, requêtes de lecture, mises à jour, annulation,
  terminaison, réparation et lecture de résultat doivent continuer à suivre
  cette attribution.

### 2. Appliquer la règle de votre point de départ {#2-apply-the-rule-for-your-starting-point}

#### Depuis Workflow v1 {#from-v1}

- **Les exécutions en cours** se terminent sur v1. Conservez le paquet v1, ses
  tables, les consommateurs de file Laravel et l'état des files, ainsi que
  l'`APP_KEY` d'origine, jusqu'à ce que chaque exécution v1 soit terminale. Le
  Server ne peut pas importer l'historique v1, et les workers hors PHP ne
  peuvent pas le relire.
- **Les nouvelles exécutions** démarrent via le client du SDK PHP une fois un
  canari réussi.
- **Revenez en arrière** en redirigeant les nouveaux démarrages vers le
  lanceur v1 : le runtime v1 est toujours intact. Les exécutions déjà
  démarrées sur le Server y restent ; laissez leurs workers les terminer ou
  annulez-les. Ne restaurez pas SQL sur un état de file plus récent.

#### Depuis l'embarqué 2.0 {#from-embedded-v2}

- **Les exécutions en cours** se terminent sur place dans le runtime embarqué,
  ou passent au Server via l'export, la simulation et l'import atomique pris
  en charge d'une exécution éligible et immobilisée. Suivez
  [l'import des exécutions embarquées éligibles](/docs/polyglot/embedded-to-server/#phase-e-import-eligible-embedded-v2-runs).
  L'import rejette l'historique expurgé, les tâches sous bail, les tentatives
  d'activité en cours et les autres instantanés dangereux. Un export
  d'historique seul est une donnée d'audit ; seul l'import validé crée un état
  détenu par le Server.
- **Les nouvelles exécutions** démarrent via le client du SDK PHP une fois
  vérifiés la découverte du Server, l'espace de noms, l'enregistrement des
  workers et la file de tâches.
- **Revenez en arrière** en redirigeant les nouveaux démarrages vers le
  lanceur embarqué. Un import échoué n'écrit aucune exécution partielle. Après
  validation d'un import, le Server détient cette exécution ; ne reprenez pas
  sa copie embarquée.

### 3. Valider le mode service avant de changer le trafic {#3-prove-service-mode-before-switching-traffic}

1. Configurez un espace de noms, une file de tâches et un ensemble stable de
   types de workflow et d'activité.
2. Démarrez le Server et ses workers SDK à côté de l'ancien runtime.
3. Vérifiez la découverte du Server, les identifiants par rôle,
   l'enregistrement des workers, les clés de type annoncées, la visibilité de
   la file de tâches et les diagnostics Laravel.
4. Envoyez une commande fantôme ou canari dotée d'une identité unique et
   attendez un résultat terminal dans l'interface opérateur de destination.
5. Basculez les nouveaux démarrages une famille de workflows à la fois.
   Empêchez une même clé métier de démarrer dans les deux runtimes.
6. Conservez les workers source, l'état des files, les identifiants, les
   journaux et événements et l'ancienne interface opérateur jusqu'à ce que
   chaque exécution détenue par la source soit terminale ou ait terminé un
   import auto-hébergé pris en charge.

### 4. Retirer l'ancien runtime {#4-retire-the-old-runtime}

Lorsque chaque exécution détenue par l'ancien runtime est terminale ou a été
importée, arrêtez ses workers de file, puis supprimez
`durable-workflow/workflow`, les anciennes classes de workflow et d'activité
et le paquet Composer Waterline. Conservez une sauvegarde des anciennes tables
de workflows aussi longtemps que l'exige votre politique d'audit avant de les
supprimer. Le retrait d'un paquet, d'une file, d'une table, d'un secret ou
d'un déploiement Waterline est la dernière étape, jamais le mécanisme de
bascule.

## Workers dans d'autres langages {#other-languages}

Une fois qu'une famille de workflows s'exécute sur le Server, des workers Go,
Python, Rust ou TypeScript peuvent servir les mêmes espace de noms, file de tâches et clés
de type que vos workers Laravel. Gardez les entrées et sorties d'activité
indépendantes du langage : tableaux, objets, chaînes, nombres, booléens et
valeurs null. Les applications Laravel for Go et Laravel for Rust disposent de
leurs propres intégrations : consultez l'[intégration Laravel Go](/docs/polyglot/go/#laravel-go)
et [Coming from Laravel workflows (Rust)](/docs/polyglot/rust-coming-from-laravel-workflows/).

## Guides associés {#related-guides}

- [SDK PHP](/docs/polyglot/php/) et ses [gestionnaires de la passerelle Laravel](/docs/polyglot/php/#laravel-bridge-handlers)
- [Server auto-hébergé](/docs/polyglot/server/)
- [Variables d'environnement des SDK](/docs/polyglot/sdk-environment/)
- [Migration du mode embarqué vers Server](/docs/polyglot/embedded-to-server/) :
  le runbook côté Server, y compris l'import des exécutions embarquées
  éligibles
- [Passer d'un runtime en mode service à un autre](/docs/polyglot/runtime-migration/)
- [Documentation de Workflow v1](https://github.com/durable-workflow/workflow/tree/1.x), pour le code dont
  vous partez
