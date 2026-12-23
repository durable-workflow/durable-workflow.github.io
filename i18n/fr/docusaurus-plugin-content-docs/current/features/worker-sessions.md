---
sidebar_position: 24
title: Sessions de worker
description: Exécuter une série d’activités sur un même worker qui détient un bail de session, pour la mémoire GPU, des fichiers locaux ou un autre état local au processus, avec les règles de bail, d’admission et de perte du détenteur que le Durable Workflow Server fait respecter, dans les SDK Go, PHP, Python, Rust et TypeScript.
tags:
  - activities
  - workers
  - affinity
  - operations
keywords:
  - sessions de worker
  - affinité des activités
  - workers GPU
  - workers avec système de fichiers local
  - sessions du protocole des workers
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Sessions de worker {#worker-sessions}

Une session de worker exécute une série d’activités sur un même worker.
Utilisez-en une lorsque plusieurs étapes d’activité partagent quelque chose
que détient un seul processus : un modèle chargé en mémoire GPU, des fichiers
téléchargés sur un disque local ou une connexion ouverte vers un appareil. Le
Server confie la session à un seul worker à la fois et ne propose les
activités de la session qu’à ce worker tant que son bail tient.

Une session ne rend pas la mémoire du processus durable. Si le worker qui la
détient est perdu, un autre worker peut reprendre la session, et il doit
reconstruire ce que détenait le worker perdu.

## Ce que le Server enregistre et fait respecter {#what-the-server-records-and-enforces}

Un workflow nomme une session sur chaque activité qui doit s’y exécuter. La
commande `schedule_activity` transporte un objet `worker_session`, et le
Server l’enregistre avec les options de l’activité :

| Champ | Valeur par défaut | Limite |
| --- | --- | --- |
| `session_id` | Obligatoire | Non vide ; unique dans l’espace de noms. |
| `queue` | La file de tâches de l’activité | Doit correspondre à la file de l’activité quand les deux sont définies. |
| `requirements` | Aucune | Chaînes de capacité, comme `gpu:nvidia-l4` ou `fs:documents`. |
| `lease_seconds` | 120 | Au plus 86 400. |
| `ttl_seconds` | 1 800 | Au plus 2 592 000 (30 jours). |
| `max_concurrent_activities` | 1 | Au plus 1 000. |
| `create_if_missing` | `true` | |
| `allow_reacquire_after_failure` | `true` | |

Le Server ne propose l’activité d’une session qu’à un worker qui :

- utilise le protocole de worker `1.8` ou ultérieur ;
- a enregistré la capacité `worker_sessions` et l’a marquée comme prise en
  charge dans son manifeste de capacités ;
- interroge la file de tâches de la session ;
- liste chacune des exigences de la session dans les `capabilities` de son
  enregistrement ;
- détient la session, ou peut la créer ou la reprendre.

Le routage par file passe en premier : une session ne déplace donc jamais une
activité vers une autre file. Chaque enregistrement de worker plafonne aussi
le nombre de sessions qu’il détient simultanément avec
`max_concurrent_worker_sessions`.

### Détenir une session {#holding-a-session}

Au plus un worker détient un bail de session à un instant donné. Le Server
accorde le bail à un worker quand l’une de ces conditions est vraie :

- aucune session portant cet ID n’existe et `create_if_missing` vaut true. La
  première activité admise la crée ;
- le worker la détient déjà ;
- le bail de la session a expiré ou son détenteur a été perdu, et
  `allow_reacquire_after_failure` vaut true.

Un worker peut aussi créer lui-même la session avant d’interroger le Server,
avec `POST /api/worker/sessions`. Le Server refuse cette requête avec
`worker_not_registered` pour un worker qui ne s’est pas enregistré, et avec
`session_queue_mismatch` quand la file de la session n’est pas celle du
worker.

Le bail de session ne remplace pas le bail propre de l’activité. Chaque
tentative conserve son propre ID de tentative, son bail, ses heartbeats, ses
délais d’expiration et son résultat, et un résultat tardif d’une tentative
supplantée est refusé comme pour toute activité.

### Cycle de vie {#lifecycle}

| Événement | Effet |
| --- | --- |
| Une activité de la session envoie un heartbeat | Renouvelle le bail de session et le bail de la tentative. |
| `POST /api/worker/sessions/{sessionId}/heartbeat` | Renouvelle le bail de session sans activité. |
| `DELETE /api/worker/sessions/{sessionId}` | Ferme la session. |
| Le bail n’est pas renouvelé à temps | La session devient `expired`. |
| L’enregistrement du détenteur devient obsolète ou disparaît | La session devient `orphaned`. |
| Le TTL absolu est dépassé | La session se termine avec `ttl_expired`. |

Fermer une session et atteindre son TTL mettent fin à cet ID de session
définitivement : une activité ultérieure de cette session ne démarre jamais,
et se termine à son délai d’expiration schedule-to-start ou
schedule-to-close. Donnez aux activités de session l’un de ces délais
d’expiration, et utilisez un nouvel ID de session pour un nouveau travail.
Une session expirée ou orpheline peut être reprise quand
`allow_reacquire_after_failure` vaut true. Le nouveau détenteur conserve le
TTL d’origine de la session ; renouveler un bail ne le prolonge jamais.

Le Server vérifie le bail et le TTL d’une session quand il lit la session ; un
statut change donc à la lecture suivante une fois l’échéance passée, pas
exactement à l’échéance.

Quand le Server ne peut pas confier une session à un worker, il répond avec
l’une de ces raisons :

| Raison | Signification |
| --- | --- |
| `worker_sessions_unavailable` | Le worker utilise un protocole antérieur à `1.8`. |
| `session_requirements_not_met` | Les capacités du worker ne couvrent pas les exigences de la session. |
| `session_owned_by_another_worker` | Un autre worker détient un bail actif. |
| `session_missing` | Aucune session n’existe et `create_if_missing` vaut false. |
| `session_closed` | La session a été fermée et ne peut pas être rouverte. |
| `session_reacquire_disallowed` | Le détenteur a été perdu et `allow_reacquire_after_failure` vaut false. |
| `session_activity_limit_exceeded` | La session exécute déjà `max_concurrent_activities` tentatives. |
| `worker_session_limit_exceeded` | Le worker détient déjà `max_concurrent_worker_sessions` sessions. |
| `session_not_found`, `session_not_active`, `session_owner_mismatch` | Un heartbeat nomme une session absente, une session inactive ou une session qu’un autre worker détient. |

### Annulation et arrêt {#cancellation-and-shutdown}

L’annulation du workflow atteint une activité d’une session par la réponse à
son heartbeat, comme pour toute activité ; détenir une session ne permet
jamais à une activité de l’ignorer. Un worker doit fermer les sessions qu’il
détient avant de s’arrêter. Les activités encore en cours se terminent,
échouent, sont annulées ou expirent selon leurs propres baux de tentative.

## Exécuter des activités dans une session {#run-activities-in-a-session}

Chaque exemple télécharge un document et le convertit sur le même worker. Le
workflow utilise une session par exécution ; une nouvelle exécution ne
réutilise donc jamais un ID de session qu’une exécution précédente a fermé.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package documents

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/worker"
	"go.durable-workflow.com/sdk/workflow"
)

