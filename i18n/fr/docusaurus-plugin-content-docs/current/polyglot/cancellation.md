---
title: Annulation coopérative
description: Demander un nettoyage borné pour un workflow, ses enfants et ses activités.
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Annulation coopérative {#cooperative-cancellation}

L'annulation coopérative exige des workers qui activent explicitement la
coopération. Vérifiez la découverte du runtime et les capacités prises en charge
par le SDK avant de l'utiliser.

## Demander le nettoyage {#request-cleanup}

Utilisez `requestCancellation()` dans le SDK PHP, `request_cancellation()` en
Python ou Rust, ou la route `request-cancellation` de Server. L'exécution reste
active pendant que le code du workflow traite la demande et effectue le
nettoyage. Un nettoyage réussi termine l'exécution avec l'état `Cancelled`.

```http
POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation
X-Durable-Workflow-Control-Plane-Version: 2
Authorization: Bearer <operator-token>
X-Namespace: <namespace>
Content-Type: application/json

{"reason":"Order withdrawn","cleanup_timeout_seconds":300}
```

L'exécution sélectionnée doit toujours être l'exécution courante. Une première
demande acceptée renvoie HTTP 202. Un doublon renvoie HTTP 200 avec l'identité
et l'échéance de la demande d'origine. Modifier le délai dans un doublon ne
prolonge pas le budget de nettoyage.

Le contexte d'annulation immuable expose les identifiants de la demande et de
sa racine, le motif, le demandeur, la source, l'heure d'origine, l'échéance et
la filiation ordonnée. Le code du workflow le reçoit à la frontière de
livraison enregistrée. Les appels terminés auparavant sont relus normalement.
Les fonctions déterministes `deadline()` et `remaining()` permettent au
nettoyage de prendre les mêmes décisions après un redémarrage.

La méthode existante `cancel()` ferme immédiatement une exécution sans
reprendre le nettoyage du workflow. `terminate()` la ferme aussi immédiatement,
avec le résultat `Terminated`.

## Donner assez de temps au nettoyage {#cleanup-time}

Le délai court à partir de la demande. Par défaut, le Server accorde
600 secondes. Si vous fixez votre propre durée, choisissez nettement plus de 60,
comme dans l'exemple ci-dessus. Avec certaines versions des SDK, une durée plus
courte peut vous faire perdre tout le nettoyage :

| Version du SDK | 60 secondes ou moins | Plus de 60 secondes |
| --- | --- | --- |
| Go v1.21.2 | Le nettoyage peut être perdu | Le nettoyage peut commencer avec environ 60 secondes de retard |
| PHP 3.63.3 | Le nettoyage peut être perdu | Non mesuré |
| Python 2.56.4 | Le nettoyage peut être perdu | Le nettoyage peut être perdu aussi |
| TypeScript 0.4.5 à 0.4.7 | Le nettoyage peut être perdu | Le nettoyage peut commencer avec environ 60 secondes de retard |
| TypeScript 0.1.1, 0.2.0 et 0.4.4 | Le nettoyage peut être perdu | Le nettoyage peut être perdu aussi |

Ces résultats ont été mesurés avec Server 3.74.0. Go v1.21.3, PHP 3.64.0,
Python 2.56.5, Rust 6.9.2 et TypeScript 0.4.8 effectuent le nettoyage en quelques secondes. Les autres
versions n'ont pas été mesurées.

Cela se produit quand la demande arrive pendant l'exécution d'une tâche de
workflow et que la tâche se termine par l'attente d'un signal, d'une condition,
d'un workflow enfant, d'un groupe ou d'une sélection. Une tâche qui se termine
par l'attente d'une activité ou d'un temporisateur n'est pas concernée. Le
Server refuse la tâche afin de livrer d'abord l'annulation. Ces versions ne
rendent pas correctement la tâche refusée. Dans les versions où le nettoyage
commence seulement en retard, l'exécution reçoit la tâche suivante à la fin du
bail, au bout de 60 secondes. Dans les autres, elle n'en reçoit plus aucune, ou
chacune échoue à nouveau. Avec PHP 3.64.0, Python 2.56.5 et Rust 6.9.2, le nettoyage s'arrête
après sa première étape si la tâche refusée s'est terminée par l'attente d'un
groupe ou d'une sélection.

Le [nettoyage déclenché par l'échéance](../features/timeouts.md#timeout-cleanup) avec une
marge courte peut être perdu de la même façon.

Pour trouver les exécutions qui ont perdu leur nettoyage, cherchez les exécutions
fermées qui ont un événement `CooperativeCancellationRequested` et aucun
`CooperativeCancellationDelivered`.

## Ce que le nettoyage peut utiliser {#cleanup-steps}

Le nettoyage d'une exécution annulée ne peut utiliser que certaines étapes.
Server 3.75.0 en accepte plus que les versions précédentes :

| Étape dans le nettoyage d'une exécution annulée | Server 3.75.0 | Server 3.74.0 et versions antérieures |
| --- | --- | --- |
| Activité, activité locale, temporisateur, effet de bord | Fonctionne | Fonctionne |
| Attente d'un workflow enfant démarré avant la demande et qui n'est pas annulé avec l'exécution | Fonctionne | Fonctionne |
| Mémo, attributs de recherche, marqueur de version, signal à un autre workflow | Fonctionne | Refusée |
| Nouvelle portée d'annulation, même protégée | Fonctionne jusqu'à l'arrivée de l'annulation de l'exécution elle-même, par exemple dans le [nettoyage après une portée](#cleanup-around-scope) | Refusée |
| Nouveau workflow enfant | Refusée | Refusée |
| Groupe parallèle ou sélection, par exemple une activité en concurrence avec un temporisateur | Refusée | Refusée |
| Attente d'une condition ou d'un signal | Refusée | Refusée |

**Une étape refusée fait perdre le reste du nettoyage.** Le Server refuse chaque
tentative de la tâche de workflow, donc aucune étape suivante ne s'exécute. Une
fois le temps de nettoyage écoulé, il ferme l'exécution avec l'état `cancelled`
et le résultat de nettoyage `deadline_expired`.

Pour l'éviter :

- **Exécutez les étapes l'une après l'autre.** Si votre SDK peut démarrer une
  activité sans l'attendre, démarrez-en plusieurs, puis attendez chacune
  d'elles. Elles s'exécutent en même temps sans groupe.
- **Fixez un délai d'expiration à l'activité** au lieu de la mettre en
  concurrence avec un temporisateur.
- **Annulez une portée plutôt que l'exécution** si le nettoyage a besoin de
  plus. Après l'annulation d'une [portée](#cancellation-scopes), toutes ces
  étapes fonctionnent. Faites le travail dans une portée et annulez-la depuis un
  gestionnaire de signal ou de mise à jour. L'exécution se ferme alors comme
  terminée, et non comme annulée, sauf si le workflow la fait échouer.

Les mêmes étapes peuvent se trouver entre la demande et la prochaine attente du
workflow. Server 3.75.0 les y accepte. Avec 3.74.0 et les versions antérieures, un
mémo, des attributs de recherche, un marqueur de version, un signal à un autre
workflow et une nouvelle portée y sont refusés, et le workflow ne reçoit jamais
l'annulation. Pour ouvrir une portée à cet endroit, il vous faut aussi Go 1.21.3,
Rust 6.9.3 ou TypeScript 0.4.5, ou une version ultérieure. PHP et Python n'ont
besoin d'aucune mise à niveau pour cela.

## Nettoyer autour d'une portée {#cleanup-around-scope}

Si une exécution est annulée pendant que le workflow attend dans une
[portée d'annulation](#cancellation-scopes), deux annulations arrivent. L'attente dans
la portée reçoit l'annulation de la portée. L'étape suivante hors de la portée
reçoit celle de l'exécution elle-même. Dans tous les SDK, un simple appel de
nettoyage placé après la portée est donc interrompu avant de démarrer. Si
cette erreur n'est pas interceptée, le reste du nettoyage n'est pas exécuté.
L'exécution se ferme malgré tout avec le résultat de nettoyage `completed`.

Retenez la seconde annulation pendant le nettoyage. Chaque exemple libère le
stock réservé quand l'expédition est annulée :

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package shipping

import (
	"errors"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	ShipOrder    = dw.Activity[Order, string]("orders.ship")
	ReleaseStock = dw.Activity[Order, string]("inventory.release")
)

func shipOrder(ctx workflow.Context, order Order) (string, error) {
	var shipment string
	err := workflow.WithCancellationScope(ctx, workflow.CancellationScopeOptions{}, func(ctx workflow.Context, _ *workflow.CancellationScope) error {
		var err error
		shipment, err = workflow.CallActivity(ctx, ShipOrder, order)
		return err
	})
	var cancelled *workflow.CancellationError
	if errors.As(err, &cancelled) {
		_, cleanupErr := workflow.CallActivity(ctx, ReleaseStock, order)
		var second *workflow.CancellationError
		if errors.As(cleanupErr, &second) && second.ScopeID == "" {
			// The run's own cancellation arrived before the call started. Make it again.
			_, cleanupErr = workflow.CallActivity(ctx, ReleaseStock, order)
		}
		return "", errors.Join(err, cleanupErr)
	}
	return shipment, err
}
```

Le SDK Go ne peut pas retenir la seconde annulation. Refaites le premier appel
de nettoyage s'il renvoie un `*workflow.CancellationError` dont le `ScopeID`
est vide. Les étapes suivantes s'exécutent normalement.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Exception\WorkflowCancelled;
use DurableWorkflow\Worker\WorkflowContext;

final class ShipOrderWorkflow
{
    #[Workflow('orders.ship-order')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        try {
            return $context->cancellationScope(
                static fn (): string => $context->activity('orders.ship', [$orderId]),
            );
        } catch (WorkflowCancelled $request) {
            $context->cancellationShield(
                static fn () => $context->activity('inventory.release', [$orderId]),
            );

            throw $request;
        }
    }
}
```

Créez le worker avec `enableCooperativeCancellation: true` et lancez au moins
deux processus worker. Un processus worker PHP traite une seule tâche à la
fois : s'il est seul, il ne peut pas commencer le nettoyage avant la fin de
l'activité.

Un worker que l'on arrête, par exemple lors d'un déploiement, termine d'abord l'activité en cours.
Un second signal l'interrompt aussitôt, tout comme la limite
`shutdownTimeoutSeconds`. Cette tentative compte alors comme un échec : donnez aux activités une
politique de relance et faites en sorte qu'elles puissent être répétées sans risque.

N'utilisez pas d'activités locales et de portées d'annulation dans le même workflow PHP.
L'exécution reste bloquée, et l'activité locale peut s'exécuter plusieurs fois. Utilisez plutôt une
activité normale.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow
from durable_workflow.errors import WorkflowCancelled


@workflow.defn(name="orders.ship-order")
class ShipOrder:
    def run(self, ctx, order_id):
        def ship():
            return (yield ctx.schedule_activity("orders.ship", [order_id]))

        try:
            return (yield from ctx.cancellation_scope(ship))
        except WorkflowCancelled:
            with ctx.cancellation_shield():
                yield ctx.schedule_activity("inventory.release", [order_id])
            raise
```

Créez le worker avec `capabilities=["cooperative_cancellation"]`.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Error, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.ship-order", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let shipped = ctx
            .cancellation_scope(false, |scope| {
                let order_id = order_id.clone();
                async move { scope.activity("orders.ship", json!([order_id])).await }
            })
            .await;
        match shipped {
            Err(error @ Error::CancellationScopeRequested(_)) => {
                let _shield = ctx.cancellation_shield()?;
                ctx.activity("inventory.release", json!([order_id])).await?;
                Err(error)
            }
            other => other,
        }
    });
}
```

Construisez le worker avec `.cooperative_cancellation(true)` et gardez le garde
du bouclier en vie pendant les appels de nettoyage.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="ship-order-scope.ts"
import { CancelledError, defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const ship = defineActivity<[orderId: string], string>('orders.ship');
const releaseStock = defineActivity<[orderId: string], string>('inventory.release');

export const shipOrder = defineWorkflow('orders.ship-order', async (ctx, orderId: string) => {
  try {
    return await ctx.cancellationScope((scope) => scope.activity(ship, orderId));
  } catch (error) {
    if (error instanceof CancelledError) {
      await ctx.cancellationShield(() => ctx.activity(releaseStock, orderId));
    }
    throw error;
  }
});
```

`cancellationShield()` nécessite TypeScript 0.5.0 ou une version ultérieure. Avec
0.4.8 ou 0.4.9, faites plutôt le nettoyage avec une [saga](../features/sagas.md).
Avec les versions 0.4.5 à 0.4.7, une exécution annulée dans une portée peut
rester bloquée jusqu'à la fin de son temps de nettoyage.

</TabItem>
</Tabs>

## Choisir les politiques des opérations {#choose-operation-policies}

| Politique | Workflow enfant | Activité distante | Activité locale |
| --- | --- | --- | --- |
| TryCancel | Demander le nettoyage de l'enfant et poursuivre celui du parent | Demander l'arrêt du callback et poursuivre le nettoyage du workflow | Arrêter le callback supervisé et poursuivre le nettoyage |
| WaitCancellationCompleted | Attendre le résultat terminal enregistré de l'enfant | Attendre le reçu durable d'arrêt du callback d'origine | Attendre le reçu durable d'arrêt du callback d'origine |
| Abandon | Laisser l'enfant indépendant | Laisser l'activité indépendante sous son délai total fini d'origine | Rejetée avant admission |

La fermeture du parent possède sa propre politique. `RequestCancellation`
transmet une demande coopérative avec la filiation d'annulation d'origine et
une échéance bornée. `RequestCancel` conserve son comportement historique
d'annulation immédiate.

Chaque enfant coopératif hérite de l'identité de la demande racine et du budget
de nettoyage. Un enfant peut recevoir une échéance plus courte, mais ne peut
pas augmenter ce budget. Une opération abandonnée possède une durée de vie
indépendante et ne participe pas à cette attente de nettoyage.

## Supervision et reprise {#supervision-and-recovery}

Les workers coopératifs observent l'annulation indépendamment des heartbeats
des activités de l'application. PHP utilise des processus de callback
supervisés. Python supervise les callbacks asynchrones et synchrones. Rust
supervise les futures des callbacks asynchrones. Les tâches détachées et les
services en aval nécessitent leur propre comportement d'annulation et
d'idempotence.

Le nettoyage peut utiliser un bouclier d'annulation pour effectuer des
activités durables et des temporisateurs ; voir
[ce que le nettoyage peut utiliser](#cleanup-steps). Le bouclier
conserve l'échéance d'origine. Si un worker meurt, son remplaçant relit la même
frontière de livraison et les appels de nettoyage terminés avant de reprendre.
L'expiration ou la terminaison révoque l'autorité d'exécution restante.

La compensation des sagas dans les SDK PHP, Python, Rust et TypeScript s’exécute
automatiquement sous un bouclier.

Une ancienne tentative d'activité ne peut plus publier de résultat après la
révocation de son autorité. Les effets externes déjà acceptés nécessitent
toujours une idempotence ou une réconciliation au niveau de l'application.

## Portées d'annulation {#cancellation-scopes}

Une portée d'annulation regroupe des activités, des temporisateurs et des
workflows enfants afin que le code du workflow puisse les annuler ensemble
pendant que l'exécution se poursuit. Les portées exigent un worker coopératif
et un Server qui annonce `server_capabilities.cancellation_scopes` en
version 1 : Native Server 3.58.0 et versions ultérieures. Les SDK lisent
cette capacité lors de l'enregistrement du worker.

:::warning Configurez d'abord tous les workers de la file

Avant de déployer un workflow avec des portées d'annulation, donnez à tous les
workers de sa file de tâches les mêmes réglages, avec l'annulation coopérative
activée. Un worker qui ne peut pas exécuter de portées fait échouer la tâche qui
en ouvre une et journalise la raison. Le Server relance la tâche, et l'exécution
continue quand un worker capable d'exécuter des portées la prend.

Il faut pour cela Go v1.22.0, PHP 3.65.2, Python 2.57.0, Rust 6.10.0 ou TypeScript
0.5.2, ou une version ultérieure. Dans les versions antérieures de Go, PHP, Python
et Rust, le workflow y reçoit une erreur alors que rien n'a échoué. Une saga
exécute alors sa compensation, et un gestionnaire d'erreurs suit son chemin
d'erreur.

:::

| | Go | PHP | Python | Rust |
| --- | --- | --- | --- | --- |
| Ouvrir une portée | `workflow.WithCancellationScope(ctx, opts, body)` | `$context->cancellationScope($body)` | `yield from ctx.cancellation_scope(body)` | `ctx.cancellation_scope(shield_parent, body)` ou `ctx.open_cancellation_scope(shield_parent)` |
| L'annuler | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` | `$scope->cancel($reason)` | `yield scope.cancel(reason)` | `scope.cancel(Some(reason))?` |
| La protéger | `workflow.CancellationScopeOptions{Shielded: true}` | `shieldParent: true` | `shield_parent=True` | `shield_parent: true` |
| L'appel en attente reçoit | `*workflow.CancellationError` avec `ScopeID` renseigné | `WorkflowCancelled` avec un `ScopedCancellationContext` | `CancellationScopeCancelled` | `Error::CancellationScopeRequested` |

- Les activités, temporisateurs et workflows enfants démarrés dans la portée
  en sont les membres. Annuler la portée enregistre une commande
  `request_scope_cancellation` à la fin de la tâche de workflow. Rien n'est
  levé à ce moment-là. Un délai de nettoyage facultatif va de 1 seconde à
  1 heure, 30 secondes par défaut.
- Lors d'une tâche de workflow ultérieure, l'appel de la portée sur lequel le
  workflow attend reçoit l'annulation. Le Server révoque l'autorité des
  activités et temporisateurs de la portée et demande à chaque workflow enfant
  de s'annuler selon sa politique d'annulation. Un enfant avec
  `WaitCancellationCompleted` retient la livraison jusqu'à sa clôture.
  Interceptez l'annulation de la portée pour continuer après celle-ci.
- L'historique enregistre la demande et sa livraison, si bien que la relecture
  lève l'annulation au même appel.
- Les portées s'imbriquent. Annuler une portée atteint ses portées internes
  non protégées. Une portée protégée n'est atteinte ni par l'annulation de sa
  portée parente ni par l'annulation de l'exécution, si bien que ses membres
  s'exécutent jusqu'au bout.
- Une fois l'annulation d'une portée livrée, aucune nouvelle étape ne démarre dans
  cette portée. Chaque étape suivante y reçoit aussitôt la même annulation. Une
  étape protégée s'exécute quand même : elle appartient à la portée englobante la
  plus proche qui n'est pas annulée, ou à l'exécution. Faites donc le nettoyage
  après la portée, ou sous une protection. Il faut pour cela Go v1.22.0, PHP
  3.65.2, Python 2.57.0, Rust 6.10.0 ou TypeScript 0.5.3, ou une version
  ultérieure. Dans les versions antérieures de Go, PHP, Python et Rust, une telle
  étape peut laisser l'exécution bloquée.
- Une boucle qui ignore l'annulation et continue de démarrer des étapes dans la
  portée fait échouer sa tâche de workflow après 1 000 étapes. L'erreur nomme la
  portée.
- L'annulation de l'exécution atteint toujours chaque portée non protégée. Sur
  Server 3.75.0, une portée peut aussi s'ouvrir après la demande d'annulation
  d'une exécution, jusqu'à ce que le workflow la reçoive. Si la portée n'est pas
  protégée, elle prend aussitôt la demande en compte. Sur les Server antérieurs,
  aucune nouvelle portée ne s'ouvre après la demande.
- Les portées appartiennent à une seule exécution : une exécution issue d'un
  continue-as-new démarre sans aucune portée.
- Avec Native 3.67.0 et versions ultérieures, une activité dans une portée peut
  utiliser `Abandon` dans Go 1.17.0, PHP 3.62.0, Python 2.54.0 et Rust 6.6.0, lorsque le
  Server liste
  `abandon` dans `cancellation_scopes.activity_cancellation_policies`.
  L'annulation de la portée laisse l'activité s'exécuter jusqu'à ce qu'elle se
  termine ou que son délai schedule-to-close expire, et son résultat est
  enregistré comme d'habitude. Une attente ultérieure sur cette activité ne
  renvoie ce résultat que si l'historique l'a enregistré avant la livraison de
  l'annulation de la portée.
- Avec Native 3.63.0 et versions ultérieures, les attentes de signal et de
  condition rejoignent une portée dans Go 1.14.0, PHP 3.60.0, Python 2.51.0 et
  Rust 6.4.0. PHP et Python n'ont pas d'attente de signal distincte, donc seules
  leurs attentes de condition la rejoignent. Les workflows PHP attendent les
  signaux au moyen de conditions sur `signals()`. Go 1.13.0 exécute aussi les
  activités locales dans une portée, via le chemin préparé de Native. Chaque SDK
  documente sa propre prise en charge.
- Un gestionnaire de mise à jour peut annuler la portée dans laquelle le
  workflow attend : en Go avec `workflow.CurrentCancellationScope(ctx).Cancel`,
  en PHP 3.59.0 et versions ultérieures avec
  `QueryContext::requestScopeCancellation()`, en Python 2.53.0 et versions
  ultérieures avec `ctx.request_scope_cancellation()`, et en Rust 6.3.0 et
  versions ultérieures avec `QueryContext::request_scope_cancellation`.

Face à un Server sans cette capacité, l'ouverture d'une portée échoue avec
`cancellation_scope_execution_not_supported` et rien n'est enregistré. La
tâche de workflow échoue avec cette erreur, et le code du workflow ne la reçoit
pas. Dans les versions antérieures à Go v1.22.0, PHP 3.65.2, Python 2.57.0 et Rust
6.10.0, il la reçoit.

Chaque SDK documente ses propres limites. En Go, les membres d'une portée
s'exécutent un par un, et `Parallel`, `All` et `Select` sont refusés dans une
portée. En PHP, le Server décide quels membres une sélection peut associer et
les liste dans `selection_member_pairs`. Avec Native 3.67.0 et versions
ultérieures, PHP 3.62.0 associe aussi un temporisateur à un workflow enfant, à
un groupe d'enfants ou à une attente de condition. En Python, une sélection dans
une portée associe une activité à un
temporisateur, ou un workflow enfant à une attente de condition. Python 2.54.0
avec Native 3.67.0 et versions ultérieures associe aussi un temporisateur à un
workflow enfant, à un groupe d'enfants ou à une attente de condition. Avant
Native 3.63.0, une attente de condition doit être engagée avant l'ouverture de
la portée, et le handle d'un membre de la sélection ne reçoit pas l'annulation.
En Rust, comme en PHP, le Server décide quels membres une sélection peut
associer. Rust 6.6.0 avec Native 3.67.0 et versions ultérieures associe aussi un
temporisateur à un workflow enfant, à un groupe d'enfants ou à une attente de
condition. Consultez le
[guide Go](/docs/polyglot/go#cancellation-scopes), les sites des SDK
[PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) et
[Rust](https://rust.durable-workflow.com/), ainsi que le README de chaque SDK.

## Inspecter la cascade {#inspect-the-cascade}

Les diagnostics d'exécution exposent `cancellation_cascade`, avec la demande
racine, les exécutions participantes, les tentatives d'activité, les
politiques, les reçus d'arrêt, les échéances et les résultats du nettoyage.
La CLI et Waterline présentent la même vue.

Le cycle de vie distingue `requested`, `delivered`, `cleaning_up`, `cancelled`,
`deadline_expired` et `terminated`. Une vue incomplète indique ce qui ne peut
pas être vérifié au lieu de considérer l'absence d'un reçu comme une réussite.

Une demande visant une attribution active à un worker incompatible renvoie un
refus de capacité explicite sans enregistrer d'annulation partielle. Mettre à
jour une inscription ne met pas à jour une attribution déjà émise.

## Périmètre de la version {#release-boundary}

Les demandes portant sur une exécution entière, les politiques des enfants et
activités, le nettoyage protégé borné, la reprise et l'inspection des cascades
constituent la version prise en charge.

Les [portées d'annulation](#cancellation-scopes) exigent Native Server 3.58.0
ou ultérieur et une version du SDK qui les inclut : Go v1.7.0, PHP 3.58.0,
Python 2.50.0 ou Rust 6.1.0 et versions ultérieures.

Consultez la [spécification du protocole worker](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
pour les formes exactes des demandes, reçus et capacités. Les guides d'écriture
propres aux langages se trouvent dans le [guide Go](/docs/polyglot/go) et sur
les sites des SDK [PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) et
[Rust](https://rust.durable-workflow.com/).
