---
sidebar_position: 14
title: Continuer dans une nouvelle exécution
description: Clôturer une exécution de workflow de longue durée et démarrer une nouvelle exécution du même workflow avec de nouveaux arguments, ce que le Durable Workflow Server transmet, et comment surveiller le budget d’historique, dans les SDK Go, PHP, Python, Rust et TypeScript.
tags:
  - continue-as-new
  - history
  - message-streams
  - workflows
keywords:
  - continuer dans une nouvelle exécution
  - workflow de longue durée
  - taille de l’historique d’un workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Continuer dans une nouvelle exécution {#continue-as-new}

Chaque activité, temporisateur, signal et mise à jour ajoute des événements à
l’historique d’une exécution, et un worker rejoue tout l’historique à chaque
tâche de workflow. Un workflow qui boucle pendant des semaines, ou qui traite
un flux de messages illimité, doit donc terminer son exécution de temps en
temps et continuer dans une nouvelle exécution avec un historique vierge.
Continue-as-new le fait en une seule étape atomique : l’identifiant de
workflow reste le même, l’exécution courante se clôture, et une nouvelle
exécution démarre avec les arguments que vous passez.

## Ce que le Server enregistre {#what-the-server-records}

Le worker renvoie une commande `continue_as_new` comme dernière commande d’une
tâche de workflow. Le Server la refuse avec
`409 continue_as_new_run_not_current` si l’exécution n’est plus l’exécution
courante du workflow. Sinon, en une seule transaction, il :

- clôture l’exécution courante avec le statut `completed` et la raison de
  clôture `continued`, et enregistre `WorkflowContinuedAsNew` avec
  l’identifiant de la nouvelle exécution ;
- démarre l’exécution suivante avec le numéro d’exécution suivant, en
  enregistrant `WorkflowStarted` avec `continued_from_run_id`. La commande
  peut désigner un autre type de workflow ou une autre file de tâches ; sinon,
  la nouvelle exécution conserve les deux. Sans arguments, la nouvelle
  exécution réutilise les arguments de sa devancière ;
- transmet le mémo et les attributs de recherche, y compris les mises à jour
  faites pendant l’exécution, la clé métier, les étiquettes de visibilité,
  l’échéance d’exécution du workflow et, pour une exécution démarrée par une
  planification, l’enregistrement de déclenchement de la planification.
  L’échéance de l’exécution repart de `run_timeout_seconds` ;
- déplace vers la nouvelle exécution, dans leur ordre de réception, les
  signaux arrivés mais pas encore appliqués et les mises à jour acceptées mais
  pas appliquées. Les curseurs des [flux de messages](./message-streams.md)
  sont déplacés aussi, pour que la nouvelle exécution sache quels messages ont
  été consommés ;
- confie les workflows enfants ouverts à la nouvelle exécution, qui les
  supervise ; consultez
  [Continue-as-new et enfants ouverts](./child-workflows.md#continue-as-new-and-open-children) ;
- annule les activités ouvertes et les temporisateurs en attente de
  l’exécution qui se clôture, et clôture les mises à jour qu’elle a
  appliquées sans jamais les terminer.

Chaque exécution conserve son propre historique.
`GET /api/workflows/{workflowId}` suit l’exécution courante, et les listes
d’exécutions montrent toute la chaîne.

## Continuer dans une nouvelle exécution {#using-continue-as-new}

Chaque exemple synchronise un flux une page à la fois. Après 100 pages, il
continue dans une nouvelle exécution avec le curseur courant, si bien
qu’aucun historique d’exécution ne dépasse quelques centaines d’événements.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package feeds

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Feed struct {
	Cursor string
}

var FetchPage = dw.Activity[Feed, Feed]("feeds.fetch-page")

func syncFeed(ctx workflow.Context, feed Feed) (string, error) {
	for range 100 {
		next, err := workflow.CallActivity(ctx, FetchPage, feed)
		if err != nil {
			return "", err
		}
		if next.Cursor == "" {
			return "done", nil
		}
		feed = next
	}
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

Renvoyez l’erreur de `workflow.ContinueAsNew`. Pour changer le type, la file
ou le build de l’exécution suivante, renvoyez `workflow.ContinueAsNewWithOptions`
avec un `workflow.ContinueAsNewOptions{WorkflowType, TaskQueue, TargetBuild}`.
Les champs vides conservent le type et la file de l’exécution courante.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class SyncFeedWorkflow
{
    #[Workflow('feeds.sync')]
    public function run(WorkflowContext $context, string $cursor = ''): string
    {
        for ($page = 0; $page < 100; $page++) {
            $cursor = $context->activity('feeds.fetch-page', [$cursor]);

            if ($cursor === '') {
                return 'done';
            }
        }

        $context->continueAsNew([$cursor]);
    }
}
```

`continueAsNew()` ne retourne jamais. Ses arguments nommés `workflowType`,
`taskQueue` et `targetBuild` remplacent le type, la file et le build de
l’exécution suivante.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="feeds.sync")
class SyncFeed:
    def run(self, ctx, cursor=""):
        for _ in range(100):
            cursor = yield ctx.schedule_activity("feeds.fetch-page", [cursor])
            if cursor == "":
                return "done"
        return ctx.continue_as_new(cursor)
```

Renvoyez la commande ou produisez-la avec yield. Les arguments nommés
`workflow_type`, `task_queue` et `target_build` remplacent le type, la file et
le build de l’exécution suivante.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Value, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("feeds.sync", |ctx, input| async move {
        let mut cursor = input.get(0).and_then(Value::as_str).unwrap_or("").to_owned();
        for _ in 0..100 {
            let next = ctx.activity("feeds.fetch-page", json!([cursor])).await?;
            cursor = next.as_str().unwrap_or("").to_owned();
            if cursor.is_empty() {
                return Ok(json!("done"));
            }
        }
        ctx.continue_as_new(json!([cursor]))
    });
}
```

Renvoyez le résultat de `ctx.continue_as_new()`. Utilisez
`continue_as_new_with_options()` pour changer le type ou la file, et
`continue_as_new_with_target()` pour sélectionner le build.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="sync-feed.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const fetchPage = defineActivity<[cursor: string], string>('feeds.fetch-page');

export const syncFeed = defineWorkflow('feeds.sync', async (ctx, start: string = '') => {
  let cursor = start;
  for (let page = 0; page < 100; page++) {
    cursor = await ctx.activity(fetchPage, cursor);
    if (cursor === '') {
      return 'done';
    }
  }
  return ctx.continueAsNew([cursor]);
});
```

Le second argument accepte `workflowType`, `taskQueue` et `targetBuild`.

</TabItem>
</Tabs>

Passez à l’exécution suivante tout ce dont elle a besoin en arguments : une
exécution continuée démarre avec un historique vide et sans état local.
Gardez les arguments petits ; un état volumineux a sa place dans votre propre
stockage, avec sa clé dans les arguments.

## Poursuivre sur un build promu {#continue-on-a-promoted-build}

Par défaut, une exécution continuée conserve l’épinglage de build de sa
devancière. À une frontière continue-as-new, un workflow peut demander à
passer au build promu pour son namespace, sa file et son type, afin qu’une
chaîne de longue durée adopte le nouveau code sans y rejouer l’ancien
historique. Le worker et le Server doivent négocier la capacité
`continue_as_new_target_build` sur le protocole des workers 1.21.

| SDK | Cibler le build promu |
| --- | --- |
| Go | `return "", workflow.ContinueAsNewWithOptions(ctx, workflow.ContinueAsNewOptions{TargetBuild: workflow.ContinueAsNewTargetBuildPromoted}, feed)` |
| PHP | `$context->continueAsNew([$cursor], targetBuild: ContinueAsNewTargetBuild::Promoted)` |
| Python | `return ctx.continue_as_new(cursor, target_build="promoted")` |
| Rust | `ctx.continue_as_new_with_target(ContinueAsNewOptions::new(), ContinueAsNewTarget::Promoted, json!([cursor]))` |
| TypeScript | `return ctx.continueAsNew([cursor], { targetBuild: 'promoted' });` |

Le build promu doit accepter les arguments que vous passez. Si aucun build promu ne sert le type, le Server
refuse la commande, l’exécution courante reste ouverte, et le worker signale `promoted_build_unavailable` par
le chemin de relance de la tâche de workflow. Consultez [Workflows qui ne se terminent
jamais](../polyglot/worker-build-id-rollout.md#move-a-chain-at-its-next-continuation).

## Budget d’historique {#history-budget}

Une exécution s’arrête à 10 000 événements d’historique. Quand une tâche de
workflow commence avec davantage, le Server refuse toute nouvelle étape, et
aussi de terminer normalement ou de continuer comme nouvelle exécution.
L’exécution reste alors ouverte jusqu’à ce que vous l’annuliez ou
l’arrêtiez avec `terminate`, et aucun nettoyage n’a lieu. Un historique volumineux rend aussi chaque tâche de workflow plus
lente à charger et à rejouer.

Le détail d’une exécution indique `history_event_count`,
`history_size_bytes`, `history_fan_out` et `history_budget_pressure`. La
pression passe à `approaching` à 4 000 événements, 4 Mio d’historique ou un
fan-out de 160, et continue-as-new est recommandé à 5 000 événements, 5 Mio
ou un fan-out de 200, selon le premier seuil atteint. Waterline signale les
exécutions sous pression.

La recommandation du Server n’est qu’une information : l’exécution ne continue comme
nouvelle que si votre code de workflow le fait. Faites comme dans les exemples : comptez dans le code de workflow et
continuez après un nombre fixe, choisi pour qu’une exécution reste bien en dessous
de 10 000 événements.

**Un workflow qui traite beaucoup de messages devrait continuer comme nouvelle
exécution après environ 500 messages.** Chaque message ajoute plusieurs
événements :

| Ce que le workflow fait pour chaque message | Événements |
| --- | --- |
| Attendre un signal | 4 à 5 |
| Lire dans un flux de messages | 5 à 6 |
| Attendre, avec une condition et une limite de temps, qu’un gestionnaire de signal ait été exécuté | 7 |
| Attendre, avec une condition et une limite de temps, qu’un gestionnaire d’update ait été exécuté | 8 |
| Appeler en plus une activité | 3 de plus |

Les messages que le workflow n’a pas encore lus vont à la nouvelle exécution.

Le SDK Rust expose aussi les chiffres du Server pour la tâche de workflow
courante : `ctx.history_budget()` renvoie le nombre d’événements, la taille,
la pression et un indicateur `continue_as_new_recommended`. Ces chiffres
décrivent tout l’historique au moment de la tâche ; lors de la relecture, une
étape antérieure voit donc le total ultérieur. Ne les lisez qu’à un point où
la décision ne peut pas changer à la relecture, par exemple une seule fois au
début de l’exécution.

Les SDK Go, PHP, Python et TypeScript enregistrent plutôt la lecture. Chacun
renvoie les mêmes chiffres pour la tâche courante, les enregistre dans
l’historique comme effet de bord `durable-workflow.history-budget` et renvoie
la valeur enregistrée à chaque relecture. Une boucle peut vérifier le
nombre d’événements à chaque itération et continuer quand même au même point lors
de la relecture. Chaque appel enregistre un événement, et une relecture qui
trouve un effet de bord différent à l’endroit où une lecture a été enregistrée
échoue pour cause de non-déterminisme.

| SDK | Lire le budget | Continuer quand |
| --- | --- | --- |
| Go | `budget, err := workflow.GetHistoryBudget(ctx)` | `budget.EventCount >= 5000` |
| PHP | `$context->historyBudget()` | `eventCount >= 5000` |
| Python | `budget = yield ctx.history_budget()` | `budget.event_count >= 5000` |
| TypeScript | `const budget = await ctx.historyBudget();` | `budget.eventCount >= 5000` |

En Go :

```go
budget, err := workflow.GetHistoryBudget(ctx)
if err != nil {
	return "", err
}
if budget.EventCount >= 5000 {
	return "", workflow.ContinueAsNew(ctx, feed)
}
```

Le `workflow.HistoryBudget` contient l’`EventCount`, la `SizeBytes` et le
`FanOut` de l’historique au début de la tâche de workflow, sa `Pressure`
(`workflow.HistoryBudgetOK`, `workflow.HistoryBudgetApproaching` ou
`workflow.HistoryBudgetContinueAsNew`), les `PressureDimensions` qui la
justifient et `ContinueAsNewRecommended`. Un effet de bord enregistré qui
n’est pas une lecture fait échouer la relecture Go avec
`history_budget_record_mismatch`.

Le `HistoryBudget` TypeScript contient les mêmes chiffres sous les noms
`eventCount`, `sizeBytes`, `fanOut`, `pressure` (`'ok'`, `'approaching'` ou
`'continue_as_new_recommended'`), `pressureDimensions` et
`continueAsNewRecommended`. Un effet de bord enregistré qui n’est pas une
lecture du budget à cette position fait échouer la relecture pour cause de
non-déterminisme.

## Flux de messages et enfants ouverts {#message-streams-and-children}

Pour les boucles d’assistant ou de saisie humaine de longue durée, un
[flux de messages](./message-streams.md) conserve les messages non consommés
à travers continue-as-new : ils passent à la nouvelle exécution avec le
curseur, et les messages consommés restent dans l’exécution clôturée sous
forme d’historique. Les enfants ouverts continuent de s’exécuter sous la
nouvelle exécution, et la dernière exécution de la chaîne applique leur
politique de clôture du parent.