type Job struct {
	ID  string
	URL string
}

var (
	Download = dw.Activity[Job, string]("documents.download")
	Convert  = dw.Activity[string, string]("documents.convert")
)

func convertDocument(ctx workflow.Context, job Job) (string, error) {
	options := workflow.ActivityOptions{
		StartToCloseTimeout:    time.Minute,
		ScheduleToStartTimeout: 5 * time.Minute,
		WorkerSession: &workflow.WorkerSessionOptions{
			ID:           "documents:" + job.ID,
			Requirements: []string{"fs:documents"},
		},
	}
	path, err := workflow.CallActivityWithOptions(ctx, Download, job, options)
	if err != nil {
		return "", err
	}
	return workflow.CallActivityWithOptions(ctx, Convert, path, options)
}

func newWorker(registry *worker.Registry) *worker.Worker {
	return worker.New(registry, worker.Config{
		TaskQueue:           "documents",
		WorkerSessions:      true,
		SessionCapabilities: []string{"fs:documents"},
	})
}
```

Nécessite Native 3.62.0 ou une version ultérieure. Définissez `WorkerSessions`
sur le worker d’activité et sur le worker de workflow. Une activité peut fermer
sa session avec `worker.CloseWorkerSession(ctx)`, et une activité en cours dont
la session est perdue s’arrête avec une cause qui correspond à
`worker.ErrWorkerSessionLost`. Consultez [Sessions de
worker](https://go.durable-workflow.com/sdk/worker/#CloseWorkerSession) dans la
documentation Go.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkerSessionOptions;
use DurableWorkflow\Worker\WorkflowContext;

final class ConvertDocumentWorkflow
{
    #[Workflow('documents.convert-document')]
    public function run(WorkflowContext $context, string $jobId, string $url): string
    {
        $session = new WorkerSessionOptions(sessionId: 'documents:'.$jobId);
        $options = [
            'start_to_close_timeout' => 60,
            'schedule_to_start_timeout' => 300,
            'worker_session' => $session->toWire(),
        ];

        $path = $context->activity('documents.download', [$jobId, $url], $options);

        return $context->activity('documents.convert', [$path], $options);
    }
}
```

