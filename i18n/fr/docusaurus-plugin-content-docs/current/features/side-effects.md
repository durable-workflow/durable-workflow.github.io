---
sidebar_position: 7
title: Effets de bord
description: Enregistrer une seule fois une petite valeur non déterministe dans l’historique du workflow pour que chaque relecture voie la même valeur, avec les SDK Go, PHP, Python, Rust et TypeScript.
tags:
  - side-effects
  - determinism
  - history
keywords:
  - effet de bord de workflow
  - valeur non déterministe
  - aléatoire sûr à la relecture
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Effets de bord {#side-effects}

Un effet de bord exécute un court fragment de code non déterministe dans le
workflow et enregistre son résultat dans l’historique. Lors de la relecture,
le worker renvoie la valeur enregistrée au lieu d’exécuter le code à nouveau,
de sorte que le workflow prend chaque fois la même branche. Utilisez-le pour
de petites valeurs locales : un jeton aléatoire, la lecture d’une
configuration locale ou un instantané de l’heure réelle.

## Ce que le Server enregistre {#what-the-server-records}

Le worker exécute le callback et renvoie une commande `record_side_effect`
dont le `result` est la valeur encodée. Le Server enregistre un événement
`SideEffectRecorded` avec le résultat et la séquence de l’effet de bord dans
l’exécution. La valeur compte dans les limites de charge utile comme toute
autre charge utile ; consultez
[Limites structurelles](../constraints/structural-limits.md).

Le callback s’exécute sur le worker, pendant une tâche de workflow. Tant que
le Server n’a pas accepté la complétion de cette tâche, rien n’est enregistré.
Si le worker plante ou si la tâche échoue avant, la tentative suivante
exécute de nouveau le callback et peut obtenir une autre valeur. Une fois
l’événement enregistré, chaque relecture, requête et validateur de mise à jour
le lit et n’exécute jamais le callback.

## Enregistrer un effet de bord {#record-a-side-effect}

Chaque exemple lit la région de paiement du déploiement une seule fois, quand
l’exécution atteint ce point pour la première fois, et la passe à une
activité. Un changement ultérieur de l’environnement ne change pas la région
des exécutions qui l’ont déjà enregistrée.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package checkout

import (
	"os"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Checkout struct {
	OrderID string
	Region  string
}

var Submit = dw.Activity[Checkout, string]("checkout.submit")

func checkout(ctx workflow.Context, input Checkout) (string, error) {
	region, err := workflow.SideEffect(ctx, func() (string, error) {
		return os.Getenv("CHECKOUT_REGION"), nil
	})
	if err != nil {
		return "", err
	}
	input.Region = region
	return workflow.CallActivity(ctx, Submit, input)
}
```

Pour les valeurs aléatoires, `workflow.RandomInt64` et `workflow.RandomUUID`
enregistrent un effet de bord pour vous.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class CheckoutWorkflow
{
    #[Workflow('checkout.run')]
    public function run(WorkflowContext $context, string $orderId): string
    {
        $region = $context->sideEffect(
            static fn (): string => (string) getenv('CHECKOUT_REGION'),
        );

        return $context->activity('checkout.submit', [$orderId, $region]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
import os

from durable_workflow import workflow


@workflow.defn(name="checkout.run")
class Checkout:
    def run(self, ctx, order_id):
        region = yield ctx.side_effect(lambda: os.environ.get("CHECKOUT_REGION", ""))
        return (yield ctx.schedule_activity("checkout.submit", [order_id, region]))
```

Pour les valeurs aléatoires, `ctx.random()`, `ctx.uuid4()` et `ctx.uuid7()`
sont initialisés à partir de l’exécution et ne nécessitent aucun effet de
bord.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("checkout.run", |ctx, input| async move {
        let order_id = input.get(0).cloned().unwrap_or_default();
        let region: String =
            ctx.side_effect(|| std::env::var("CHECKOUT_REGION").unwrap_or_default())?;
        ctx.activity("checkout.submit", json!([order_id, region])).await
    });
}
```

`ctx.uuid_v4()` enregistre un UUID comme effet de bord pour vous.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="checkout.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const submit = defineActivity<[orderId: string, region: string], string>('checkout.submit');

export const checkout = defineWorkflow('checkout.run', async (ctx, orderId: string) => {
  const region = await ctx.sideEffect(() => process.env['CHECKOUT_REGION'] ?? '');
  return await ctx.activity(submit, orderId, region);
});
```

Le callback doit renvoyer sa valeur de manière synchrone.

</TabItem>
</Tabs>

## Quand utiliser plutôt une activité {#when-to-use-an-activity}

Un effet de bord n’a ni politique de relance, ni délai d’expiration, ni
heartbeat, et il occupe la tâche de workflow pendant son exécution. Utilisez
une [activité](../defining-workflows/activities.md) pour tout ce qui peut
échouer ou prend du temps :

| Travail | À utiliser |
| --- | --- |
| Générer un jeton ou un identifiant aléatoire | Un effet de bord, ou l’utilitaire d’aléatoire du SDK |
| Lire une configuration locale au moment de la décision | Un effet de bord |
| Appeler une API externe | Une activité |
| Écrire dans une base de données ou envoyer un message | Une activité |
| Calculer quelque chose de lent ou qui peut lever une exception | Une activité |

## Règles pour les effets de bord {#side-effect-rules}

- **Aucune écriture externe.** Le callback peut s’exécuter plusieurs fois
  avant que son résultat soit enregistré : il ne doit donc rien modifier en
  dehors du workflow.
- **Aucun appel durable.** Ne démarrez ni activités, ni temporisateurs, ni
  workflows enfants, ni attentes dans le callback.
- **De petites valeurs.** Le résultat est stocké dans l’historique et lu à
  chaque relecture.
- **Figé à dessein.** La valeur enregistrée ne change jamais pour cette
  exécution. Pour suivre une valeur qui change au cours de la vie de
  l’exécution, utilisez un signal ou une activité.

[Contraintes des workflows](../constraints/workflow-constraints.md) liste les
utilitaires sûrs à la relecture de chaque SDK pour l’heure, les valeurs
aléatoires et les identifiants.
