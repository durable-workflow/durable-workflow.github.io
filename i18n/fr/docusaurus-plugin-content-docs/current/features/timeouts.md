---
sidebar_position: 19
title: Délais d’expiration
description: Délais d’expiration global et par exécution des workflows, nettoyage déclenché par l’échéance, bail des tâches de workflow et délais d’expiration des activités, tels que le Durable Workflow Server les enregistre et les fait respecter, avec des exemples pour les SDK Go, PHP, Python, Rust et TypeScript.
tags:
  - timeouts
  - deadlines
  - activities
keywords:
  - délai d’expiration global du workflow
  - délai d’expiration d’une exécution de workflow
  - délai d’expiration d’activité
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';
import SdkSupport from '@site/src/components/SdkSupport';

# Délais d’expiration {#timeouts}

Le Server fait respecter trois sortes d’échéance :

- **Les délais d’expiration de workflow** limitent la durée pendant laquelle
  un workflow peut s’exécuter : le workflow entier, ou chaque exécution.
- **Le bail de tâche de workflow** limite la durée pendant laquelle un worker
  peut détenir une tâche de workflow.
- **Les délais d’expiration d’activité** limitent la durée pendant laquelle
  une activité peut attendre, s’exécuter ou rester sans heartbeat.

Chaque échéance est un état durable du Server. Elle tient après la fin du
processus qui l’a fixée, et aucun SDK ni worker ne la fait respecter à la
place du Server.

## Délais d’expiration de workflow {#workflow-timeouts}

Un démarrage peut fixer deux délais d’expiration facultatifs, en secondes
entières :

- **`execution_timeout_seconds`** plafonne le workflow entier, sur toutes ses
  exécutions. Le Server calcule l’échéance globale une seule fois, au
  démarrage, et chaque exécution qui continue sous une nouvelle exécution
  (continue-as-new) la conserve.
- **`run_timeout_seconds`** plafonne une exécution. Le Server calcule une
  nouvelle échéance d’exécution chaque fois qu’une exécution démarre, y
  compris après un continue-as-new.

Le Server accepte chaque délai d’expiration de 1 à 3 153 600 000 secondes et
refuse toute autre valeur avec `422`. Sans délai d’expiration, une exécution
n’a pas d’échéance de ce type, sauf si l’espace de noms fixe
`max_workflow_execution_timeout_seconds` ou
`max_workflow_run_timeout_seconds`. Un maximum d’espace de noms fournit un
délai d’expiration omis et ramène un délai plus grand à ce maximum ; la
réponse de démarrage et l’événement `WorkflowStarted` portent alors
`workflow_timeout_limits` avec les valeurs demandée, maximale et effective.
Modifier l’espace de noms par la suite ne déplace pas les échéances
existantes. Describe affiche les délais d’expiration et les deux échéances.
Les workflows enfants acceptent les deux mêmes délais d’expiration dans leurs
options de démarrage, où le délai d’exécution ne peut pas dépasser le délai
global.

### Fixer les délais d’expiration de workflow au démarrage {#set-workflow-timeouts}

Chaque exemple démarre `orders.await-payment` avec un délai d’expiration
global de 24 heures et un délai d’expiration d’exécution d’une heure.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package orders

import (
	"context"
	"time"

	"go.durable-workflow.com/sdk/client"
)

func StartAwaitPayment(ctx context.Context, sdk *client.Client) error {
	_, err := sdk.StartNamed(ctx, "orders.await-payment", client.StartOptions{
		WorkflowID:       "order-42",
		TaskQueue:        "orders",
		ExecutionTimeout: 24 * time.Hour,
		RunTimeout:       time.Hour,
	}, "order-42")
	return err
}
```

Chaque délai d’expiration est un `time.Duration` en secondes entières ; zéro
le laisse non défini. La `ScheduleAction` d’une planification fixe
`ExecutionTimeout` et `RunTimeout` pour les exécutions qu’elle démarre ;
consultez [Planifications](./schedules.md).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;

function startAwaitPayment(Client $client): void
{
    $client->startWorkflow(
        workflowType: 'orders.await-payment',
        workflowId: 'order-42',
        taskQueue: 'orders',
        input: ['order-42'],
        executionTimeoutSeconds: 86_400,
        runTimeoutSeconds: 3_600,
    );
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client


async def start_await_payment(client: Client) -> None:
    await client.start_workflow(
        workflow_type="orders.await-payment",
        task_queue="orders",
        workflow_id="order-42",
        input=["order-42"],
        execution_timeout_seconds=86_400,
        run_timeout_seconds=3_600,
    )
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Client, Result, WorkflowStartOptions};

pub async fn start_await_payment(client: &Client) -> Result<()> {
    client
        .start_workflow_with_options(
            "orders.await-payment",
            "orders",
            "order-42",
            WorkflowStartOptions::new()
                .execution_timeout_seconds(86_400)
                .run_timeout_seconds(3_600),
            json!(["order-42"]),
        )
        .await?;
    Ok(())
}
```