Tous les workers PHP prennent en charge les sessions de worker. Un workflow
transmet le tableau `toWire()` de la session comme option `worker_session` de
l’activité. `Worker::workerSession($options)` renvoie un handle doté de
`create()`, `renew()` et `close($reason)` pour les appels explicites de cycle
de vie.

À partir du SDK PHP 3.63.0, un worker PHP liste avec `sessionCapabilities` les
exigences qu’il peut satisfaire, par exemple
`new Worker($client, 'documents', sessionCapabilities: ['gpu:nvidia-l4'])`. Il
peut alors détenir les sessions dont toutes les `requirements` figurent dans
cette liste. `maxConcurrentWorkerSessions` plafonne les sessions qu’il détient
simultanément, et vaut 10 par défaut. Les workers PHP antérieurs n’enregistrent
aucune capacité d’exigence ; ils ne détiennent donc que des sessions sans
`requirements`. Les ponts Laravel et Symfony lisent
`worker.session_capabilities` et `worker.max_concurrent_worker_sessions`.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Worker, WorkerSessionOptions, workflow


@workflow.defn(name="documents.convert-document")
class ConvertDocument:
    def run(self, ctx, job_id, url):
        session = WorkerSessionOptions(
            session_id="documents:" + job_id,
            requirements=("fs:documents",),
        )
        options = dict(
            worker_session=session,
            start_to_close_timeout=60,
            schedule_to_start_timeout=300,
        )
        path = yield ctx.schedule_activity("documents.download", [job_id, url], **options)
        return (yield ctx.schedule_activity("documents.convert", [path], **options))


def build_worker(client, activities):
    return Worker(
        client,
        task_queue="documents",
        workflows=[ConvertDocument],
        activities=activities,
        capabilities=["fs:documents"],
    )
```

Tous les workers Python prennent en charge les sessions de worker ;
`capabilities` liste les exigences que le worker satisfait et
`max_concurrent_worker_sessions` plafonne les sessions qu’il détient (10 par
défaut). `worker.worker_session(options)` renvoie un handle doté de
`create()`, `renew()` et `close(reason)`. Consultez
[Sessions de worker](https://python.durable-workflow.com/guides/activities/#keep-activities-on-one-worker) dans la documentation du
SDK Python pour une recette qui reconstruit la ressource locale après la
perte du détenteur.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{Worker, WorkerSessionOptions, json};

pub fn configure(worker: Worker) -> Worker {
    let mut worker = worker.worker_sessions(true).capabilities(["fs:documents"]);
    worker.register_workflow("documents.convert-document", |ctx, input| async move {
        let job_id = input.get(0).and_then(|value| value.as_str()).unwrap_or_default().to_owned();
        let session = WorkerSessionOptions::new(format!("documents:{job_id}"))
            .requirements(["fs:documents"]);
        let path = ctx
            .activity("documents.download", input.clone())
            .in_worker_session(session.clone())
            .await?;
        ctx.activity("documents.convert", json!([path]))
            .in_worker_session(session)
            .await
    });
    worker
}
```

