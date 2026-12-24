---
sidebar_position: 20
title: Planifications
description: Démarrer des exécutions de workflow selon une planification cron ou par intervalle que le Durable Workflow Server stocke et déclenche, avec politiques de chevauchement, décalage aléatoire, rattrapage et origine de planification, depuis les SDK Go, PHP, Python, Rust et TypeScript et la CLI dw.
tags:
  - schedules
  - cron
  - workflows
keywords:
  - planification de workflow
  - workflow cron
  - rattrapage de planification
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Planifications {#schedules}

Une planification démarre une exécution de workflow selon un calendrier
récurrent. C’est un objet durable et nommé dans un namespace : le Server le
stocke, calcule sa prochaine échéance et démarre lui-même chaque exécution.
Aucun worker ni démon cron n’a besoin de rester actif pour qu’une
planification se déclenche, mais un worker doit interroger la file de tâches
de l’action pour que les exécutions démarrées progressent.

## Ce que le Server enregistre {#what-the-server-records}

`POST /api/schedules` crée une planification à partir de :

- une **spécification** : une ou plusieurs `cron_expressions`, un ou
  plusieurs `intervals`, ou les deux, plus un `timezone` IANA pour les
  expressions cron. Une spécification sans aucun des deux est refusée avec
  `422 invalid_schedule_spec`, et une expression cron invalide avec
  `422 invalid_cron_expression` ;
- une **action** : le `workflow_type` à démarrer, sa `task_queue`, son
  `input`, et des valeurs facultatives `execution_timeout_seconds` et
  `run_timeout_seconds` (au moins 1) pour chaque exécution qu’elle démarre ;
- des réglages facultatifs : un `schedule_id` d’au plus 128 caractères (le
  Server en génère un si vous l’omettez), une `overlap_policy` (`skip` par
  défaut), `jitter_seconds` de 0 à 3 600, `max_runs`, un `memo` copié sur
  chaque exécution démarrée, une `note` d’au plus 1 000 caractères, et
  `paused`.

Une seconde planification avec le même identifiant dans le namespace est
refusée avec `409 schedule_already_exists`, et un identifiant inconnu renvoie
`404 schedule_not_found`. Les `search_attributes` sont vérifiés par rapport aux attributs de recherche
enregistrés dans le namespace, comme au démarrage d'un workflow, et copiés sur
chaque exécution que la planification démarre. Une modification avec
`search_attributes` les remplace pour les exécutions suivantes, et une valeur
vide les efface. Une `query` de la liste des planifications peut filtrer sur
eux.

Chaque changement de cycle de vie est enregistré dans le flux d’audit propre
à la planification, et chaque exécution démarrée par une planification
enregistre un événement `ScheduleTriggered` ; consultez
[Historique](#history-event-types).

## Créer une planification {#creating-a-schedule}

Chaque exemple crée `nightly-report`, qui démarre `reports.daily` sur la file
`reports` à 02:00, heure de New York, saute une nuit si l’exécution
précédente est encore ouverte, et étale le démarrage sur cinq minutes.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Report struct {
	Kind string
}

var DailyReport = dw.Workflow[Report, string]("reports.daily")

func createNightlyReport(ctx context.Context, c *client.Client) error {
	action, err := client.ScheduleWorkflow(DailyReport, "reports", Report{Kind: "nightly"})
	if err != nil {
		return err
	}
	_, err = c.CreateSchedule(ctx, client.ScheduleOptions{
		ID: "nightly-report",
		Spec: client.ScheduleSpec{
			CronExpressions: []string{"0 2 * * *"},
			Timezone:        "America/New_York",
		},
		Action:        action,
		OverlapPolicy: client.ScheduleOverlapSkip,
		Jitter:        5 * time.Minute,
	})
	return err
}
```

`c.Schedule(id)` renvoie un handle pour une planification existante, avec
`Describe`, `Update`, `Pause`, `Resume`, `Trigger`, `Backfill`, `History` et
`Delete`.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Model\ScheduleAction;
use DurableWorkflow\Model\ScheduleSpec;

function createNightlyReport(Client $client): void
{
    $client->createSchedule(
        spec: new ScheduleSpec(
            cronExpressions: ['0 2 * * *'],
            timezone: 'America/New_York',
        ),
        action: new ScheduleAction(
            workflowType: 'reports.daily',
            taskQueue: 'reports',
            input: ['nightly'],
        ),
        scheduleId: 'nightly-report',
        overlapPolicy: 'skip',
        jitterSeconds: 300,
    );
}
```

`createSchedule()` renvoie un `ScheduleHandle` ;
`$client->scheduleHandle($id)` en renvoie un pour une planification
existante.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, ScheduleAction, ScheduleSpec


async def create_nightly_report(client: Client) -> None:
    await client.create_schedule(
        schedule_id="nightly-report",
        spec=ScheduleSpec(cron_expressions=["0 2 * * *"], timezone="America/New_York"),
        action=ScheduleAction(
            workflow_type="reports.daily",
            task_queue="reports",
            input=["nightly"],
        ),
        overlap_policy="skip",
        jitter_seconds=300,
    )
```

`client.get_schedule_handle(schedule_id)` renvoie un handle pour une
planification existante.

</TabItem>
<TabItem value="rust" label="Rust">

`Client::create_schedule` crée une planification et renvoie un
`ScheduleHandle`, qui la décrit, la met à jour, la suspend, la reprend, la
déclenche, la rattrape, lit son historique et la supprime.
`Client::schedule_handle` cible une planification existante et
`Client::list_schedules` les parcourt page par page ; consultez le [SDK
Rust](https://rust.durable-workflow.com/).

```rust
use durable_workflow::{
    Client, ScheduleAction, ScheduleOptions, ScheduleOverlapPolicy, ScheduleSpec,
};

let schedule = client
    .create_schedule(
        ScheduleOptions::new(
            ScheduleSpec::new().cron("0 2 * * *").timezone("America/New_York"),
            ScheduleAction::new("reports.daily", serde_json::json!([]))?
                .task_queue("reports"),
        )
        .schedule_id("nightly-report")
        .overlap_policy(ScheduleOverlapPolicy::Skip)
        .jitter_seconds(300),
    )
    .await?;
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="create-nightly-report.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function createNightlyReport(client: Client): Promise<void> {
  await client.createSchedule({
    scheduleId: 'nightly-report',
    spec: { cronExpressions: ['0 2 * * *'], timezone: 'America/New_York' },
    action: { workflow: 'reports.daily', taskQueue: 'reports', args: ['nightly'] },
    overlapPolicy: 'skip',
    jitterSeconds: 300,
  });
}
```

`client.scheduleHandle(id)` renvoie un handle pour une planification
existante. Son `history()` parcourt l’historique d’audit de la planification,
y compris après la suppression de celle-ci.

</TabItem>
</Tabs>

La CLI `dw` gère les mêmes planifications avec `dw schedule:create`, `list`,
`describe`, `update`, `pause`, `resume`, `trigger`, `backfill` et `delete` ;
consultez la [référence de la CLI](../polyglot/cli-reference.md).

## Spécifications {#specs}

### Expressions cron et fuseaux horaires {#time-zones-and-daylight-saving-time}

Les expressions cron sélectionnent des heures locales dans le `timezone` de
la planification. Les changements d’heure suivent ces règles :

- Quand le champ des heures sélectionne des heures précises, une heure locale
  qui se répète lors du recul des horloges se déclenche une seule fois, à sa
  première occurrence. À New York, `30 1 * * *` se déclenche ce jour-là à
  01:30 EDT.
- Une heure locale sautée lors de l’avance des horloges se déclenche une
  seule fois, décalée de la taille du saut. À New York, `30 2 * * *` se
  déclenche ce jour-là à 03:30.
- Un champ des heures qui sélectionne toutes les heures, comme `*`, `*/1`,
  `0-23` ou `@hourly`, conserve un comportement en temps écoulé pendant
  l’heure répétée ; `*/15 * * * *` continue donc de se déclencher toutes les
  15 minutes réelles.

Utilisez `UTC` pour éviter les changements d’heure locaux, ou un intervalle
quand une durée écoulée fixe compte davantage que l’heure locale.

### Intervalles {#interval-based-schedules}

Un intervalle se déclenche à chaque durée fixe, aligné sur l’epoch Unix plus
un décalage facultatif. Le Server stocke les deux sous forme de durées
ISO 8601, comme `PT30M` ou `P1D`. Un intervalle horaire avec un décalage de
cinq minutes se déclenche à `:05` de chaque heure.

| SDK | Intervalle |
| --- | --- |
| Go | `client.ScheduleInterval{Every: time.Hour, Offset: 5 * time.Minute}` |
| PHP | `['every' => 'PT1H', 'offset' => 'PT5M']` |
| Python | `{"every": "PT1H", "offset": "PT5M"}` |
| TypeScript | `{ everySeconds: 3600, offsetSeconds: 300 }` |
| CLI | `--interval=PT1H` |

Une spécification qui contient plusieurs expressions cron et intervalles se
déclenche à la plus proche échéance à venir parmi tous.

## Politiques de chevauchement {#overlap-policies}

Quand une planification se déclenche alors que la dernière exécution qu’elle
a démarrée est encore ouverte, la politique de chevauchement décide de ce qui
se passe :

| Politique | Comportement |
| --- | --- |
| `skip` | Ne démarre pas d’exécution ; enregistre le saut. Valeur par défaut. |
| `buffer_one` | Retient un démarrage jusqu’à la clôture de l’exécution ouverte ; les déclenchements suivants sont sautés avec `buffer_full`. |
| `buffer_all` | Retient chaque démarrage et les exécute l’un après l’autre, à mesure que chaque exécution se clôture. |
| `cancel_other` | Annule l’exécution ouverte, la laisse faire son nettoyage, puis démarre la nouvelle. |
| `terminate_other` | Arrête de force l’exécution ouverte, puis démarre la nouvelle. |
| `allow_all` | Démarre la nouvelle exécution dans tous les cas. |

Avec `cancel_other`, le démarrage attend la clôture de l’exécution ouverte, 10 minutes
au plus. Si la planification se déclenche de nouveau entre-temps, le démarrage le plus
récent remplace celui qui attendait, lequel est enregistré comme ignoré.
`terminate_other` clôture immédiatement l’exécution ouverte. Consultez
[Annuler un workflow](./cancel-and-terminate.md).
Le client Go nomme les politiques `client.ScheduleOverlapSkip`,
`ScheduleOverlapBufferOne`, etc. ; les autres clients acceptent les chaînes.

## Gérer une planification {#managing-schedules}

| Opération | Route | Effet |
| --- | --- | --- |
| Décrire | `GET /api/schedules/{id}` | Spécification, action, politiques, statut, prochaine échéance, actions récentes et compteurs. |
| Lister | `GET /api/schedules` | Filtre par `status`, `workflow_type` et `query`, 50 par page par défaut, 200 au plus. |
| Modifier | `PUT /api/schedules/{id}` | Remplace les champs que vous envoyez. Les exécutions déjà démarrées conservent leurs réglages. |
| Suspendre | `POST /api/schedules/{id}/pause` | Arrête les déclenchements, avec une note facultative. |
| Reprendre | `POST /api/schedules/{id}/resume` | Calcule la prochaine échéance à partir de maintenant. Les déclenchements manqués pendant la suspension ne s’exécutent pas ; rattrapez-les si nécessaire. |
| Déclencher | `POST /api/schedules/{id}/trigger` | Déclenche une fois maintenant, avec une politique de chevauchement facultative pour ce déclenchement. |
| Rattraper | `POST /api/schedules/{id}/backfill` | Déclenche chaque occurrence entre une heure de début et une heure de fin. |
| Historique | `GET /api/schedules/{id}/history` | Le flux d’audit de la planification. |
| Supprimer | `DELETE /api/schedules/{id}` | Arrête la planification. Les exécutions qu’elle a démarrées continuent. |

## Quand une planification se déclenche {#triggering-schedules}

### Politique des échéances manquées {#missed-fire-policy}

Le déclenchement en direct applique **un déclenchement, puis reprise**. Si le
Server était arrêté, ou ne suivait pas le rythme, pendant une ou plusieurs
échéances, le passage suivant démarre une exécution pour l’échéance en
retard, enregistre cette échéance comme son `occurrence_time`, et calcule la
prochaine échéance à partir de l’heure courante. Les occurrences
intermédiaires sont sautées. Utilisez le [rattrapage](#backfill) quand chaque
occurrence manquée doit s’exécuter.

### Taille des passages et rafales {#pass-size-and-bursts}

Chaque processus du Server exécute une boucle de maintenance : il attend
250 ms, puis vide jusqu’à 100 démarrages en tampon et démarre jusqu’à
100 planifications échues, la plus ancienne `next_fire_at` d’abord. La taille
du lot est fixe. Les passages de planification sont sérialisés entre les
nœuds du Server ; ajouter des nœuds n’augmente donc pas le débit. Une rafale
de `N` planifications échues au même moment se déclenche en
`ceil(N / 100)` passages, dans l’ordre des échéances.

Un démarrage que le Server refuse est enregistré comme un échec, et la
planification passe à son occurrence suivante. Une planification dont la
spécification ne peut pas être évaluée reste échue et est retentée à chaque
passage. Mettez en place des alertes sur les métriques d’opérateur
`schedules.missed`, `schedules.oldest_overdue_at` et
`schedules.max_overdue_ms`, ainsi que sur les hausses de
`schedules.failures_total`.

### Décalage aléatoire {#jitter}

Les planifications qui partagent une expression cron se déclenchent toutes au
même instant. Définissez `jitter_seconds` pour retarder chaque déclenchement
d’une durée aléatoire comprise entre 0 et ce nombre de secondes. Le délai est
tiré de nouveau à chaque calcul de la prochaine échéance : après un
déclenchement, une reprise ou une modification. Le rattrapage ignore le
décalage aléatoire et utilise les heures d’occurrence exactes.

### Nombre maximal d’exécutions {#max-runs}

Avec `max_runs`, la planification décompte ses démarrages restants. Après le
dernier, le Server supprime la planification et enregistre `ScheduleDeleted`
avec la raison `max_runs_exhausted`.

### Sauts {#skip-tracking}

Un déclenchement qui ne démarre aucune exécution enregistre
`ScheduleTriggerSkipped` avec une raison : `overlap_policy_skip`,
`buffer_full`, `status_not_triggerable` (la planification est suspendue ou
supprimée), `remaining_actions_exhausted` ou `already_fired_occurrence`
(l’exécution de cette occurrence a déjà démarré). La description indique le
nombre de sauts et la raison du dernier saut.

## Rattrapage {#backfill}

Le rattrapage démarre une exécution pour chaque occurrence de la
spécification dans une fenêtre passée, par exemple après une suspension, une
panne ou une création tardive. Chaque occurrence utilise son heure exacte,
sans décalage aléatoire. La politique de chevauchement s’applique à chaque
occurrence, sauf que `buffer_one` et `buffer_all` se comportent comme
`allow_all`, car un rattrapage doit démarrer chaque occurrence plutôt que la
mettre en file. Vous pouvez passer une politique pour l’ensemble du
rattrapage. Une fenêtre de plus de 10 000 occurrences est refusée avec
`422 backfill_range_too_large`, et un rattrapage s’arrête quand `max_runs`
est épuisé.

| SDK | Rattrapage |
| --- | --- |
| Go | `handle.Backfill(ctx, start, end, client.ScheduleOverlapAllowAll)` |
| PHP | `$handle->backfill('2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z')` |
| Python | `await handle.backfill(start_time="2026-11-01T00:00:00Z", end_time="2026-11-04T00:00:00Z")` |
| TypeScript | `await handle.backfill(start, end)` avec des valeurs `Date` |
| CLI | `dw schedule:backfill nightly-report --start-time=... --end-time=...` |

## Identifiants d’exécution {#run-ids}

Une exécution démarrée pour une occurrence, par un déclenchement en direct,
un rattrapage ou un démarrage en tampon, reçoit un identifiant de workflow
déterministe :

```text
schedule.ns:{namespace hash}:{schedule ID length}:{schedule ID}:backfill:{occurrence}
```

- `{namespace hash}` correspond aux 32 premiers caractères hexadécimaux du
  SHA-256 du namespace.
- `{schedule ID length}` est la longueur en octets de l’identifiant de la
  planification.
- `{occurrence}` est l’heure de l’occurrence en secondes Unix. Le suffixe
  indique `backfill` pour chaque occurrence, pas seulement pour les
  rattrapages.
- Si l’identifiant complet dépassait 191 caractères, ou si l’identifiant de
  la planification contient un caractère hors de `[A-Za-z0-9._:-]`, la partie
  `{schedule ID length}:{schedule ID}` devient
  `h:{SHA-256 of the schedule ID}`.

Par exemple, la planification `nightly` du namespace `default` qui se
déclenche le 2026-11-18 à 09:00 UTC démarre
`schedule.ns:37a8eec1ce19687d132fe29051dca629:7:nightly:backfill:1794992400`.
Comme l’identifiant est dérivé de l’occurrence, une même occurrence ne
démarre jamais deux fois. Un déclenchement manuel n’a pas d’occurrence et
reçoit un identifiant généré.

## Lire l’occurrence dans le code de workflow {#reading-the-occurrence}

Une planification passe la même entrée à chaque exécution. Pour savoir quelle
occurrence une exécution représente, lisez l’origine de planification dans le
code de workflow. Elle provient de l’événement `ScheduleTriggered` propre à
l’exécution ; elle est donc identique à chaque relecture et ne dérive pas
avec le décalage aléatoire, les retards du Server ou les démarrages en
tampon. Son heure d’occurrence est vide pour un déclenchement manuel, et
l’origine est vide pour une exécution qu’aucune planification n’a démarrée.

| SDK | Origine de planification |
| --- | --- |
| Go | `origin, ok := workflow.ScheduleOriginOf(ctx)`, avec `ScheduleID`, `OccurrenceTime` et `TriggerNumber` |
| PHP | `$context->scheduleOrigin()` renvoie un `ScheduleOrigin` avec `scheduleId`, `occurrenceTime` et `triggerNumber`, ou `null` |
| Python | `ctx.schedule_origin` a `schedule_id`, `occurrence_time` et `trigger_number`, ou vaut `None` |
| Rust | `ctx.schedule_origin()?` renvoie `Option<ScheduleOrigin>` avec `schedule_id`, `occurrence_time` et `trigger_number` |
| TypeScript | `ctx.scheduleOrigin()` renvoie un `ScheduleOrigin` avec `scheduleId`, `occurrenceTime` et `triggerNumber`, ou `null` |

Par exemple, un rapport quotidien peut couvrir les 24 heures qui précèdent
son heure d’occurrence ; un rattrapage de trois minuits passés produit ainsi
trois rapports différents, même si les trois exécutions démarrent
maintenant. Une exécution qui continue dans une nouvelle exécution conserve
son origine : le Server copie l’événement `ScheduleTriggered` dans la
nouvelle exécution.

## Historique {#history-event-types}

L’exécution démarrée par une planification enregistre `ScheduleTriggered`
avec `schedule_id`, `overlap_policy`, `trigger_number`, `cron_expression`,
`timezone` et `occurrence_time`.

Le flux d’audit de la planification, lu avec la route d’historique,
enregistre chaque changement de cycle de vie avec un numéro de séquence qui
commence à 1 :

| Événement | Quand |
| --- | --- |
| `ScheduleCreated` | La planification a été créée. |
| `SchedulePaused`, `ScheduleResumed` | Elle a été suspendue ou reprise. |
| `ScheduleUpdated` | Sa spécification, son action ou ses politiques ont changé. |
| `ScheduleTriggered` | Elle a démarré une exécution. |
| `ScheduleTriggerSkipped` | Un déclenchement n’a démarré aucune exécution. |
| `ScheduleDeleted` | Elle a été supprimée, ou a épuisé `max_runs`. |

Les planifications appartiennent à un seul namespace : le même identifiant de
planification dans deux namespaces désigne deux planifications, et leurs
exécutions reçoivent des identifiants différents.