Passez `0` pour laisser un délai d’expiration non défini. Un
`WorkflowResultOptions::timeout` local empêche seulement l’appelant
d’attendre ; il ne modifie pas l’exécution.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="start-await-payment.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function startAwaitPayment(client: Client): Promise<void> {
  await client.start('orders.await-payment', {
    workflowId: 'order-42',
    taskQueue: 'orders',
    args: ['order-42'],
    executionTimeoutSeconds: 86_400,
    runTimeoutSeconds: 3_600,
  });
}
```

</TabItem>
</Tabs>

### Ce qui se passe quand une échéance est dépassée {#timeout-outcome-and-cleanup}

Quand l’échéance globale ou l’échéance d’exécution est dépassée, le Server
clôt l’exécution en une seule transaction :

- il annule les tâches de workflow ouvertes de l’exécution, ses activités
  ouvertes (avec `ActivityCancelled`) et ses temporisateurs en attente (avec
  `TimerCancelled`) ;
- il enregistre un échec de catégorie `timeout`, passe le statut de
  l’exécution à `failed` avec le motif de clôture `timed_out`, et ajoute un
  événement terminal `WorkflowTimedOut` dont le `timeout_kind` vaut
  `execution_timeout` ou `run_timeout` ;
- il applique la politique de fermeture du parent de chaque enfant ouvert et,
  si l’exécution est elle-même un enfant, enregistre le résultat dans son
  parent, de sorte que l’attente du parent sur cet enfant prend fin.

Le Server ne reprend pas d’abord le code de workflow. Les blocs catch, les
blocs `finally` et les compensations de saga du workflow ne s’exécutent pas
quand le Server fait respecter l’échéance. Annuler l’exécution d’une activité
n’annule pas un effet qu’elle a déjà produit : gardez donc les activités
idempotentes.

Quand un nettoyage doit avoir lieu avant une échéance métier, utilisez un
temporisateur durable plus court ou une attente avec délai dans le code de
workflow, effectuez-y le nettoyage, et laissez le délai d’expiration du
workflow comme ultime filet de sécurité ; consultez [Sagas](./sagas.md).
Prévoyez du temps pour les relances d’activités et la planification des
workers avant ce filet de sécurité. Les clients voient une exécution expirée
comme un résultat en échec ; Rust, par exemple, renvoie
`Error::WorkflowTimedOut` avec le motif `execution_timeout` ou `run_timeout`.

## Nettoyage déclenché par l’échéance {#timeout-cleanup}

Une exécution peut au contraire réserver la dernière partie de son délai
d’expiration au nettoyage en démarrant avec `timeout_cleanup_seconds` (1 à
86 400). Cette marge est prise sur le délai d’expiration existant et n’ajoute
jamais de temps après celui-ci :

- Le démarrage exige un délai d’expiration global ou d’exécution, et la marge
  doit être plus courte que chaque délai d’expiration fixé. Avec
  `execution_timeout_seconds: 3600` et `timeout_cleanup_seconds: 300`, le travail
  dispose de 55 minutes et le nettoyage des 5 dernières. Choisissez nettement
  plus de 60 secondes : certaines versions des SDK
  [peuvent perdre un nettoyage plus court](./cancel-and-terminate.md#cleanup-steps).
- Le Server n’admet le démarrage que si un worker actif sur la file de tâches
  annonce la capacité `timeout_cleanup`. Sinon, il refuse avec
  `422 timeout_cleanup_not_supported` et n’écrit rien.
- Quand un worker constate l’échéance du travail, le Server enregistre
  `WorkflowTimeoutCleanupStarted`, et le workflow reçoit l’interruption
  d’annulation coopérative de son SDK, avec la cause `timeout`, à sa prochaine
  attente durable non résolue. Le code de workflow peut alors exécuter une
  compensation, à l’intérieur d’un bouclier d’annulation.
- L’exécution se clôt toujours comme `failed` avec le motif de clôture
  `timed_out` et un `WorkflowTimedOut` terminal. L’objet `timeout_cleanup` de
  cet événement, et `run.timeout_cleanup` dans describe, enregistrent le
  résultat du nettoyage : `completed`, `failed`, `expired` (le délai
  d’expiration lui-même est passé avant la fin du nettoyage) ou `preempted`
  (une annulation ou un arrêt forcé immédiat l’a interrompu).

`completed` signifie que le code de workflow a retourné ou relancé
l’interruption avant l’échéance de nettoyage. Cela ne prouve pas que le code
de nettoyage s’est exécuté : si l’attente sur laquelle le workflow était
bloqué était déjà résolue, le code peut retourner sans recevoir
l’interruption. Rendez la compensation idempotente et exécutez-la sur chaque
chemin qui peut retourner après l’échéance du travail.

Les workers annoncent `timeout_cleanup` quand l’annulation coopérative est
activée : SDK Go 1.20.0 et versions ultérieures, SDK PHP 3.32.0 et versions
ultérieures, SDK Python 2.24.0 et versions ultérieures, et SDK Rust 4.25.0 et
versions ultérieures. Les workers du SDK TypeScript 0.3.0 et versions
ultérieures qui exécutent des workflows l’annoncent sans activation.
L’admission vérifie seulement qu’au moins un worker actif de la file la prend en charge : mettez donc à jour
chaque worker d’une file avant d’y démarrer des exécutions avec
`timeout_cleanup_seconds`.

Les cinq SDK fixent la marge sur un démarrage, un signal-with-start et un
démarrage d’enfant : <SdkSupport feature="timeout_cleanup_on_start" />. Chacun
vérifie la marge avant l’envoi et signale le refus `422` avec sa propre
erreur :

| SDK | Démarrage et signal-with-start | Enfant | Refus `422` |
| --- | --- | --- | --- |
| Go | `client.StartOptions.TimeoutCleanup` sur `client.Start`, `StartNamed` et `client.SignalWithStart` | `workflow.ChildWorkflowOptions.TimeoutCleanup` | `*client.Error` dont le `Code` vaut `timeout_cleanup_not_supported` |
| PHP | `timeoutCleanupSeconds` sur `startWorkflow()` et `signalWithStart()` | l’option enfant `timeout_cleanup_seconds` | `TimeoutCleanupNotSupported` |
| Python | `timeout_cleanup_seconds=` sur `start_workflow()`, `signal_with_start()` et `prepare_signal_with_start()` | `ctx.start_child_workflow(..., timeout_cleanup_seconds=...)` | `TimeoutCleanupNotSupported`, avec `task_queue` |
| Rust | `WorkflowStartOptions::timeout_cleanup_seconds` | `ChildWorkflowOptions::timeout_cleanup_seconds` | `Error::TimeoutCleanupNotSupported`, avec la file de tâches |
| TypeScript | `timeoutCleanupSeconds` sur `client.start()` et `client.signalWithStart()` | l’option `timeoutCleanupSeconds` de `ctx.child()` | `TimeoutCleanupNotSupportedError`, avec `taskQueue` |

En Go, l’attente du workflow renvoie une `*workflow.CancellationError` dont la
`Cause` est `workflow.CancellationTimeout` :

```go
_, err := sdk.StartNamed(ctx, "orders.await-payment", client.StartOptions{
	WorkflowID:     "order-42",
	TaskQueue:      "orders",
	RunTimeout:     time.Hour,
	TimeoutCleanup: 5 * time.Minute,
}, "order-42")

