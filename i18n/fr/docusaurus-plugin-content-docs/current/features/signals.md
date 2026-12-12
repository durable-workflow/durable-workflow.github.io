---
sidebar_position: 1
title: Signaux
description: Envoyer des commandes externes typées aux workflows en cours et comprendre la validation, le routage et les attentes de signaux.
tags:
  - commands
  - signals
  - human-in-the-loop
keywords:
  - signaux de workflow
  - commande de signal
  - workflow avec intervention humaine
---

import SignalSimulator from '@site/src/components/SignalSimulator';

# Signaux {#signals}

:::caution Bibliothèque Laravel embarquée

Cette page documente la bibliothèque Laravel embarquée (`durable-workflow/workflow`), qui est figée : elle reçoit les correctifs de sécurité, mais plus aucune nouvelle fonctionnalité. Les nouveaux projets utilisent le mode service ; consultez [Passer une application Laravel en mode service](/docs/laravel-adoption/).

:::

Les signaux permettent de déclencher des événements dans un workflow depuis l’extérieur. Ils servent à réagir à des événements externes, permettre des *interventions humaines* ou signaler la fin d’une tâche externe. Pour des entrées répétées et ordonnées avec progression durable d’un curseur, utilisez les [Flux de messages](./message-streams.md).

## Frontière de l’espace de noms {#namespace-boundary}

Un signal ordinaire cible un workflow dans l’espace de noms du client. Le handle d’un enfant conserve aussi son espace d’origine. Utilisez une [opération de service](./service-operations.md) pour une opération publiée dans un autre espace. Changer un id de workflow ou une file ne confère aucune autorité entre espaces de noms.

## Acceptation et clôture {#acceptance-and-closure}

`signal_received` confirme l’acceptation durable. Il ne confirme pas que le code
du workflow a traité le signal. Consultez le statut conservé et l’historique du
signal si l’opération métier exige une confirmation.

Avec Core 2.7.0 ou un Server compatible, les signaux éligibles acceptés pendant
une tâche de workflow distante bénéficient d’un tour de livraison avant la
clôture réussie. Les signaux reçus adressés à l’instance et déclarés dans son
contrat de commandes sont transférés lors d’une [continuation dans une nouvelle exécution](./continue-as-new.md)
avec leur identité, leurs arguments et leur ordre d’origine. Un signal adressé
à une exécution précise ne passe jamais à une autre exécution.

Une exécution sans déclaration durable de signal n’en acquiert pas lors d’un
enregistrement ultérieur de worker. Si le runtime ne peut établir la livraison,
le signal accepté se clôt avec le rejet explicite décrit ci-dessous.

Si une exécution se clôt sans appliquer un signal, son statut devient `rejected`
avec `run_closed_before_signal_applied`, un horodatage de clôture et un événement
d’historique `SignalRejected`. Cela inclut les signaux en tampon inutilisés à la
fin normale et ceux qui ne peuvent être appliqués avant un échec, une annulation
ou une expiration. Le reçu d’acceptation antérieur reste valide. Utilisez une
[mise à jour](./updates.md) si l’appelant a besoin d’un résultat de traitement
conservé plutôt que d’une simple acceptation.

Avant de mettre un composant d’écriture à niveau vers Core 2.7.0, terminez le
travail en cours et mettez à niveau tous les lecteurs intégrés ou accédant
directement à la base, dont Waterline s’il lit la même base. Les anciens lecteurs
ne peuvent décoder `SignalRejected`. Ne les laissez pas fonctionner avec le
nouveau composant d’écriture et ne rétrogradez pas un lecteur après le stockage
de cet événement.

## Attentes de signaux nommés {#named-signal-waits}

Un workflow appelle directement `await('signal-name')`. La prochaine commande de signal acceptée avec ce nom reprend l’exécution et renvoie une valeur déterministe au workflow suspendu.

