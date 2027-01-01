---
sidebar_position: 4
title: Temporisateurs
description: Mettre un workflow en pause sur un temporisateur durable que le Durable Workflow Server enregistre et déclenche, avec les SDK Go, PHP, Python, Rust et TypeScript, et lire un temps de workflow sûr à la relecture.
tags:
  - timers
  - deterministic-time
  - waits
keywords:
  - temporisateurs durables
  - temps déterministe
  - mise en veille de workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Temporisateurs {#timers}

Un temporisateur durable met un workflow en pause pendant une durée donnée. Le
Server conserve l’échéance : l’attente survit donc aux redémarrages des
workers, aux redémarrages du Server et aux déploiements, et aucun worker ne
détient de tâche pendant l’attente. Utilisez un temporisateur pour les délais,
les rappels, les intervalles d’interrogation et les échéances.

## Ce que le Server enregistre {#what-the-server-records}

Quand le code de workflow démarre un temporisateur, le worker renvoie une
commande `start_timer` avec un champ `delay_seconds`. Le Server alors :

- exige que `delay_seconds` soit un nombre entier non négatif, et refuse sinon
  la complétion entière de la tâche de workflow ;
- enregistre un événement `TimerScheduled` avec l’identifiant du
  temporisateur, sa séquence dans l’exécution, le délai et l’échéance
  `fire_at`, qu’il calcule à partir de sa propre horloge au moment où il
  enregistre la commande ;
- une fois `fire_at` dépassé, enregistre `TimerFired` et donne à l’exécution
  une nouvelle tâche de workflow, de sorte que le workflow reprend après le
  temporisateur ;
- enregistre `TimerCancelled` pour un temporisateur encore en attente quand
  l’exécution est annulée, arrêtée de force, expire ou continue sous une
  nouvelle exécution (continue-as-new).

Un délai de zéro est échu immédiatement. Un temporisateur échu devient
éligible au déclenchement ; la disponibilité des workers et l’arriéré
déterminent à quel moment la tâche de workflow suivante s’exécute. Un
temporisateur garantit donc que le workflow ne reprend pas trop tôt, pas qu’il
reprend à un instant précis.

Les temporisateurs sont comptés dans la limite de temporisateurs en attente de
l’exécution, 2 000 par défaut ; consultez
[Limites structurelles](../constraints/structural-limits.md#pending-activities-children-and-timers).
Lors de la relecture, le worker fait correspondre chaque temporisateur à ses
événements enregistrés. Un temporisateur qu’une exécution a déjà démarré garde son
délai quand vous modifiez ce délai dans le code. Un code qui supprime un
temporisateur fait échouer la relecture des exécutions qui l’ont déjà enregistré :
placez donc un tel changement derrière un [marqueur de version](./versioning.md).

## Démarrer un temporisateur {#start-a-timer}

Chaque exemple attend 24 heures, puis appelle l’activité `reminders.send`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reminders

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Reminder struct {
	UserID string
}

var SendReminder = dw.Activity[Reminder, string]("reminders.send")

func remindLater(ctx workflow.Context, input Reminder) (string, error) {
	if err := workflow.Sleep(ctx, 24*time.Hour); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, SendReminder, input)
}
```

`workflow.Sleep` arrondit la durée à la seconde entière supérieure. Renvoyez son
erreur immédiatement : le SDK s’en sert pour suspendre le workflow sur le
temporisateur.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class RemindLaterWorkflow
{
    #[Workflow('reminders.remind-later')]
    public function run(WorkflowContext $context, string $userId): string
    {
        $context->sleep('24 hours');

        return $context->activity('reminders.send', [$userId]);
    }
}
```

`sleep()` prend des secondes sous forme d’`int` ou de `float`, une chaîne
comme `'30 minutes'`, ou un `DateInterval`. Consultez
[Durées dans le SDK PHP](https://php.durable-workflow.com/build/workflows-activities/#durations).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="reminders.remind-later")
class RemindLater:
    def run(self, ctx, user_id):
        yield ctx.sleep(24 * 60 * 60)
        return (yield ctx.schedule_activity("reminders.send", [user_id]))
```

`ctx.sleep(seconds)` prend n’importe quel nombre, même décimal.
`ctx.start_timer(seconds)` est le même appel.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reminders.remind-later", |ctx, input| async move {
        let user_id = input.get(0).cloned().unwrap_or_default();
        ctx.sleep(Duration::from_secs(24 * 60 * 60)).await?;
        ctx.activity("reminders.send", json!([user_id])).await
    });
}
```

`ctx.start_timer(duration)` est le même appel sous un autre nom.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="remind-later.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const sendReminder = defineActivity<[userId: string], string>('reminders.send');

export const remindLater = defineWorkflow('reminders.remind-later', async (ctx, userId: string) => {
  await ctx.sleep(24 * 60 * 60);
  return await ctx.activity(sendReminder, userId);
});
```

`ctx.sleep(seconds)` prend n’importe quel nombre, même décimal.

</TabItem>
</Tabs>

## Résolution des délais {#delay-resolution}

Le Server stocke les délais en secondes entières. Chaque SDK convertit son
type de durée avant d’envoyer la commande :

| SDK | Délai accepté | Conversion |
| --- | --- | --- |
| Go | `time.Duration` | Arrondi à la seconde entière supérieure. Une valeur inférieure à 0 compte comme 0. |
| PHP | `int`, `float`, chaîne de durée, `DateInterval` | Arrondi à la seconde entière supérieure : `0.1` devient `1`. |
| Python | `int`, `float` | Arrondi à la seconde entière supérieure. Une valeur inférieure à 0 compte comme 0. |
| Rust | `std::time::Duration` | Arrondi à la seconde entière supérieure. |
| TypeScript | `number` | Arrondi à la seconde entière supérieure. Une valeur inférieure à 0 compte comme 0. |

Des durées équivalentes enregistrent un historique identique : en PHP,
`'30 minutes'` et `1800` sont rejoués comme le même temporisateur. Les tests
qui ne doivent pas attendre en temps réel peuvent utiliser les outils de test
du SDK ; consultez [Tests](../testing.md).

Pour attendre un signal ou une condition avec une échéance, combinez un
temporisateur avec l’attente ; consultez [Attendre une
condition](./condition-waits.md). Pour mettre en concurrence un temporisateur
avec une activité ou un workflow enfant, consultez
[Concurrence](./concurrency.md).

## Lire le temps du workflow {#reading-deterministic-time}

Le code de workflow ne doit pas lire l’horloge système, car une relecture
effectuée des heures plus tard verrait une autre heure et pourrait prendre une
autre branche. Utilisez l’horloge sûre à la relecture du SDK, qui renvoie les
mêmes valeurs à chaque relecture :

| SDK | Horloge sûre à la relecture |
| --- | --- |
| Go | `ctx.Now()` renvoie le temps de workflow rejoué. |
| PHP | `$context->replayNow()` renvoie le début de l’exécution, puis l’heure enregistrée de la fin de la dernière attente. |
| Python | `ctx.replay_now()` avance comme celle de PHP ; `ctx.now()` reste à l’heure de début de l’exécution. |
| Rust | `ctx.replay_now()` avance comme celle de PHP. |
| TypeScript | `ctx.now()` avance comme celle de PHP. |

Des lectures répétées entre deux étapes durables renvoient la même valeur :
une boucle qui compare le temps du workflow à une échéance se termine donc.
Là où les horloges Python et Rust ne peuvent pas établir une heure, par
exemple juste après un effet de bord, elles lèvent une erreur au lieu de
deviner ; consultez
[Temps de workflow sûr à la relecture](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow).
Dans ces cas, les horloges de PHP et de TypeScript conservent leur dernière valeur ; consultez
[`ctx.now()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#now).

N’utilisez pas le temps du workflow pour ordonner des événements : plusieurs
événements peuvent porter la même heure. Ordonnez-les par la position dans le
[flux du workflow](../polyglot/workflow-streams.md) ou par un compteur local au
workflow.
