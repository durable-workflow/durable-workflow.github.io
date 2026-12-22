---
sidebar_position: 3.5
title: Garanties d’exécution et idempotence
description: Ce que le Durable Workflow Server garantit en matière de relecture, de relances, d’expiration des baux, de nouvelle livraison et d’historique exactement une fois, et les identifiants avec lesquels dédupliquer les effets externes.
tags:
  - constraints
  - idempotency
  - retries
  - replay
keywords:
  - garanties d’exécution
  - idempotence
  - relecture
  - nouvelle livraison
  - expiration du bail
  - au moins une fois
  - exactement une fois
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Garanties d’exécution et idempotence {#execution-guarantees-and-idempotency}

Le Server trace une ligne nette entre la **relecture des workflows** et
l’**exécution des activités** :

- Le code de workflow est rejoué à partir de l’historique validé et doit être
  déterministe.
- Le code d’activité produit des effets de bord et **peut s’exécuter plusieurs
  fois**. Le Server démarre autant de tentatives que la politique de relance de
  l’activité le permet, et
  [une seule sans politique](../polyglot/activity-options.md#default-attempts).
- L’historique enregistre chaque résultat validé de workflow et d’activité
  exactement une fois pour son identifiant durable, même quand le transport a
  livré le travail plusieurs fois.

Ces garanties permettent à un workflow de survivre aux redémarrages de
workers, à l’expiration des baux, aux nouvelles livraisons et aux déploiements
progressifs sans perdre sa progression.

## La relecture n’est pas une relance {#replay-is-not-retry}

Une tâche de workflow reconstruit l’état de l’exécution en rejouant son
historique validé, puis décide de la suite. La relecture exécute de nouveau la
fonction de workflow, mais elle **ne** réexécute **pas** les activités, ne
renvoie pas les signaux et ne répète aucun effet déjà enregistré dans
l’historique.

C’est pourquoi le code de workflow doit rester déterministe. Franchissez la
frontière durable avec des activités, des [effets de bord](../features/side-effects.md),
les utilitaires sûrs à la relecture du SDK, et les valeurs qu’apportent les
signaux, les mises à jour et les résultats d’activité ; consultez
[Contraintes des workflows](./workflow-constraints.md).

## Une activité peut s’exécuter plusieurs fois {#activity-execution-is-at-least-once}

Les activités sont la partie du système qui produit des effets de bord ; le
contrat est donc différent :

- Le Server accorde le bail de chaque tentative d’activité à un seul worker à
  la fois. Si ce worker est perdu, la tentative est consommée, et l’activité ne
  s’exécute de nouveau que s’il reste des tentatives.
- Un worker peut terminer le travail externe, perdre son bail et rendre compte
  en retard. Le Server refuse ce compte rendu tardif, mais l’effet externe peut
  déjà avoir eu lieu.
- Une relance crée une nouvelle tentative pour la même exécution d’activité
  logique.
- Le [redrive](../failures-and-recovery.md#redrive) d’une exécution échouée
  planifie de nouveau l’activité en échec, avec un nouvel identifiant
  d’exécution d’activité.
- Une [activité locale](../features/local-activities.md#worker-loss-and-replay)
  peut s’exécuter de nouveau quoi que dise sa politique, si son worker est perdu
  avant que le Server n’enregistre la tâche de workflow.

**Une seule tentative ne garantit pas un résultat certain.** Un worker peut
débiter une carte et s’arrêter avant d’en rendre compte. Sans politique de
relance, le workflow voit alors un échec, bien que le débit ait eu lieu. Faites
donc en sorte que chaque activité puisse être répétée sans danger, ou que vous
puissiez vérifier ce qu’elle a fait, quelle que soit sa politique.

Consultez [Contraintes des activités](./activity-constraints.md) pour les
conseils d’écriture et [Défaillances et reprise](../failures-and-recovery.md)
pour la façon dont le Server relance et reprend.

## Ce qui est exactement une fois {#what-is-exactly-once}

Le Server ne promet **pas** qu’un worker ne voit qu’une seule fois un travail
qui produit des effets de bord. Il promet en revanche que l’historique validé
fait foi et ne se répète pas pour un même identifiant durable :

- Une complétion de tâche de workflow validée est enregistrée une seule fois.
  Une seconde complétion de la même tâche est refusée.
- Un résultat validé d’activité est enregistré une seule fois. Un compte rendu
  venant d’une tentative qui ne détient plus le bail est refusé.
- La relecture relit ces faits validés et reconstruit l’état du workflow à
  partir d’eux au lieu de réexécuter le travail externe.

Cette séparation est le modèle mental central :

- **Le travail peut être livré, et s’exécuter, plusieurs fois.**
- **L’historique validé est exactement une fois par identifiant durable.**

## Expiration des baux et nouvelle livraison {#lease-expiry-and-redelivery}

Une tâche réclamée porte un détenteur de bail et une heure d’expiration. Si le
worker s’arrête brutalement, le bail expire. La suite dépend de la tâche :

| Tâche | À l’expiration de son bail |
| --- | --- |
| Tâche de workflow | Le Server la propose de nouveau. Un autre worker rejoue l’historique et continue. Cela ne consomme aucune relance. |
| Activité à laquelle il reste des tentatives | Le Server enregistre `ActivityRetryScheduled` et planifie une nouvelle tentative après le délai entre relances. |
| Activité sans tentative restante | Le Server enregistre `ActivityFailed` avec `failure_reason: lease_expired`. Le workflow reçoit l’échec, et l’exécution échoue s’il ne le traite pas. |

Une activité a [une seule tentative par défaut](../polyglot/activity-options.md#default-attempts) :
sans politique de relance, la perte de son worker la fait donc échouer. Un
worker qui se désenregistre alors qu’il détient une activité produit le même
effet immédiatement, avec `failure_reason: worker_deregistered`.

:::note Server 3.73.0 et versions antérieures

Si un worker redémarre avec le même `worker_id`, une activité qu’il exécutait
s’exécute de nouveau, quoi que dise sa politique de relance.

:::

:::note SDK TypeScript, versions antérieures à 0.4.2

Passez à la version 0.4.4 ou ultérieure. Jusqu’à la version 0.4.0 incluse, un worker démarre de
nouveau une activité si elle est encore en cours quand il envoie son heartbeat, toutes les
10 secondes. Jusqu’à la version 0.4.1 incluse, une activité en cours peut aussi démarrer de
nouveau après que son worker est resté plus de 30 secondes sans contact avec le Server.

:::

Un `worker_id` appartient à un seul processus en cours d’exécution. Deux processus
actifs qui partagent un ID perturbent mutuellement leurs activités : donnez à chacun le sien.

Livrer de nouveau une tâche de workflow ne signifie pas que le Server a oublié
ce qui a été validé. Cela signifie que le Server se remet d’une incertitude au
niveau du worker ou du réseau.

Quand vous observez des symptômes d’exécution en double, posez-vous deux
questions séparément :

1. L’effet externe s’est-il produit plus d’une fois ?
2. L’historique a-t-il enregistré plus d’un résultat validé pour le même
   identifiant durable ?

Une conception idempotente des activités résout la première. La seconde
relève du contrat du Server.

## Points d’idempotence par défaut {#default-idempotency-surfaces}

Ces identifiants sont les points stables où dédupliquer le travail :

| Identifiant | Ce qu’il désigne | Usage typique |
| --- | --- | --- |
| `workflow_id` | Une instance de workflow | Gestion des démarrages en double et identité au niveau métier ; consultez [Identifiant de workflow](../defining-workflows/workflow-id.md) |
| `run_id` | Une exécution de ce workflow | Sélection d’une exécution pour describe, l’historique, l’export ou le diagnostic |
| `request_id` de signal et de mise à jour | Une commande client | Relancer un signal ou une mise à jour sans le livrer deux fois ; consultez les [clés de commande](../polyglot/server-api-reference.md#command-keys) |
| `activity_execution_id` | Une activité logique à travers toutes ses relances dans une même exécution | La clé d’idempotence par défaut d’un effet externe |
| `activity_attempt_id` | Une tentative de cette activité | Corrélation quand un système distant doit distinguer les essais |
| `schedule_id` | Une planification | Déduplication autour de la propriété et des déclenchements d’une planification |

En cas de doute, utilisez `activity_execution_id` comme clé d’idempotence pour
une opération externe. Il change quand vous faites un redrive d’une exécution
échouée : utilisez donc une clé issue de vos propres données, comme un
identifiant de commande, si un redrive ne doit pas répéter l’effet. N’utilisez
`activity_attempt_id` que lorsque le système externe doit distinguer chaque
tentative.

### Identité des activités dans chaque SDK {#service-activity-identity}

Chaque SDK donne au code d’activité l’identité issue de la tâche qu’il a
réclamée. Conservez l’identifiant d’exécution d’une relance à l’autre. Quand le
Server a omis un champ, le SDK le signale comme absent ; ne le remplacez
jamais par un identifiant de tâche, de tentative ou de session. Ces valeurs
sont des métadonnées publiques, pas une preuve de bail, et elles ne rendent
pas un effet externe exactement une fois. Les systèmes en aval ont toujours
besoin d’API idempotentes, de clés distinctes pour des effets différents et
d’un moyen de rapprocher les résultats.

| SDK | Identifiant d’exécution | Workflow et exécution propriétaires | Guide |
| --- | --- | --- | --- |
| Go | `worker.ActivityInfoFromContext(ctx)` `.ExecutionID` | `.WorkflowID`, `.RunID` | [Activités](../polyglot/go.md#activities) |
| PHP | `$context->activityExecutionId` | `$context->workflowId`, `$context->runId` | [Identité logique d’exécution d’activité](../polyglot/php.md#activity-identity) |
| Python | `activity.context().info.activity_execution_id` | `.workflow_id`, `.run_id` | [Identité logique d’exécution d’activité](../polyglot/python.md#activity-identity) |
| Rust | `ctx.activity_execution_id()` | `ctx.workflow_id()`, `ctx.run_id()` | [Identité stable d’activité](../polyglot/rust.md#activity-identity) |
| TypeScript | `ctx.info.activityExecutionId` | `ctx.info.workflowId`, `ctx.info.runId` | [Activités](../polyglot/typescript.md#activities) |

Le SDK TypeScript fournit aussi `ctx.info.idempotencyKey`, qui reste identique
d’une relance à l’autre et vaut `null` pour une activité locale. Chaque exemple
transmet l’identifiant d’exécution à une API de paiement comme clé
d’idempotence.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payments

import (
	"context"
	"errors"

	"go.durable-workflow.com/sdk/worker"
)

type Charge struct {
	OrderID string
	Amount  int64
}

type Gateway interface {
	Charge(ctx context.Context, charge Charge, idempotencyKey string) (string, error)
}

func chargeCard(gateway Gateway) func(context.Context, Charge) (string, error) {
	return func(ctx context.Context, charge Charge) (string, error) {
		info, ok := worker.ActivityInfoFromContext(ctx)
		if !ok || info.ExecutionID == "" {
			return "", errors.New("activity execution ID is missing")
		}
		return gateway.Charge(ctx, charge, info.ExecutionID)
	}
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class PaymentActivities
{
    public function __construct(private readonly PaymentGateway $gateway)
    {
    }

    #[Activity('payments.charge')]
    public function charge(ActivityContext $context, string $orderId, int $amount): string
    {
        $key = $context->activityExecutionId
            ?? throw new \RuntimeException('activity execution ID is missing');

        return $this->gateway->charge($orderId, $amount, idempotencyKey: $key);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity

from .gateway import gateway


@activity.defn(name="payments.charge")
async def charge(order_id: str, amount: int) -> str:
    key = activity.context().info.activity_execution_id
    if key is None:
        raise RuntimeError("activity execution ID is missing")
    return await gateway.charge(order_id, amount, idempotency_key=key)
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{ActivityError, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_typed_activity_args(
        "payments.charge",
        |ctx, (order_id, amount): (String, u64)| async move {
            let key = ctx.activity_execution_id().ok_or_else(|| {
                ActivityError::new("MissingActivityIdentity", "activity execution ID is missing")
                    .non_retryable(true)
            })?;
            crate::gateway::charge(&order_id, amount, key).await
        },
    );
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="charge.ts"
import { implementActivity } from '@durable-workflow/sdk/worker';
import { defineActivity } from '@durable-workflow/sdk/workflow';

declare function chargeGateway(orderId: string, amount: number, idempotencyKey: string): Promise<string>;

export const charge = defineActivity<[orderId: string, amount: number], string>('payments.charge');

export const chargeActivity = implementActivity(charge, async (ctx, orderId, amount) => {
  return chargeGateway(orderId, amount, ctx.info.activityExecutionId);
});
```

</TabItem>
</Tabs>

## Ce que les développeurs doivent rendre idempotent {#what-developers-must-make-idempotent}

Vous n’avez **pas** besoin de rendre la relecture des workflows idempotente.
Le SDK gère la relecture en reconstruisant l’état à partir de l’historique
validé.

Vous **devez** en revanche rendre les effets externes sûrs à répéter,
notamment :

- les appels de paiement ou de facturation
- les e-mails, SMS et webhooks
- les écritures dans une autre base de données ou un autre service
- la création ou le téléversement de fichiers
- toute commande qui crée ou modifie un état en dehors de l’historique du
  workflow

Approches courantes :

- Transmettez une clé d’idempotence à l’API distante.
- Écrivez dans une cible nommée par le workflow, comme une clé d’objet connue.
- Utilisez un upsert ou une transaction indexés par un identifiant durable.
- Rendez l’action naturellement répétable, de sorte que le deuxième appel ne
  change rien.

## Conseils pour les opérateurs {#operator-guidance}

Lorsque vous diagnostiquez une exécution dans Waterline, la CLI ou les
journaux du Server :

- Considérez une tentative d’activité répétée après l’expiration d’un bail
  comme attendue quand la politique de relance l’autorise, tant que le résultat
  d’activité enregistré n’indique pas le contraire.
- Considérez un `ActivityFailed` avec `failure_reason: lease_expired` comme la
  perte d’un worker, et vérifiez si l’effet externe a eu lieu.
- Considérez une complétion ou un échec tardif refusé comme une situation de
  concurrence que le Server a résolue, et non comme la preuve que l’effet
  distant n’a jamais eu lieu.
- Considérez la relecture d’une tâche de workflow comme une reprise, et non
  comme une relance au niveau du workflow.
- Considérez l’absence de workers compatibles, les baux bloqués ou les
  réparations répétées comme des signaux opérationnels à examiner, et non
  comme une raison de s’attendre à ce que le workflow réexécute des effets de
  bord.

La distinction la plus importante est celle entre l’**incertitude du
transport** et le **résultat durable**. Le Server rapporte les deux, ce qui
vous permet de les distinguer.

## Guides connexes {#related-guides}

- [Vue d’ensemble](./overview.md) présente la séparation entre workflows et
  activités.
- [Contraintes des workflows](./workflow-constraints.md) couvre les règles
  d’écriture déterministe.
- [Contraintes des activités](./activity-constraints.md) couvre la sûreté des
  effets de bord et les techniques d’idempotence.
- [Défaillances et reprise](../failures-and-recovery.md) couvre les relances,
  l’application des délais d’expiration et la réparation.
- [Modèle d’exécution des activités](../features/activity-execution-model.md)
  explique comment s’articulent les activités en file, les activités locales,
  les sessions de worker et l’exécution persistante.
- [Activités locales](../features/local-activities.md) explique les tentatives
  d’activité locale, les heartbeats de tâche de workflow, les relances et la
  relecture à froid.
- [Exécution persistante](../features/sticky-execution.md) explique les caches
  de relecture persistants et pourquoi la relecture à froid reste le recours
  qui garantit la correction.