```php
use Workflow\V2\Attributes\Signal;
use Workflow\V2\Attributes\Type;
use Workflow\V2\Workflow;
use function Workflow\V2\await;

#[Type('order-approval')]
#[Signal('approved-by', [
    ['name' => 'approvedBy', 'type' => 'string'],
])]
final class OrderApprovalWorkflow extends Workflow
{
    public function handle(): array
    {
        $approvedBy = await('approved-by');

        return [
            'approved_by' => $approvedBy,
            'workflow_id' => $this->workflowId(),
            'run_id' => $this->runId(),
        ];
    }
}
```

Déclenchez le signal depuis PHP en ciblant l’identifiant public d’instance :

```php
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::load('order-123');

$result = $workflow->attemptSignalWithArguments('approved-by', [
    'approvedBy' => 'Taylor',
]);

$result->accepted();    // true
$result->outcome();     // "signal_received"
$result->commandId();   // Durable signal-command id
$result->instanceId();  // "order-123"
```

Comportement des signaux :

- Déclarez chaque nom de signal externe à l’avance avec l’attribut de classe répétable `#[Signal('signal-name')]`. Vous pouvez inclure un contrat de paramètres ordonnés.
- Les commandes de signal ciblent l’identifiant public d’instance de workflow, pas un identifiant d’exécution. Les chaînes de continuation conservent ainsi la même route publique de signal.
- Avec un contrat de paramètres, l’admission rejette les données invalides avec `rejected_invalid_arguments` et des `validation_errors` lisibles par machine.
- Sans contrat, `await('name')` renvoie `true` sans argument envoyé, l’argument unique s’il n’y en a qu’un, ou le tableau complet s’il y en a plusieurs.
- Les noms inconnus sont rejetés avec `rejected_unknown_signal`. Les signaux vers une instance fermée ou non démarrée sont rejetés avec `rejected_not_active` ou `rejected_not_started`.

## Démarrer et signaler en une seule opération {#signal-with-start}

`signalWithStart()` démarre le workflow ou réutilise son exécution ouverte, et
enregistre le signal sur cette exécution, en une seule transaction. Un
`start()` séparé suivi de `signal()` laisse un intervalle pendant lequel
l’exécution peut se clore et le signal être refusé :

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;

$result = WorkflowStub::make(OrderApprovalWorkflow::class, 'order-123')
    ->signalWithStart('approved-by', ['approvedBy' => 'Taylor'], StartOptions::returnExistingActive());

$result->startOutcome(); // "started_new" or "returned_existing_active"
```

Lorsque l’exécution courante est close, le signal-with-start intégré démarre
une nouvelle exécution après elle, et l’exécution close conserve son résultat.
Les clients en mode service utilisent le signal-with-start du Server, qui
nécessite le Server natif 3.15.0 ou ultérieur et refuse une exécution close
sauf si l’appelant en demande une nouvelle. Voir [signal-with-start](/docs/polyglot/workflow-signals#signal-with-start)
pour les appels des SDK PHP, Python et Rust.

## Signaler un autre workflow {#signal-another-workflow}

:::note Expérimental
Le signal externe durable pour les workflows intégrés est disponible depuis
Workflow 2.35.0. Son API est expérimentale.
:::

Le code d’un workflow peut envoyer un signal à un autre workflow de son espace
de noms avec `signalExternalWorkflow()`. Ce workflow enregistre la requête une
seule fois et attend. Une fois cet enregistrement validé, le runtime admet le
signal sur la cible et enregistre le résultat dans l’historique de ce workflow,
en réessayant les conflits de base de données au lieu de faire échouer l’un ou
l’autre workflow. Le rejeu renvoie le résultat enregistré sans renvoyer le
signal :

```php
use Workflow\V2\Attributes\Type;
use Workflow\V2\Workflow;
use function Workflow\V2\signalExternalWorkflow;

