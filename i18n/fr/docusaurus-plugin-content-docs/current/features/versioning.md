---
sidebar_position: 15
title: Gestion des versions
description: Modifier le code de workflow pendant que des exécutions sont ouvertes, avec les marqueurs de correctif et de version que le Durable Workflow Server enregistre, les correctifs échelonnés, la vérification de l’usage des versions et des arguments de workflow et d’activité compatibles, dans les SDK Go, PHP, Python, Rust et TypeScript.
tags:
  - versioning
  - determinism
  - deployments
keywords:
  - gestion des versions de workflow
  - patched
  - getVersion
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Gestion des versions {#versioning}

Un workflow peut rester ouvert pendant des mois alors que son code continue
d’évoluer. Un worker rejoue chaque exécution à partir de son historique ; le
nouveau code doit donc effectuer les mêmes appels durables, dans le même
ordre, que le code qui a enregistré cet historique. Sinon, une modification
qui ajoute, supprime ou réordonne une activité, un temporisateur, un workflow
enfant ou une attente ferait échouer la relecture de chaque exécution qui l’a
déjà dépassée.

Un marqueur de version résout ce problème. La première fois qu’une exécution
atteint un point de changement, elle enregistre la branche qu’elle a prise.
Lors de la relecture, l’exécution lit le choix enregistré au lieu de décider
de nouveau : les anciennes exécutions gardent leur ancien chemin et les
nouvelles prennent le nouveau.

## Ce que le Server enregistre {#what-the-server-records}

Un point de changement envoie une commande `record_version_marker` avec un
`change_id` et des valeurs entières `version`, `min_supported` et
`max_supported`. Le Server refuse la complétion de la tâche de workflow si
l’identifiant de changement est vide ou si une version n’est pas un entier.
Sinon, il enregistre un événement `VersionMarkerRecorded`.

C’est le worker, et non le Server, qui décide de la version à enregistrer et
qui vérifie la relecture par rapport à elle :

- Une exécution qui atteint un point de changement pour la première fois
  enregistre la version prise en charge la plus récente.
- Une exécution qui a enregistré un marqueur est rejouée avec cette version.
- Une exécution qui a dépassé le point de changement avant qu’il n’existe n’a
  pas de marqueur. Elle est rejouée avec la version par défaut, `-1`, qui
  sélectionne l’ancienne branche.
- Une version enregistrée hors de la plage prise en charge par le code fait
  échouer la relecture de cette exécution.

Gardez un identifiant de changement par modification logique, et ne le
réutilisez jamais pour une autre modification. Un marqueur appartient à son
exécution : une exécution démarrée par continue-as-new commence sans
marqueur.

## Corriger une modification {#patched}

`patched()` est la forme courante : elle enregistre la version `1` pour les
nouvelles exécutions et renvoie true pour elles, et renvoie false pour les
exécutions qui ont dépassé le point de changement avant qu’il n’existe.
Chaque exemple ajoute un contrôle antifraude avant le débit d’une commande.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Order struct {
	ID string
}

var (
	CheckFraud = dw.Activity[Order, bool]("orders.check-fraud")
	Charge     = dw.Activity[Order, string]("orders.charge")
)

func processOrder(ctx workflow.Context, order Order) (string, error) {
	if workflow.Patched(ctx, "orders.fraud-check") {
		if _, err := workflow.CallActivity(ctx, CheckFraud, order); err != nil {
			return "", err
		}
	}
	return workflow.CallActivity(ctx, Charge, order)
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class ProcessOrderWorkflow
{
    #[Workflow('orders.process')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        if ($context->patched('orders.fraud-check')) {
            $context->activity('orders.check-fraud', [$orderId]);
        }

        return $context->activity('orders.charge', [$orderId]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order_id):
        if (yield ctx.patched("orders.fraud-check")):
            yield ctx.schedule_activity("orders.check-fraud", [order_id])
        return (yield ctx.schedule_activity("orders.charge", [order_id]))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("orders.process", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        if ctx.patched("orders.fraud-check")? {
            ctx.activity("orders.check-fraud", json!([order_id.clone()])).await?;
        }
        ctx.activity("orders.charge", json!([order_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="process-order.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const checkFraud = defineActivity<[orderId: string], boolean>('orders.check-fraud');
const charge = defineActivity<[orderId: string], string>('orders.charge');

export const processOrder = defineWorkflow('orders.process', async (ctx, orderId: string) => {
  if (await ctx.patched('orders.fraud-check')) {
    await ctx.activity(checkFraud, orderId);
  }
  return await ctx.activity(charge, orderId);
});
```

</TabItem>
</Tabs>

Une exécution conserve sa première décision pour un identifiant de
changement ; les appels ultérieurs avec le même identifiant dans cette
exécution renvoient donc la même réponse.

## Versions par plage {#get-version}

Quand un point de changement passe par plusieurs versions, `getVersion()`
prend la version la plus ancienne et la plus récente que le code prend en
charge, et renvoie celle à exécuter. Les nouvelles exécutions enregistrent la
plus récente ; les exécutions sans marqueur obtiennent `-1`.

| SDK | Appel |
| --- | --- |
| Go | `version, err := workflow.GetVersion(ctx, "orders.pricing", workflow.DefaultVersion, 2)` |
| PHP | `$version = $context->getVersion('orders.pricing', -1, 2);` |
| Python | `version = yield ctx.get_version("orders.pricing", -1, 2)` |
| Rust | `let version = ctx.get_version("orders.pricing", -1, 2)?;` |
| TypeScript | `const version = await ctx.getVersion('orders.pricing', DEFAULT_VERSION, 2);` |

Créez une branche selon la valeur renvoyée et gardez une branche pour chaque
version entre le minimum et le maximum. Pour ajouter une version, relevez le
maximum et ajoutez sa branche. Pour abandonner la branche la plus ancienne,
relevez le minimum, une fois que la
[vérification de l’usage des versions](#check-version-usage) montre
qu’aucune exécution ouverte n’en a encore besoin. Une exécution dont la
version enregistrée est inférieure au nouveau minimum échoue alors à la
relecture.

## Supprimer l’ancienne branche {#deprecate-patch}

Dès qu’aucune exécution ouverte ne peut plus prendre l’ancienne branche,
supprimez-la et remplacez l’appel `patched()` par `deprecatePatch()` à la
même position. L’appel maintient le marqueur en place pour les exécutions qui
l’ont enregistré, et les nouvelles exécutions l’enregistrent toujours ; les
historiques des deux côtés du nettoyage sont donc rejoués. Supprimez l’appel
lui-même dès qu’aucune exécution ouverte n’a plus ce marqueur.

| SDK | Appel |
| --- | --- |
| Go | `workflow.DeprecatePatch(ctx, "orders.fraud-check")` |
| PHP | `$context->deprecatePatch('orders.fraud-check');` |
| Python | `yield ctx.deprecate_patch("orders.fraud-check")` |
| Rust | `ctx.deprecate_patch("orders.fraud-check")?;` |
| TypeScript | `await ctx.deprecatePatch('orders.fraud-check');` |

## Quand une exécution ne peut pas suivre le nouveau code {#blocked-run}

Une exécution s’arrête quand un worker ne peut pas la rejouer avec le code
dont il dispose. Elle garde son historique, mais ne reprend pas toute seule,
même après un retour à l’ancien code. Waterline affiche « Replay blocked » et
l’endroit concerné dans le code.

1. Déployez un code capable de rejouer l’exécution : l’ancien code, ou le
   nouveau avec un appel à `patched()`.
2. Lancez `dw workflow:repair <workflow-id>` pour chaque exécution bloquée.
   Server 3.74.0 ne peut pas le faire si l’attente de l’exécution a une échéance.
   Dans ce cas, envoyez son signal une deuxième fois.

Faites-le avant que l’échéance d’une attente soit dépassée. Passé ce délai, le
workflow prend la branche d’expiration, même si le signal est arrivé à temps
pendant que l’exécution était bloquée.

## Correctifs échelonnés pour les déploiements progressifs {#staged-patches}

Pendant un déploiement progressif, anciens et nouveaux workers interrogent la
même file. Avec un simple appel `patched()`, le premier nouveau worker
enregistre la nouvelle branche, et un ancien worker qui prend la tâche
suivante de l’exécution ne peut pas la rejouer. Un correctif échelonné ferme
cette fenêtre : les workers déclarent les identifiants de changement qu’ils
savent rejouer, les nouvelles décisions conservent l’ancienne branche jusqu’à
ce qu’un opérateur active la modification, et un worker qui ne peut pas
rejouer un correctif enregistré cède la tâche à un worker qui le peut.

Les correctifs échelonnés nécessitent Native Server 3.37.0 ou ultérieur avec
`DW_WORKFLOW_TURN_ENROLLMENT=true`, et des workers sur le protocole 1.24. Les
workers Go, PHP, Python, Rust et TypeScript (0.4.0 et versions ultérieures)
déclarent les identifiants de correctif pris en charge.
[Correctifs échelonnés](../polyglot/staged-patches.md) décrit le cycle de vie
(préparation, déploiement, activation, dépréciation et suppression), le
retour arrière, et des exemples.

## Vérifier les exécutions ouvertes avant d’abandonner une branche {#check-version-usage}

Avant de relever une version minimale ou de supprimer l’ancienne branche
d’un `patched()`, identifiez les exécutions ouvertes qui en dépendent encore.
Interrogez un type de workflow, un identifiant de changement et la version
minimale que vous voulez conserver. Pour un point de changement `patched()`,
utilisez un minimum de `1`.

Chaque exécution ouverte se trouve dans l’un de trois états :

- **legacy** (ancienne) : elle a enregistré une version inférieure au
  minimum ; elle serait donc rejouée par la branche que vous voulez
  supprimer.
- **current** (actuelle) : elle a enregistré une version égale ou supérieure
  au minimum.
- **unknown** (inconnue) : elle n’a enregistré aucun marqueur pour cet
  identifiant de changement (`marker_absent`), ou son historique est
  indisponible (`history_unavailable`) ou invalide (`history_invalid`).

Une exécution démarrée avant l’existence du point de changement rejoue
l’ancienne branche sans enregistrer de marqueur ; elle apparaît donc comme
**unknown**, et non comme legacy. Une exécution qui n’a pas encore atteint le
point de changement est aussi unknown, et peut encore enregistrer l’ancienne
version. N’abandonnez une branche que lorsque **legacy et unknown sont tous
deux à zéro**, après avoir arrêté les nouveaux démarrages qui pourraient
encore prendre l’ancien chemin.

Les décomptes couvrent toutes les exécutions ouvertes, avant tout filtre
d’état ou limite de page, et n’incluent pas les exécutions clôturées. La
réponse est la même quel que soit le SDK qui a enregistré les marqueurs. Les
résultats sont paginés par identifiant d’exécution ; relancez la requête
après toute modification.

| Où | Comment |
| --- | --- |
| Waterline | La page **Version usage**. |
| CLI | `dw workflow:version-usage <workflow-type> <change-id> --min-version=N`, avec `--state`, `--limit`, `--namespace` et `--json`. |
| API du Server | `GET /api/workflow-version-usage` sur Server 3.12.0 ou ultérieur, qui annonce `capabilities.workflow_version_usage`. |
| Go | `c.WorkflowVersionUsage(ctx, client.VersionUsageOptions{WorkflowType: "orders.process", ChangeID: "orders.fraud-check", MinVersion: 1})` |
| PHP | `$client->workflowVersionUsage('orders.process', 'orders.fraud-check', 1)` |
| Python | `await client.workflow_version_usage("orders.process", "orders.fraud-check", 1)`, depuis 2.56.0 |
| Rust | `client.workflow_version_usage(VersionUsageOptions::new("orders.process", "orders.fraud-check", 1)).await?`, depuis 6.8.0 |
| TypeScript | Pas de méthode client ; utilisez la CLI ou l’API du Server. |

Un Server plus ancien signale la vérification comme indisponible ; il ne
renvoie jamais de résultat vide. La vérification est une observation en
direct, pas une barrière de déploiement.

## Relecture avant un changement de build {#replay-before-changing-builds}

Avant de promouvoir un nouveau build, rejouez des historiques représentatifs
ouverts et récemment clôturés avec son code exact. Avant un retour arrière,
rejouez les historiques écrits par le build le plus récent avec l’ancien.
Suivez le [contrôle de relecture](../testing.md#replay-before-deployment).
Une cohorte de build compatible ou une empreinte de définition ne prouve pas
la compatibilité de relecture.

[Déploiement par build ID des workers](../polyglot/worker-build-id-rollout.md)
décrit les cohortes de build, la promotion, le drainage et le passage d’une
chaîne de longue durée à un nouveau build lors de son prochain
[continue-as-new](./continue-as-new.md#continue-on-a-promoted-build).

## Faire évoluer les arguments d’entrée enregistrés {#evolving-recorded-entry-arguments}

Une exécution conserve les arguments enregistrés à son démarrage, et un
déploiement ne les réécrit pas. Lors de la relecture, le worker lie ces
valeurs enregistrées au point d’entrée actuel du workflow **avant
l’exécution de tout code de workflow** ; une branche `patched()` dans le
corps ne peut donc pas sauver une signature incompatible.

| Modification de l’entrée | Effet sur une exécution enregistrée avec `[7]` |
| --- | --- |
| Ajouter un argument final facultatif avec une valeur par défaut | L’ancien argument se lie toujours ; le nouveau prend sa valeur par défaut. |
| Ajouter un argument final obligatoire | L’ancienne exécution n’a pas de valeur pour lui. |
| Insérer, supprimer ou réordonner des arguments de tête | Les valeurs enregistrées passent dans le mauvais paramètre. |
| Changer le type d’un argument, par exemple d’entier en chaîne | L’entier enregistré ne devient pas une chaîne. |
| En Rust, ajouter un champ obligatoire au type d’entrée | L’entrée enregistrée ne se décode pas. Ajoutez plutôt un champ facultatif ou un champ avec une valeur par défaut Serde. |

Préférez un argument final facultatif et additif, ou un nouveau type de
workflow pour un contrat d’entrée différent. Testez les entrées stockées
d’exécutions réelles avec la nouvelle définition, y compris une relecture à
froid après une attente durable.

[Modifier l’entrée d’un workflow sans risque](./changing-workflow-input.md) présente un exemple
complet avec un test de relecture pour chaque SDK.

### Protection d’entrée en mode service {#service-sdk-entry-safeguard}

Les SDK PHP, Python et Rust vérifient les arguments d’entrée enregistrés avant
l’exécution du code de workflow. Une entrée incompatible fait échouer la
**tâche de workflow** avec
`failure_reason: workflow_entry_arguments_mismatch` ; le worker n’envoie pas
`fail_workflow`, si bien que l’**exécution** reste ouverte avec son entrée,
son historique, son épinglage de build et ses échéances inchangés. PHP vérifie
les arguments positionnels obligatoires et leurs types déclarés. Python
vérifie l’arité et les valeurs par défaut ; les annotations ne sont pas
appliquées. Les adaptateurs typés de Rust vérifient que l’entrée se décode.
Les SDK Go et TypeScript ne signalent pas cette raison.

Examinez `latest_workflow_task_failure.reason` dans la réponse de débogage
de l’exécution, restaurez un code qui accepte l’entrée d’origine, puis suivez
[Refus d’entrée en mode service et reprise](../failures-and-recovery.md#service-entry-recovery).
Ne remplacez pas l’entrée, ne modifiez pas l’historique et ne réinitialisez
pas d’échéance. Un code applicatif qui se lie correctement puis lève une
exception fait toujours échouer l’exécution comme d’habitude. Le routage sûr
des workers de remplacement utilise aussi la
[capacité de worker de validation d’entrée](../polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution).

## Faire évoluer les arguments et les résultats des activités {#evolving-activity-arguments-and-results}

Une activité a deux contrats stockés : les arguments enregistrés lors de sa
planification et le résultat enregistré lors de son achèvement. Un
déploiement ne migre ni l’un ni l’autre. Une tentative ou une relance en
attente reçoit les arguments d’origine et s’exécute sur le worker qui la
réclame, éventuellement un worker de l’ancien build. Lors de la relecture, le
code de workflow reçoit le résultat enregistré sans réexécuter l’activité.
La correspondance du type et de la position de l’activité n’est pas une
vérification de schéma ; une forme de charge utile modifiée peut donc faire
échouer le code applicatif sans erreur de relecture.

### Ajouter une entrée facultative {#additive-activity-input}

Conservez les arguments positionnels existants et leur sens, et ajoutez une
nouvelle entrée sous forme d’argument final facultatif avec une valeur par
défaut (PHP, Python, TypeScript) ou de champ facultatif de la structure
d’entrée (Go, Rust). Une valeur par défaut complète une valeur manquante ;
elle ne convertit pas une valeur enregistrée incompatible et ne répare pas un
argument réordonné. Gardez l’activité idempotente : une relance peut
s’exécuter après le déploiement.

### Lire les anciens résultats avec une valeur de repli {#additive-activity-result}

Quand un nouveau résultat ajoute un champ, le code de workflow doit toujours
accepter les anciens résultats enregistrés qui ne l’ont pas. Lisez le champ
avec une valeur de repli qui conserve l’ancien sens métier, comme une devise
par défaut, et gardez cette valeur de repli pour tout historique qui peut
encore être rejoué, y compris par des requêtes. Déployez des lecteurs
compatibles avant les rédacteurs qui émettent la nouvelle forme.

### Utiliser un nouveau type pour un contrat différent {#incompatible-activity-contract}

Pour un champ renommé, une représentation différente ou un sens modifié,
gardez l’ancien type d’activité enregistré et ajoutez-en un nouveau. Placez
la bascule derrière `patched()` à l’appel de planification, afin que les
anciens historiques conservent leur ancienne activité et que les nouvelles
exécutions planifient le nouveau type. Une branche dans l’activité ne peut
pas corriger des arguments qui échouent avant l’exécution de son corps, et un
marqueur ne réécrit pas les résultats déjà présents dans l’historique.

Testez les deux frontières de déploiement avec les vrais paquets : planifiez
avec l’ancien code et exécutez l’activité avec le nouveau, puis terminez avec
l’ancien code d’activité et rejouez avec le nouveau code de workflow.
Consultez aussi la
[recette d’évolution de la charge utile d’un signal](./signals.md#evolve-a-signal-payload).

Si vous exécutez des workflows avec la bibliothèque Laravel embarquée,
consultez [Passer une application Laravel en mode service](/docs/laravel-adoption/).