Le worker s’y inscrit avec `Worker::worker_sessions(true)` et liste les
exigences qu’il satisfait avec `capabilities(...)`. À l’intérieur d’une
activité, `ctx.worker_session()` renvoie le handle de la session. Les activités
locales ne peuvent pas utiliser le routage par session. Consultez [Sessions de
worker](https://rust.durable-workflow.com/durable_workflow/struct.WorkerSessionOptions.html)
dans la documentation Rust.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="documents.ts"
import { type ActivityImplementation, Worker } from '@durable-workflow/sdk/worker';
import { defineActivity, defineWorkflow, withActivityOptions } from '@durable-workflow/sdk/workflow';

export const download = defineActivity<[jobId: string, url: string], string>('documents.download');
export const convert = defineActivity<[path: string], string>('documents.convert');

export const convertDocument = defineWorkflow('documents.convert-document', async (ctx, jobId: string, url: string) => {
  const options = {
    startToCloseTimeout: 60,
    scheduleToStartTimeout: 300,
    workerSession: { id: `documents:${jobId}`, requirements: ['fs:documents'] },
  };
  const path = await ctx.activity(withActivityOptions(download, options), jobId, url);
  return ctx.activity(withActivityOptions(convert, options), path);
});

export function buildWorker(activities: ActivityImplementation<readonly never[], unknown>[]): Worker {
  return new Worker({
    endpoint: 'http://localhost:8080',
    token: process.env.DW_WORKER_TOKEN,
    taskQueue: 'documents',
    workflows: [convertDocument],
    activities,
    workerSessions: { capabilities: ['fs:documents'] },
  });
}
```

Le worker s’y inscrit avec
`workerSessions` : `capabilities` liste les exigences qu’il satisfait, et
`maxConcurrentSessions` plafonne les sessions qu’il détient (10 par défaut).
Un worker qui ne fait qu’exécuter le workflow a besoin de
`workerSessions: true`. À l’intérieur d’une activité,
`ctx.closeWorkerSession(reason)` ferme la session. Les activités locales ne
peuvent pas utiliser le routage par session. Consultez
[`WorkerSessionOptions`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkerSessionOptions/) dans la référence de l’API TypeScript.

</TabItem>
</Tabs>

## Reconstruire l’état après la perte du détenteur {#rebuild-state-after-holder-loss}

Quand le détenteur disparaît au milieu de la séquence, les activités en cours
se comportent comme toutes les autres : leurs baux expirent, le Server planifie
une autre tentative si leur
[politique de relance](../defining-workflows/activities.md#options) le
permet et les fait échouer sinon, et les résultats tardifs sont refusés. Les résultats déjà validés sont rejoués sans
exécuter à nouveau l’activité. Un nouveau détenteur reprend ensuite la
session et exécute les activités restantes.

Écrivez les activités de session de sorte que chacune puisse reconstruire la
ressource locale à partir d’une entrée durable, comme l’ID de la tâche ou une
URL, lorsqu’elle est absente. Utilisez des clés d’idempotence pour les effets
externes qu’une tentative interrompue a pu commencer.

## Inspecter les sessions {#inspect-sessions}

`GET /api/worker-sessions` liste les sessions de l’espace de noms avec leur
statut (`active`, `closed`, `expired`, `failed` ou `orphaned`), leur
détenteur, leur file, leurs exigences, leurs échéances de bail et de TTL et
leur raison d’échec, et `GET /api/worker-sessions/{sessionId}` en décrit une.
Le Server annonce le contrat des sessions dans `GET /api/cluster/info` sous
`worker_protocol.server_capabilities.worker_sessions`, et le publie sous la
forme de
[`worker-sessions-runtime.schema.json`](/platform-protocol-specs/worker-sessions-runtime.schema.json).

## Prise en charge par SDK {#support-by-sdk}

<SdkSupport features="worker_sessions" />

Un worker PHP a besoin du SDK 3.63.0 ou d’une version ultérieure pour détenir
des sessions qui ont des `requirements`.

## Choisir une session de worker {#choose-a-worker-session}

Préférez des activités ordinaires quand les étapes sont indépendantes, et une
seule activité plus grande quand toute l’opération constitue un seul effet de
bord atomique. N’utilisez une session que lorsque plusieurs étapes d’activité
doivent partager une ressource locale au worker et que le workflow peut se
permettre de la reconstruire après la perte d’un worker. Consultez [Quelle sorte
d’activité](../defining-workflows/activities.md#choosing-a-primitive) pour les
autres sortes.