#[Type('order-approver')]
final class OrderApproverWorkflow extends Workflow
{
    public function handle(string $orderId): array
    {
        $result = signalExternalWorkflow($orderId, 'approved-by', ['Taylor']);

        if (! $result->delivered()) {
            // target_not_found, target_closed or rejected, with a reason
            return ['skipped' => $result->outcome->value, 'reason' => $result->reason];
        }

        return ['delivered_to' => $result->targetRunId];
    }
}
```

- Une cible absente, close ou qui refuse produit un `ExternalSignalResult`
  renvoyé, pas une exception. Les résultats et raisons correspondent à ceux du
  Server, listés dans le
  [guide du mode service](/docs/polyglot/workflow-signals#signal-another-workflow).
- Passez un identifiant d’exécution en quatrième argument pour ne signaler que
  cette exécution. Le handle d’un enfant dispose de `signalDurably()`, par
  exemple `$this->lastChild()->signalDurably('approved-by', 'Taylor')`. Le
  `signal()` du handle envoie toujours directement, hors de l’historique du
  parent, et peut envoyer de nouveau lors du rejeu du parent.
- Sur la cible, c’est un signal ordinaire attribué à l’exécution émettrice,
  avec la clé `workflow-signal:<sender run id>:<sequence>`. Les applications ne
  peuvent pas utiliser ce préfixe d’identifiant de requête.
- Le nom du signal suit les règles du Server (non vide, sans caractère de
  contrôle, au plus 191 caractères et 255 octets). Un nom refusé lève
  `InvalidExternalSignalException` dans le code du workflow avant tout
  enregistrement.
- Modifier la cible, l’exécution, le nom du signal ou les arguments à une étape
  enregistrée bloque le rejeu comme une incohérence de forme d’historique.

Les signaux restent dans l’espace de noms. Utilisez une
[opération de service](./service-operations.md) pour atteindre un autre espace
de noms. Utilisez une activité lorsque vous avez besoin de signal-with-start
depuis le code d’un workflow, et donnez-lui un identifiant de requête stable
afin qu’une activité réessayée ne signale pas deux fois.

## Faire évoluer la charge utile d’un signal {#evolve-a-signal-payload}

Utilisez un seul argument map déclaré pour une charge utile applicative nécessitant des ajouts compatibles. Cet exemple conserve `schema_version: 1` pour le champ `note`, facultatif et purement informatif. Un ancien émetteur l’omet ; un lecteur plus récent utilise `null`. Un ancien lecteur peut l’ignorer sans modifier la décision d’approbation. N’utilisez pas un champ ignoré pour une modification qui doit influer sur les autorisations ou le comportement métier.

```php
use Workflow\V2\Attributes\Signal;
use Workflow\V2\Attributes\Type;
use Workflow\V2\Workflow;
use function Workflow\V2\await;

#[Type('map-approval')]
#[Signal('reviewed', [
    ['name' => 'payload', 'type' => 'array', 'allows_null' => false],
])]
final class MapApprovalWorkflow extends Workflow
{
    public function handle(): array
    {
        $payload = await('reviewed');
        if (! is_array($payload) || array_is_list($payload)
            || ($payload['schema_version'] ?? null) !== 1) {
            return ['status' => 'rejected_payload', 'reason' => 'unsupported_shape_or_version'];
        }
        if (! in_array($payload['decision'] ?? null, ['approved', 'rejected'], true)) {
            return ['status' => 'rejected_payload', 'reason' => 'invalid_decision'];
        }
        $note = $payload['note'] ?? null;
        if ($note !== null && ! is_string($note)) {
            return ['status' => 'rejected_payload', 'reason' => 'invalid_note'];
        }

        return ['status' => 'processed', 'decision' => $payload['decision'], 'note' => $note];
    }
}
```

Les deux émetteurs utilisent le même paramètre déclaré `payload` :

```php
use Workflow\V2\WorkflowStub;

$oldPayload = ['schema_version' => 1, 'decision' => 'approved'];
$newPayload = [...$oldPayload, 'note' => 'review λ'];