// In the workflow:
err := workflow.Sleep(ctx, 24*time.Hour)
var cancelled *workflow.CancellationError
if errors.As(err, &cancelled) && cancelled.Cause == workflow.CancellationTimeout {
	_, _ = workflow.CallActivity(ctx, ReleaseHold, orderID)
	return "", err
}
```

Le client Go refuse aussi la marge avec `timeout_cleanup_unavailable` lorsque le
Server n’annonce pas `timeout_cleanup` ; consultez [Options de
démarrage](https://go.durable-workflow.com/sdk/client/#StartOptions) dans la
documentation Go. Consultez [Nettoyage à l’expiration et budget
d’historique](https://php.durable-workflow.com/build/failures-retries/#reserve-cleanup-time-before-a-timeout) pour PHP.
En TypeScript, l’attente du workflow est rejetée avec une `CancelledError` dont
la `cancellationCause` vaut `'timeout'` ; consultez [`timeoutCleanupSeconds`](https://typescript.durable-workflow.com/api/sdk/client/StartWorkflowOptions/#timeoutcleanupseconds) dans la référence de l’API TypeScript.

## Bail de tâche de workflow {#workflow-task-lease}

Une tâche de workflow correspond à un tour de worker : le worker rejoue
l’historique et renvoie des commandes. Ce n’est pas le workflow entier, et
attendre un temporisateur, une activité ou un signal ne détient aucune tâche
de workflow. Le Server accorde le bail de chaque tâche de workflow à un seul
worker pendant `DW_WORKFLOW_TASK_TIMEOUT` secondes, 60 par défaut ; consultez
la [référence de configuration du Server](../polyglot/server-config-reference.md).

### Heartbeats de tâche de workflow {#workflow-task-heartbeats}

Un worker renouvelle une longue tâche de workflow avec
`POST /api/worker/workflow-tasks/{task_id}/heartbeat`. Le Server vérifie la
tâche, la tentative et le détenteur du bail avant de renouveler, et un
renouvellement ne déplace jamais l’échéance d’une exécution, l’échéance
globale ni celle d’une activité. Les heartbeats d’enregistrement de worker
maintiennent à jour l’enregistrement d’un worker mais ne renouvellent pas les
baux de tâches, et un heartbeat d’activité ne rapporte que la progression de
l’activité. Gardez le code de workflow court : placez les E/S lentes et les
calculs dans des activités.

### Expiration du bail {#workflow-task-lease-expiry}

Quand un bail expire avant que le worker ne termine la tâche, la passe de
réparation du Server efface la réclamation et propose de nouveau la tâche,
afin qu’un autre worker puisse rejouer l’historique et continuer. La
complétion de l’ancien worker est refusée dès que sa réclamation a disparu.
L’expiration n’arrête pas l’ancien processus, ne rouvre pas une exécution
close, n’ajoute pas de relances métier et ne réinitialise aucune échéance.

## Délais d’expiration d’activité {#activity-timeouts}

Chaque commande `schedule_activity` peut porter quatre délais d’expiration, en
secondes entières d’au moins 1. Le Server les enregistre avec l’activité et
les fait respecter lui-même :

| Délai d’expiration | Limite | À l’expiration |
| --- | --- | --- |
| Schedule-to-start | Le temps entre la planification, ou la mise à disposition d’une relance, et la réclamation de la tentative par un worker. | Relance tant qu’il reste des tentatives. |
| Start-to-close | Une tentative, de la réclamation au résultat. Chaque tentative reçoit une nouvelle échéance. | Relance tant qu’il reste des tentatives. |
| Schedule-to-close | L’activité entière, sur toutes les tentatives. Fixé une fois, jamais réinitialisé. | Toujours terminal, même s’il reste des tentatives. |
| Heartbeat | L’intervalle maximal entre deux heartbeats d’une tentative en cours. | Relance tant qu’il reste des tentatives. |

Une activité a [une seule tentative par défaut](../defining-workflows/activities.md#options) :
sans politique de relance, la première expiration est donc définitive.

Pour un même appel, le délai heartbeat ne peut pas dépasser le délai
start-to-close, et ni le délai start-to-close ni le délai schedule-to-start ne
peuvent dépasser le délai schedule-to-close ; sinon, le Server refuse la
complétion. À partir de Native Server 3.35.0, une activité qui ne fixe aucun
des délais start-to-close, schedule-to-close et heartbeat reçoit une
[échéance par défaut d’une heure](../defining-workflows/activities.md#options).

Quand une échéance est dépassée, le Server clôt la tentative. Il planifie une
relance selon la politique de relance enregistrée de l’activité, ou enregistre
un événement terminal `ActivityTimedOut` avec `timeout_kind` valant
`schedule_to_start`, `start_to_close`, `schedule_to_close` ou `heartbeat`,
enregistre un échec de catégorie `timeout`, et réveille le workflow. Clore une
tentative n’arrête pas le code de l’activité : le worker l’apprend à son
prochain heartbeat, et un code qui n’envoie jamais de heartbeat s’exécute
jusqu’à ce qu’il retourne.

### Délai d’expiration schedule-to-start {#schedule-to-start-timeout}

Utilisez-le pour détecter qu’aucun worker ne sert la file de l’activité. Une
relance reçoit une nouvelle fenêtre schedule-to-start mesurée à partir du
moment où la relance devient disponible.

### Délai d’expiration start-to-close {#start-to-close-timeout}

Fixez-le un peu au-dessus de la durée maximale que devrait prendre une
tentative. Une tentative lente échoue alors et est relancée au lieu de
bloquer l’activité indéfiniment.

### Délai d’expiration schedule-to-close {#schedule-to-close-timeout}

Utilisez-le pour borner le coût total d’une activité instable, quelle que soit
sa politique de relance.

### Délai d’expiration heartbeat {#heartbeat-timeout}

La première échéance de heartbeat commence quand le Server accorde le bail de
la tentative. Chaque heartbeat accepté fixe l’échéance suivante à l’heure où
le Server l’enregistre plus le délai ; il ne s’ajoute pas à l’échéance
précédente. Envoyez les heartbeats bien à l’intérieur de la fenêtre, pour
tenir compte de l’acheminement, des pauses et de la latence des requêtes. Un
heartbeat provenant d’une tentative expirée ou remplacée est refusé et ne
reprend pas le bail. Consultez [Heartbeats](./heartbeats.md).

### Fixer les délais d’expiration d’activité {#set-activity-timeouts}

Chaque exemple appelle `reports.build` avec les quatre délais d’expiration et
trois tentatives.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Report struct {
	ID string
}

var BuildReport = dw.Activity[Report, string]("reports.build")

func buildReport(ctx workflow.Context, input Report) (string, error) {
	return workflow.CallActivityWithOptions(ctx, BuildReport, input, workflow.ActivityOptions{
		ScheduleToStartTimeout: 30 * time.Second,
		StartToCloseTimeout:    5 * time.Minute,
		ScheduleToCloseTimeout: 10 * time.Minute,
		HeartbeatTimeout:       15 * time.Second,
		RetryPolicy:            &workflow.ActivityRetryPolicy{MaxAttempts: 3},
	})
}
```

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class BuildReportWorkflow
{
    #[Workflow('reports.build-report')]
    public function run(WorkflowContext $context, string $reportId): string
    {
        return $context->activity('reports.build', [$reportId], [
            'schedule_to_start_timeout' => 30,
            'start_to_close_timeout' => '5 minutes',
            'schedule_to_close_timeout' => '10 minutes',
            'heartbeat_timeout' => 15,
            'retry_policy' => ['max_attempts' => 3],
        ]);
    }
}
```

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import ActivityRetryPolicy, workflow


@workflow.defn(name="reports.build-report")
class BuildReport:
    def run(self, ctx, report_id):
        return (yield ctx.schedule_activity(
            "reports.build",
            [report_id],
            schedule_to_start_timeout=30,
            start_to_close_timeout=300,
            schedule_to_close_timeout=600,
            heartbeat_timeout=15,
            retry_policy=ActivityRetryPolicy(max_attempts=3),
        ))
```

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, ActivityOptions, ActivityRetryPolicy, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reports.build-report", |ctx, input| async move {
        let report_id = input.get(0).cloned().unwrap_or_default();
        let options = ActivityOptions::new()
            .schedule_to_start_timeout(Duration::from_secs(30))
            .start_to_close_timeout(Duration::from_secs(300))
            .schedule_to_close_timeout(Duration::from_secs(600))
            .heartbeat_timeout(Duration::from_secs(15))
            .retry_policy(ActivityRetryPolicy::new(3));
        ctx.activity_with_options("reports.build", options, json!([report_id])).await
    });
}
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="build-report.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const build = defineActivity<[reportId: string], string>('reports.build', {
  scheduleToStartTimeout: 30,
  startToCloseTimeout: 300,
  scheduleToCloseTimeout: 600,
  heartbeatTimeout: 15,
  retryPolicy: { maxAttempts: 3 },
});

export const buildReport = defineWorkflow('reports.build-report', async (ctx, reportId: string) => {
  return await ctx.activity(build, reportId);
});
```

</TabItem>
</Tabs>

[Options d’activité dans les SDK](../defining-workflows/activities.md#options) met en
correspondance chaque option, ses unités et son champ côté Server. Les limites
de charge utile, d’historique et de travail en attente relèvent d’un contrat
distinct ; consultez [Limites structurelles](../constraints/structural-limits.md).
