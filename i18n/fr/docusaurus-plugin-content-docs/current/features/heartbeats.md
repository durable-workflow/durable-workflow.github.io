---
sidebar_position: 8
title: Heartbeats
description: Signaler qu’une tentative d’activité de longue durée est toujours en vie, renouveler son bail, enregistrer sa progression et apprendre une annulation, avec les règles de heartbeat du Durable Workflow Server et les SDK Go, PHP, Python, Rust et TypeScript.
tags:
  - activities
  - heartbeats
  - timeouts
keywords:
  - heartbeat d’activité
  - délai d’expiration heartbeat
  - progression d’activité
  - bail d’activité
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Heartbeats {#heartbeats}

Un heartbeat est un appel qu’une activité en cours effectue pour signaler au
Server que sa tentative est toujours en vie. Il renouvelle le bail de la
tentative, réinitialise le délai d’expiration heartbeat, enregistre une
progression facultative, et indique si la tentative doit s’arrêter. Envoyez
des heartbeats depuis toute activité qui dure plus de quelques secondes, et
donnez-lui un délai d’expiration heartbeat, afin qu’un worker planté ou bloqué
soit détecté rapidement plutôt qu’à la fin d’un long délai start-to-close. La
tentative est alors consommée : définissez donc une
[politique de relance](../defining-workflows/activities.md#options) si un
autre worker doit prendre le relais.

## Ce que le Server enregistre {#what-the-server-records}

Un worker d’activité envoie un heartbeat avec
`POST /api/worker/activity-tasks/{task_id}/heartbeat`. Le corps transporte la
barrière de tentative de la réclamation (`lease_owner` et
`activity_attempt_id`), plus `registration_token` quand l’enregistrement du
worker en a renvoyé un, ainsi que les champs de progression facultatifs décrits
[plus bas](#progress-snapshots). Le Server refuse tout autre champ avec
`422 unsupported_request_field`.

Pour un heartbeat provenant de la tentative qui détient actuellement
l’activité, le Server, en une seule transaction :

- fixe l’heure du dernier heartbeat de la tentative ;
- renouvelle le bail de la tentative et celui de sa tâche pour la durée du
  délai d’expiration des tâches d’activité, 300 secondes par défaut
  (`DW_ACTIVITY_TASK_TIMEOUT`). Pendant que l’exécution effectue son nettoyage
  après une demande d’annulation, chaque renouvellement dure au plus
  10 secondes et ne dépasse jamais l’échéance de nettoyage ;
- déplace l’échéance de heartbeat à l’heure à laquelle il enregistre le
  heartbeat, plus le `heartbeat_timeout` de l’activité ;
- enregistre un événement `ActivityHeartbeatRecorded` avec la tentative,
  l’heure du heartbeat, la nouvelle expiration du bail et la progression ;
- répond avec `can_continue: true`, `cancel_requested: false`,
  `heartbeat_recorded: true`, `lease_expires_at` et `last_heartbeat_at`.

Un heartbeat ne déplace jamais l’échéance start-to-close ni l’échéance
schedule-to-close : une tentative ne peut donc pas s’exécuter plus longtemps
en envoyant des heartbeats. Chaque heartbeat accepté ajoute un événement à
l’historique de l’exécution : envoyez donc les heartbeats à une cadence fixe
plutôt que dans une boucle serrée.

Quand la tentative ne peut pas continuer, le Server n’enregistre rien et
répond avec `can_continue: false` et une `reason`. `cancel_requested` vaut
`true` quand l’activité doit s’arrêter à cause d’une annulation, par exemple
avec la raison `run_cancelled`, `run_terminated`, `activity_cancelled` ou
`task_cancelled`. Une exécution clôturée, une tentative clôturée ou remplacée
et un bail expiré donnent des raisons comme `run_closed`, `attempt_closed`,
`stale_attempt` et `lease_expired`. Un heartbeat provenant d’un détenteur de
bail qui ne détient plus la tentative est refusé avec `409`, par exemple
`lease_owner_mismatch` ou `stale_attempt`. Un heartbeat tardif ne récupère
jamais un bail expiré.

## Envoyer des heartbeats {#send-heartbeats}

Chaque exemple importe une liste de fragments, envoie un heartbeat après
chaque fragment avec la progression atteinte, et s’arrête quand le Server
indique que la tentative ne peut pas continuer.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package imports

import (
	"context"

	"go.durable-workflow.com/sdk/worker"
)

type ImportInput struct {
	Chunks []string
}

func storeChunk(ctx context.Context, chunk string) error {
	// Write the chunk to the destination, idempotently.
	return nil
}

func importChunks(ctx context.Context, input ImportInput) (int, error) {
	total := float64(len(input.Chunks))
	for index, chunk := range input.Chunks {
		if err := storeChunk(ctx, chunk); err != nil {
			return 0, err
		}
		done := float64(index + 1)
		if err := worker.RecordActivityHeartbeat(ctx, worker.ActivityProgress{
			Message: "importing",
			Current: &done,
			Total:   &total,
			Unit:    "chunks",
		}); err != nil {
			return 0, err
		}
	}
	return len(input.Chunks), nil
}
```

`worker.RecordActivityHeartbeat` attend la réponse du Server. Quand le Server
annule la tentative, le contexte de l’activité prend fin et
`context.Cause(ctx)` vaut `worker.ErrActivityCancelled` ; passez `ctx` aux
appels qu’effectue l’activité pour qu’ils s’arrêtent aussi. Consultez
[les activités en Go](https://go.durable-workflow.com/sdk/worker/#RecordActivityHeartbeat).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Worker\ActivityContext;

final class ImportActivities
{
    #[Activity('imports.import-chunks')]
    public function importChunks(ActivityContext $context, array $chunks): int
    {
        foreach ($chunks as $index => $chunk) {
            $this->storeChunk($chunk);
            $context->heartbeat(['chunks_done' => $index + 1, 'chunks_total' => count($chunks)]);
        }

        return count($chunks);
    }

    private function storeChunk(string $chunk): void
    {
        // Write the chunk to the destination, idempotently.
    }
}
```

`heartbeat()` envoie son tableau comme `details` de la progression. Il lève
`ActivityCancelled` quand le Server répond que la tentative doit s’arrêter ;
laissez l’exception se propager. Consultez
[les heartbeats d’activité en PHP](https://php.durable-workflow.com/build/failures-retries/#heartbeat-long-attempts).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import activity


async def store_chunk(chunk):
    """Write the chunk to the destination, idempotently."""


@activity.defn(name="imports.import-chunks")
async def import_chunks(chunks):
    ctx = activity.context()
    for index, chunk in enumerate(chunks):
        await store_chunk(chunk)
        await ctx.heartbeat({"chunks_done": index + 1, "chunks_total": len(chunks)})
    return len(chunks)
```

`heartbeat()` envoie son dictionnaire comme `details` de la progression. Il
lève `ActivityCancelled` en cas d’annulation et `ActivityWorkerLost` quand la
tentative a perdu son autorité ; laissez les deux se propager. Une activité
synchrone utilise `ctx.heartbeat_sync()`. Consultez
[les requêtes de heartbeat en Python](https://python.durable-workflow.com/guides/activities/#long-activities).

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityError, Value, Worker};

async fn store_chunk(_chunk: &Value) -> durable_workflow::Result<()> {
    // Write the chunk to the destination, idempotently.
    Ok(())
}

pub fn register(worker: &mut Worker) {
    worker.register_activity("imports.import-chunks", |ctx, input| async move {
        let chunks = input.get(0).and_then(Value::as_array).cloned().unwrap_or_default();
        for (index, chunk) in chunks.iter().enumerate() {
            store_chunk(chunk).await?;
            let response = ctx
                .heartbeat(json!({"chunks_done": index + 1, "chunks_total": chunks.len()}))
                .await?;
            if response.should_stop() {
                return Err(ActivityError::new("ImportStopped", "the Server stopped this attempt").into());
            }
        }
        Ok(json!(chunks.len()))
    });
}
```

`heartbeat()` envoie sa valeur comme `details` de la progression et renvoie la
réponse du Server. `should_stop()` est vrai quand la réponse contient
`cancel_requested` ou `can_continue: false`. Consultez
[les heartbeats d’activité en Rust](https://rust.durable-workflow.com/durable_workflow/guide/activities/index.html#go-on-where-the-last-attempt-stopped).

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="import-chunks.ts"
import { defineActivity } from '@durable-workflow/sdk/workflow';
import { implementActivity } from '@durable-workflow/sdk/worker';

export const importChunks = defineActivity<[chunks: string[]], number>('imports.import-chunks', {
  startToCloseTimeout: 3_600,
  heartbeatTimeout: 30,
  retryPolicy: { maxAttempts: 5, backoffSeconds: [1, 5, 30] },
});

async function storeChunk(chunk: string, signal: AbortSignal): Promise<void> {
  // Write the chunk to the destination, idempotently, and stop when signal aborts.
  signal.throwIfAborted();
}

export const importChunksActivity = implementActivity(importChunks, async (ctx, chunks) => {
  for (const [index, chunk] of chunks.entries()) {
    await storeChunk(chunk, ctx.signal);
    await ctx.heartbeat({ message: 'importing', current: index + 1, total: chunks.length, unit: 'chunks' });
    ctx.signal.throwIfAborted();
  }
  return chunks.length;
});
```

Quand le Server répond que la tentative doit s’arrêter, `ctx.signal` est
interrompu avec une raison `ActivityStopped`. Consultez
[`ctx.heartbeat()`](https://typescript.durable-workflow.com/api/sdk/worker/ActivityContext/#heartbeat).

</TabItem>
</Tabs>

## Choisir une cadence {#heartbeat-cadence-and-receipts}

La première échéance de heartbeat commence quand le Server accorde le bail de
la tentative, avant que le worker ne reçoive la tâche et avant que le code de
l’activité ne s’exécute. Chaque heartbeat accepté fixe l’échéance suivante à
l’heure à laquelle le Server l’a enregistré, plus `heartbeat_timeout`. L’envoi
de la requête ou la réception de sa réponse n’ouvre pas de nouvelle fenêtre :
la latence des requêtes, les relances de transport et les pauses du worker
consomment toutes la fenêtre. Si aucun heartbeat n’arrive à temps, le Server
fait expirer la tentative avec le type `heartbeat` et la relance selon la
politique de relance de l’activité ; consultez
[Délai d’expiration heartbeat](./timeouts.md#heartbeat-timeout).

Choisissez une cadence bien à l’intérieur du délai d’expiration et bornez le
travail entre deux heartbeats. Avec un délai d’expiration de 30 secondes, un
heartbeat toutes les 10 secondes peut convenir si chaque portion de travail,
plus la requête et ses relances, tient dans le temps restant. Mesurez ces
délais et gardez une marge. Il n’existe ni heartbeat de progression
automatique ni regroupement : l’activité envoie elle-même chaque heartbeat.
Les heartbeats d’enregistrement de worker et les heartbeats de tâche de
workflow ne maintiennent pas une activité en vie.

Une activité apprend une annulation par la réponse à un heartbeat : une
activité qui n’envoie jamais de heartbeat s’exécute donc jusqu’à son retour,
et le Server refuse ensuite son résultat tardif. Un appel bloquant unique a
besoin d’un auxiliaire qui envoie des heartbeats pendant son exécution ;
donnez à l’appel sa propre échéance et arrêtez l’auxiliaire au retour de
l’appel. Les workers Python peuvent suivre la
[recette du thread auxiliaire](https://python.durable-workflow.com/guides/activities/#one-long-blocking-call).

## Instantanés de progression {#progress-snapshots}

Un heartbeat peut transporter un instantané de progression au niveau supérieur
de son corps. Le Server vérifie chaque champ qu’il reçoit :

| Champ | Type |
| --- | --- |
| `message` | Chaîne |
| `current` | Nombre fini |
| `total` | Nombre fini |
| `unit` | Chaîne |
| `details` | Objet ou tableau JSON |

Toute autre valeur est refusée avec `422 invalid_heartbeat_progress`. Le
Server stocke l’instantané sur `ActivityHeartbeatRecorded` sous `progress`, et
Waterline ainsi que les exports d’historique affichent le plus récent pour
l’activité et sa tentative.

Le `worker.ActivityProgress` du SDK Go et les options de heartbeat du SDK
TypeScript fixent les cinq champs. Les SDK PHP, Python et Rust envoient ce que
vous passez à `heartbeat()` comme `details`. Gardez les instantanés petits et
destinés à des personnes, comme `2 of 5 chunks` ; un heartbeat n’est pas un
flux de journaux.

## Reprendre à partir du dernier heartbeat {#acknowledged-checkpoint}

Une tentative relancée peut continuer là où la précédente s’est arrêtée.
Quand un worker déclare la capacité `activity_heartbeat_resume`, le Server
inclut `last_heartbeat_details` et `last_heartbeat_at` dans la réclamation de
chaque tentative de relance : les `details` du heartbeat le plus récent
enregistré par une tentative antérieure de la même activité.

| SDK | Lire le dernier heartbeat lors d’une relance |
| --- | --- |
| Go | `worker.LastActivityHeartbeat(ctx)`, qui renvoie nil sans heartbeat enregistré, et `worker.ErrActivityHeartbeatResumeUnavailable` là où la réclamation ne peut pas en transporter, par exemple dans une activité locale |
| PHP | `$context->lastHeartbeatCheckpoint()`, qui renvoie `null` sans heartbeat enregistré |
| Python | `ctx.last_heartbeat_checkpoint()`, qui renvoie `None` sans heartbeat enregistré |
| Rust | `ctx.last_heartbeat_checkpoint()`, qui renvoie `Ok(None)` sans heartbeat enregistré |
| TypeScript | `ctx.lastHeartbeatCheckpoint()`, qui renvoie `null` sans heartbeat enregistré et lève `ActivityHeartbeatResumeUnavailable` là où la réclamation ne peut pas en transporter, par exemple dans une activité locale |

Un heartbeat dont le worker n’a jamais reçu la réponse peut avoir été
enregistré ou non : reprenez donc à partir de ce qu’indique la réclamation,
pas de ce que la tentative précédente croyait avoir envoyé. Les détails du
heartbeat n’enregistrent que la progression propre de l’activité : une
opération externe a son propre point de validation, donc réutilisez une clé
d’idempotence stable et vérifiez le reçu du fournisseur avant de la répéter.
Quand une opération externe exige une possession exclusive, faites en sorte
que le fournisseur refuse les jetons de barrière (fencing tokens) périmés.
Consultez
[les relances d’activité et l’idempotence](../constraints/execution-guarantees.md#activity-execution-is-at-least-once).