$receipt = WorkflowStub::load('review-123')->attemptSignalWithArguments(
    'reviewed',
    ['payload' => $newPayload], // An old sender passes $oldPayload here.
);
```

La déclaration vérifie l’argument extérieur. Un scalaire à la place de `payload` est refusé à l’admission. Le type `array` ne valide pas les champs imbriqués et ne distingue pas une liste PHP d’une map à clés textuelles. Le workflow vérifie ces règles applicatives avant le traitement métier. Une version non prise en charge ou une `note` invalide peut donc être acceptée durablement, puis produire `rejected_payload` comme résultat du workflow. Ce résultat est distinct de l’accusé de réception `signal_received`.

Conservez les champs obligatoires et leur signification. Définissez si une valeur absente et un `null` explicite ont le même sens ; c’est le cas de `note` ici. Conservez les décodeurs des anciennes valeurs enregistrées. Une structure ou une signification incompatible nécessite une nouvelle version applicative et un plan de compatibilité explicite, et pas simplement un champ facultatif supplémentaire.

Une exécution conserve les déclarations de signaux et les valeurs par défaut enregistrées à son démarrage. Modifier la signature ou une valeur par défaut du handler actuel ne réécrit pas ce contrat. Ajouter un argument de signal de premier niveau est différent d’ajouter une clé dans la map existante. Ne supposez pas qu’une ancienne exécution l’accepte ou adopte la nouvelle valeur par défaut. Les nouvelles exécutions peuvent enregistrer une nouvelle déclaration tandis que les anciennes conservent la leur.

Ce format applicatif est distinct du [schéma de transport Avro Value](/docs/polyglot/avro-value-protocol), qui est fixe. Les clients PHP, Python et Rust en mode service encodent les valeurs map, liste et scalaires prises en charge au moyen de leurs SDK. Un objet métier PHP, une dataclass Python ou une struct Rust nécessite l’adaptateur de valeurs explicite approprié. Un champ de version applicative n’est pas un registre de schémas. Consultez les [références des SDK](/docs/sdk-neutrality) pour les API du mode service.

La compatibilité des charges utiles n’autorise pas non plus une définition de workflow modifiée à prendre une exécution existante. Gardez disponible le worker ou le build compatible requis. La restriction d’empreinte du code source de Server 2.9.7 est suivie séparément dans [Server #518](https://github.com/durable-workflow/server/issues/518). Cette recette ne la contourne pas et ne promet pas qu’un handler actuel remplace le code de l’ancienne exécution. Utilisez le [versionnement des workflows](./versioning.md) pour modifier le code sans compromettre le replay, dans le cadre du contrat de routage pris en charge par le runtime.

La même règle concernant les valeurs enregistrées s’applique aux arguments et aux résultats des activités : les nouvelles tentatives et le replay peuvent rencontrer d’anciennes structures. Maintenez leurs adaptateurs compatibles avec ces valeurs plutôt que de réécrire l’historique ou de dépendre des valeurs par défaut actuelles du modèle.

## Après une réponse incertaine {#after-an-uncertain-response}

Une expiration ou une perte de réponse peut survenir après l’admission durable
du signal. Une réponse ultérieure indiquant une exécution fermée ou introuvable
décrit cette requête ultérieure. Elle ne prouve pas si le signal initial a été
appliqué. Une vérification du statut avant l’envoi laisse aussi un intervalle
pendant lequel le workflow peut se clôturer ou continuer dans une nouvelle exécution.

Conservez l’espace de noms, l’identité du workflow, le nom du signal, les
arguments et la clé d’opération applicative d’origine pour enquêter sur une
livraison incertaine. Ne démarrez pas un workflow de remplacement au seul
motif que la nouvelle tentative a été refusée.

### Réessayer avec la même clé de commande {#retry-with-the-same-command-key}

Une clé de commande rend la nouvelle tentative elle-même sûre. Choisissez une clé
pour chaque signal logique, par exemple `approve-order-123`, et enregistrez-la
dans votre registre d’opérations avant l’envoi. Avec Workflow 2.18.0 ou une
version ultérieure, associez-la au moyen de `withRequestId()`. Après une perte de
réponse, envoyez de nouveau le même signal avec la même clé, le même nom, les
mêmes arguments et la même cible :

```php
use Workflow\V2\WorkflowStub;

$result = WorkflowStub::load('order-123')
    ->withRequestId('approve-order-123')
    ->attemptSignalWithArguments('approved-by', ['approvedBy' => 'Taylor']);

if ($result->requestIdConflict()) {
    // The key already names a different signal. Nothing was recorded.
    $retainedCommandId = $result->conflict()['retained_command_id'];
} elseif ($result->retained() && ! $result->intentVerified()) {
    // A legacy receipt: the original admission, not proof that this retry matches it.
} else {
    $result->commandId(); // The same signal command on every matching retry.
}
```

- Une nouvelle tentative avec la même clé, le même nom de signal, les mêmes
  arguments typés et la même exécution cible explicite renvoie le reçu initial
  et n’enregistre rien. `retained()` vaut true. Cela fonctionne aussi après la
  clôture de l’exécution ou sa continuation dans une nouvelle exécution, tant
  que la commande initiale est conservée.
- La même clé avec un autre nom, d’autres arguments ou une autre exécution cible
  est refusée : `requestIdConflict()` vaut true et `outcome()` vaut
  `rejected_request_id_conflict`. `conflict()` indique la commande conservée et
  les éléments qui diffèrent. Rien n’est enregistré et la clé conserve son reçu
  initial. Envoyez l’entrée initiale pour lire ce reçu, ou utilisez une nouvelle
  clé pour une nouvelle entrée.
- Un reçu admis avant que Workflow n’enregistre l’intention des commandes est
  relu avec `retained()` à true et `intentVerified()` à false. Il s’agit de
  l’admission initiale, et non de la preuve que les arguments de cette nouvelle
  tentative lui correspondent. Vérifiez ses identifiants avant de le considérer
  comme votre signal.
- Les clés comportent de 1 à 255 caractères Unicode et sont comparées
  exactement, sans uniformisation de la casse ni normalisation. Une clé vide,
  trop longue ou en UTF-8 invalide lève `InvalidCommandRequestIdException` avant
  l’admission. Un signal envoyé sans clé est toujours un nouveau signal.

Avant la mise à niveau, appliquez la migration `intent_digest` de Workflow, puis
terminez le travail en cours et mettez à niveau ensemble tous les composants
d’écriture de la base de données intégrée. Les versions antérieures ne comparent pas l’intention : une
clé de signal répétée y enregistre un second signal.

Les clients en mode service envoient la clé dans la propriété `request_id` du
corps. Server natif 3.9.2 et les versions ultérieures appliquent les mêmes règles
et ajoutent un refus `request_id_ambiguous` pour certaines anciennes clés.
Consultez les [clés de commande des signaux et des mises à jour](/docs/polyglot/server-api-reference#command-keys)
pour le contrat HTTP et les appels Go, PHP, Python, Rust et CLI.

Une clé de commande admet le signal une seule fois. Elle ne garantit pas que les
activités déclenchées par le signal s’exécutent exactement une fois. Consultez la
[récupération d’une commande incertaine](./updates.md#recover-after-an-uncertain-response)
pour inspecter les mises à jour conservées et effectuer un rapprochement applicatif.

## Identité de l’émetteur et autorisation {#sender-identity-and-authorization}

`approvedBy` est une donnée applicative. La chaîne `Taylor` de l’exemple ne
prouve pas l’authentification de l’émetteur. Un contrat `#[Signal]` valide le nom
et les arguments du signal. Votre application Laravel doit authentifier
l’appelant et autoriser l’opération avant d’admettre le signal.

Par exemple, un point de terminaison d’approbation peut utiliser l’utilisateur
authentifié et une politique de commande. Cette application définit un modèle
`Order` avec les champs stockés `workflow_instance_id` et `workflow_namespace`,
et enregistre une politique `approve` vérifiant l’accès de l’utilisateur à la
commande. Le point de terminaison ne prend ni l’acteur ni le routage du workflow
depuis le corps de la requête :

```php
use App\Models\Order;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Route;
use Workflow\V2\CommandContext;
use Workflow\V2\WorkflowStub;

Route::post('/orders/{order}/approve', function (Request $request, Order $order) {
    $user = $request->user();
    Gate::forUser($user)->authorize('approve', $order);

    $actorId = (string) $user->getAuthIdentifier();
    $context = CommandContext::phpApi()->withPrincipal('user', $actorId);

    $result = WorkflowStub::load(
        $order->workflow_instance_id,
        $order->workflow_namespace,
    )->withCommandContext($context)->attemptSignalWithArguments('approved-by', [
        'approvedBy' => $actorId,
    ]);

    return response()->json([
        'accepted' => $result->accepted(),
        'outcome' => $result->outcome(),
        'command_id' => $result->commandId(),
    ], $result->accepted() ? 202 : 409);
})->middleware('auth');
```

La vérification de politique précède le chargement ou l’envoi du signal. Chaque
point d’entrée d’approbation doit appliquer la même politique applicative,
y compris les webhooks et points administratifs pouvant envoyer ce signal.
Dans le workflow, `await('approved-by')` reçoit l’argument enregistré. Il ne
renvoie pas d’objet représentant un émetteur authentifié et ne revérifie pas
les permissions.

L’identité d’audit de la commande est distincte de cet argument.
`withCommandContext()` enregistre le contexte sur le `WorkflowCommand` identifié
par `commandId()`. Son `context.principal` et ses accesseurs `principalType()`,
`principalId()` et `principalLabel()` permettent l’inspection d’audit côté hôte.
L’historique lié et les vues opérateur peuvent afficher l’attribution enregistrée.
L’absence d’attribution ne permet pas d’établir l’identité d’un émetteur.

`CommandContext::withPrincipal()` enregistre ce que fournit le code hôte de
confiance. Il n’authentifie pas un utilisateur et n’autorise pas un signal.
Conservez ce contexte hors des entrées contrôlées par l’appelant. N’utilisez
pas de session HTTP active ni de lecture des permissions courantes en base
dans la relecture déterministe du workflow.

Les appels SDK en mode service utilisent la frontière d’autorisation HTTP du
Server plutôt que cette route intégrée. Consultez
[Autorisation et attribution des signaux](/docs/polyglot/namespace-auth-workers#signal-authorization-and-attribution)
pour les identifiants d’accès, passerelles de confiance et identités d’audit.

<SignalSimulator />

**Important :** La fonction `await()` doit être utilisée uniquement dans un workflow, pas dans une activité.

Pour attendre qu’un prédicat sur un état durable devienne vrai, consultez [Attentes conditionnelles](./condition-waits.md). Pour un `await` avec expiration, consultez [Signal + temporisateur](./signal+timer.md). Pour des flux répétés de réception et d’émission, consultez [Flux de messages](./message-streams.md).

## Exécuter ce modèle {#run-this-pattern}

Le workflow démarré par webhook dans la [galerie embarquée de la Sample App](/docs/sample-app#embedded-laravel-gallery) est la
référence exécutable du modèle d’attente de signal nommé de cette page :

```bash
php artisan app:webhook
```

`App\Workflows\Webhooks\WebhookWorkflow` démarre depuis une entrée webhook HTTP
et s’arrête sur `await('ready')` jusqu’à l’arrivée du signal correspondant.
Ouvrez Waterline pendant cette attente : l’événement `SignalReceived`
apparaît dès l’acceptation du signal.
