---
sidebar_position: 11
title: Sagas
description: Défaire les étapes terminées quand une étape ultérieure échoue, avec la compensation de saga des SDK Go, PHP, Python, Rust et TypeScript, et ce que le Durable Workflow Server enregistre à ce sujet.
tags:
  - sagas
  - compensation
  - workflows
keywords:
  - modèle saga
  - compensation
  - transactions de compensation
  - retour arrière
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Sagas {#sagas}

Une saga est une transaction métier composée de plusieurs étapes, chacune
étant une activité distincte avec son propre effet dans un autre système. Au
lieu d’une transaction de base de données unique, chaque étape terminée
enregistre une compensation : une activité qui la défait. Quand une étape
ultérieure échoue, le workflow exécute les compensations des étapes terminées
dans l’ordre inverse.

La réservation d’un voyage est l’exemple habituel : réserver un vol, réserver
un hôtel, débiter la carte. Si le débit échoue, annulez l’hôtel, puis le vol.

## Ce que le Server enregistre {#what-the-server-records}

Le Server n’a ni commande de saga ni événement de saga. Une saga est du code
de workflow ordinaire :

- chaque étape d’avancement et chaque compensation est une activité,
  enregistrée avec ses propres événements `ActivityScheduled`,
  `ActivityCompleted` ou `ActivityFailed` et relancée selon sa propre politique
  de relance ;
- la liste des compensations enregistrées vit dans la mémoire du workflow. La
  relecture la reconstruit à partir du code de workflow et des résultats
  d’activité enregistrés, et réutilise les résultats des compensations déjà
  exécutées ;
- si le workflow réussit, aucune compensation ne s’exécute et aucune n’est
  enregistrée.

La compensation ne s’exécute que pendant que le code de workflow s’exécute. La
façon dont l’exécution s’arrête décide si elle en a l’occasion :

| Comment l’exécution s’arrête | Compensation |
| --- | --- |
| Une activité ou un workflow enfant échoue | Le code de workflow intercepte l’échec et compense. |
| Une demande d’annulation | Le code de workflow reçoit la demande à son prochain appel durable et peut compenser avant l’échéance de nettoyage. Les activités sont des commandes de nettoyage, le Server les accepte donc ; il refuse les nouveaux workflows enfants. Consultez [Annuler et arrêter de force](./cancel-and-terminate.md#request-cancellation). |
| Une annulation ou un arrêt forcé immédiat | L’exécution se clôture immédiatement. Le code de workflow ne s’exécute pas, donc rien n’est compensé. |
| Un délai d’expiration global ou d’exécution du workflow | L’exécution se clôture immédiatement, sauf si elle a démarré avec une [marge de nettoyage déclenché par l’échéance](./timeouts.md#timeout-cleanup). |

## Utilitaires de saga selon les SDK {#saga-helpers}

| SDK | Utilitaire | Ordre et échecs |
| --- | --- | --- |
| Go | `workflow.NewSaga(workflow.SagaOptions{})`, `saga.AddCompensation(name, fn)`, `saga.Compensate(ctx, err)` | Ordre inverse, une à la fois. S’arrête au premier échec de compensation et renvoie une `*workflow.SagaCompensationError` ; `SagaOptions{ContinueOnError: true}` exécute les suivantes et rapporte chaque échec. |
| PHP | `$context->saga()`, `$saga->addCompensation($activity, $args, $options)`, `$saga->run($forward)` ou `$saga->compensate($failure)` | Ordre inverse, une à la fois, à l’intérieur d’un bouclier d’annulation. S’arrête au premier échec de compensation avec `SagaCompensationFailed`. |
| Python | `ctx.saga()`, `saga.add_compensation(activity, args, ...)`, `yield from saga.run(forward)` ou `yield from saga.compensate(failure)` | Ordre inverse, une à la fois, à l’intérieur d’un bouclier d’annulation. S’arrête au premier échec de compensation avec `SagaCompensationFailed`. |
| Rust | `ctx.saga()`, `saga.add_compensation(activity, args)`, `saga.finish(outcome)` ou `saga.compensate(error)` | Ordre inverse, une à la fois, à l’intérieur d’un bouclier d’annulation. S’arrête au premier échec de compensation avec `Error::SagaCompensationFailed`. |
| TypeScript | `ctx.saga()`, `saga.addCompensation(activity, ...args)` ou `saga.addCompensation(name, fn)`, `saga.run(forward)` ou `saga.compensate(failure)` | Ordre inverse, une à la fois, à l’intérieur d’un bouclier d’annulation. S’arrête au premier échec de compensation avec `SagaCompensationFailed`. |

Les utilitaires PHP, Python et Rust prennent une compensation sous la forme
d’un type d’activité avec ses arguments et ses options. L’utilitaire Go prend
une fonction : une compensation peut donc être n’importe quel code de
workflow, comme un appel d’activité ou un workflow enfant. L’utilitaire
TypeScript prend soit une référence d’activité avec ses arguments, soit une
fonction nommée. Chaque type d’échec
levé par les utilitaires conserve à la fois l’échec qui a déclenché la
compensation et l’échec propre de la compensation, avec l’ordre
d’enregistrement de la compensation. Aucun utilitaire n’exécute les
compensations en parallèle.

## Compenser une réservation échouée {#compensate-a-failed-booking}

Chaque exemple réserve un vol et un hôtel et débite la carte. Une compensation
est enregistrée après la réussite de son étape d’avancement : un débit échoué
annule donc l’hôtel, puis le vol, et le workflow échoue ensuite avec l’échec
du débit.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package trips

import (
	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Trip struct {
	ID string
}

var (
	ReserveFlight = dw.Activity[Trip, string]("trip.reserve-flight")
	CancelFlight  = dw.Activity[string, string]("trip.cancel-flight")
	ReserveHotel  = dw.Activity[Trip, string]("trip.reserve-hotel")
	CancelHotel   = dw.Activity[string, string]("trip.cancel-hotel")
	ChargeCard    = dw.Activity[Trip, string]("trip.charge")
)

func bookTrip(ctx workflow.Context, trip Trip) (string, error) {
	saga := workflow.NewSaga(workflow.SagaOptions{})

	flight, err := workflow.CallActivity(ctx, ReserveFlight, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-flight", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelFlight, flight)
		return err
	})

	hotel, err := workflow.CallActivity(ctx, ReserveHotel, trip)
	if err != nil {
		return "", saga.Compensate(ctx, err)
	}
	saga.AddCompensation("cancel-hotel", func(ctx workflow.Context) error {
		_, err := workflow.CallActivity(ctx, CancelHotel, hotel)
		return err
	})

	if _, err := workflow.CallActivity(ctx, ChargeCard, trip); err != nil {
		return "", saga.Compensate(ctx, err)
	}
	return "booked", nil
}
```

`Compensate` renvoie l’échec initial quand chaque compensation réussit : l’exécution
échoue donc avec celui-ci. Pour compenser après une demande d’annulation,
passez la `*workflow.CancellationError` à `Compensate` ; renvoyer son résultat
clôture l’exécution comme annulée. Consultez
[la compensation de saga en Go](https://go.durable-workflow.com/sdk/workflow/#Saga).

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\Saga;
use DurableWorkflow\Worker\WorkflowContext;

final class BookTripWorkflow
{
    #[Workflow('trip.book')]
    public function run(WorkflowContext $context, string $tripId): string
    {
        return $context->saga()->run(function (Saga $saga) use ($context, $tripId): string {
            $flight = $context->activity('trip.reserve-flight', [$tripId]);
            $saga->addCompensation('trip.cancel-flight', [$flight]);

            $hotel = $context->activity('trip.reserve-hotel', [$tripId]);
            $saga->addCompensation('trip.cancel-hotel', [$hotel]);

            $context->activity('trip.charge', [$tripId]);

            return 'booked';
        });
    }
}
```

`run()` compense tout échec levé par la fonction d’avancement, y compris une
demande d’annulation, puis le relance. Appelez vous-même
`$saga->compensate($failure)` quand vous interceptez l’échec dans votre propre
bloc `try`.

Utilisez le SDK PHP 3.65.2 ou une version ultérieure. Dans les versions 3.38.0 à 3.65.0, une saga pouvait exécuter sa
compensation alors que rien n'avait échoué, lorsqu'une activité locale ou une
portée d'annulation suivait une activité. Les
[notes de version de 3.65.1](https://github.com/durable-workflow/sdk-php/releases/tag/3.65.1)
expliquent comment trouver les exécutions concernées et quoi vérifier. Avant de mettre à
niveau depuis une version plus ancienne, terminez les exécutions ouvertes qui utilisent des portées d'annulation, ou arrêtez-les avec « terminate ».

Donnez les mêmes réglages à tous les workers d'une file de tâches et activez
`enableCooperativeCancellation` partout avant de déployer un workflow avec des
portées d'annulation. Un worker sans ce réglage ne peut pas exécuter la portée : la tâche de
workflow échoue jusqu'à ce qu'un worker avec ce réglage la prenne.

Un worker que l'on arrête, par exemple lors d'un déploiement, termine d'abord l'activité en cours.
Un second signal l'interrompt aussitôt, tout comme la limite
`shutdownTimeoutSeconds`. Cette tentative compte alors comme un échec : donnez aux activités une
politique de relance et faites en sorte qu'elles puissent être répétées sans risque.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="trip.book")
class BookTrip:
    def run(self, ctx, trip_id):
        def forward(saga):
            flight = yield ctx.schedule_activity("trip.reserve-flight", [trip_id])
            saga.add_compensation("trip.cancel-flight", [flight])

            hotel = yield ctx.schedule_activity("trip.reserve-hotel", [trip_id])
            saga.add_compensation("trip.cancel-hotel", [hotel])

            yield ctx.schedule_activity("trip.charge", [trip_id])
            return "booked"

        return (yield from ctx.saga().run(forward))
```

`run()` compense un échec ordinaire ou une demande d’annulation, puis le
lève de nouveau. `add_compensation()` accepte aussi la `queue`, la `retry_policy` et les
délais d’expiration de l’activité.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};

pub fn register(worker: &mut Worker) {
    worker.register_workflow("trip.book", |ctx, input| async move {
        let trip_id = input.get(0).cloned().unwrap_or_default();
        let mut saga = ctx.saga();
        let outcome = async {
            let flight = ctx.activity("trip.reserve-flight", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-flight", json!([flight]))?;

            let hotel = ctx.activity("trip.reserve-hotel", json!([trip_id.clone()])).await?;
            saga.add_compensation("trip.cancel-hotel", json!([hotel]))?;

            ctx.activity("trip.charge", json!([trip_id])).await?;
            Ok(json!("booked"))
        }
        .await;

        saga.finish(outcome).await
    });
}
```

`finish()` renvoie un résultat réussi inchangé, ou compense et renvoie l’échec.
`add_compensation_with_options()` fixe les options de l’activité de
compensation.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="book-trip.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserveFlight = defineActivity<[tripId: string], string>('trip.reserve-flight');
const cancelFlight = defineActivity<[flightId: string], string>('trip.cancel-flight');
const reserveHotel = defineActivity<[tripId: string], string>('trip.reserve-hotel');
const cancelHotel = defineActivity<[hotelId: string], string>('trip.cancel-hotel');
const charge = defineActivity<[tripId: string], string>('trip.charge');

export const bookTrip = defineWorkflow('trip.book', async (ctx, tripId: string) => {
  return await ctx.saga().run(async (saga) => {
    const flight = await ctx.activity(reserveFlight, tripId);
    saga.addCompensation(cancelFlight, flight);

    const hotel = await ctx.activity(reserveHotel, tripId);
    saga.addCompensation(cancelHotel, hotel);

    await ctx.activity(charge, tripId);
    return 'booked';
  });
});
```

`run()` compense tout échec levé par la fonction principale, y compris une
`CancelledError` issue d’une demande d’annulation, puis le relève. Appelez
vous-même `saga.compensate(failure)` quand vous interceptez l’échec dans votre
propre bloc `try`. `addCompensation(name, fn)` enregistre une fonction qui
reçoit le contexte du workflow et effectue ses propres appels durables, comme
un workflow enfant. Consultez [`Saga`](https://typescript.durable-workflow.com/api/sdk/workflow/Saga/) dans la référence de l’API TypeScript.

</TabItem>
</Tabs>

## Ordre et échecs des compensations {#compensation-ordering}

Les compensations s’exécutent dans l’ordre inverse de leur enregistrement, une
à la fois, car une étape ultérieure dépend souvent d’une étape antérieure :
libérez l’attribution de siège avant d’annuler le vol auquel elle appartient.

Une compensation peut échouer. Son activité est d’abord relancée selon sa
propre politique de relance ; si elle échoue encore, les utilitaires Go, PHP,
Python, Rust et TypeScript s’arrêtent et lèvent un échec de compensation qui nomme la
compensation en échec et conserve l’échec d’origine. Les compensations
restantes, antérieures, ne s’exécutent pas, et le workflow échoue avec cette
erreur, sauf s’il l’intercepte. L’option `ContinueOnError` de Go exécute les
compensations restantes et rapporte chaque échec. Donnez aux activités de
compensation une politique de relance généreuse, et gardez-les idempotentes
pour qu’une relance, ou une relecture après le redémarrage d’un worker, soit
sans danger.

## Étapes d’avancement au résultat incertain {#uncertain-forward-outcomes}

Les utilitaires enregistrent une compensation après le retour de son étape
d’avancement. Une étape d’avancement peut produire son effet dans l’autre
système et pourtant échouer du point de vue du workflow, par exemple quand elle expire après la
validation chez le fournisseur, ou quand sa dernière tentative a été perdue.
Une telle étape n’enregistre aucune compensation, et la saga ne la défait
donc pas.

Traitez ce cas à la frontière de l’activité :

- donnez à chaque activité d’avancement une clé d’idempotence stable, comme
  l’[identifiant d’exécution logique de l’activité](../constraints/execution-guarantees.md#default-idempotency-surfaces)
  ou une clé métier, afin que les relances ne répètent pas l’effet ;
- quand une étape d’avancement échoue après avoir pu produire son effet,
  interceptez l’échec et appelez une activité qui recherche l’effet par cette
  clé et le défait s’il existe, avant de compenser les étapes antérieures.

## Compenser avant une échéance {#deadline-driven-compensation}

Un délai d’expiration de workflow clôture l’exécution sans reprendre le code
de workflow : une saga ne s’exécute donc pas quand le Server fait respecter
l’échéance. Quand une échéance métier doit défaire du travail terminé, faites-la
plutôt respecter dans le code de workflow : attendez avec un temporisateur ou
une [attente de condition](./condition-waits.md) avec délai plus courts que le
délai d’expiration du workflow, compensez à son expiration, et renvoyez un
résultat métier comme `expired`. Laissez le délai d’expiration du workflow
comme ultime filet de sécurité, avec suffisamment de temps pour les activités
de compensation et leurs relances.

Une exécution démarrée avec une
[marge de nettoyage déclenché par l’échéance](./timeouts.md#timeout-cleanup)
reçoit au contraire une interruption de type annulation quand l’échéance de
son travail est dépassée, et peut compenser dans le temps restant.

## Compenser après la clôture de l’exécution {#compensation-after-the-run-closes}

Une saga ne compense qu’à l’intérieur de l’exécution qui l’a enregistrée. Ni le
Server ni les SDK ne conservent d’obligations de compensation après la fin
d’une exécution : une demande d’annulation du travail qui arrive plus tard,
comme une commande annulée plusieurs jours après la fin de son workflow
d’expédition, nécessite donc son propre workflow :

1. Faites en sorte que le workflow d’avancement renvoie ce dont une
   compensation ultérieure a besoin, comme les identifiants de réservation et
   de débit.
2. Démarrez un workflow de compensation quand la demande arrive, avec un
   identifiant de workflow dérivé de la clé métier, comme `refund-order-1042`,
   afin qu’une demande répétée soit refusée comme doublon au lieu de compenser
   deux fois. Consultez
   [Identifiant de workflow](../defining-workflows/starting-workflows.md#instance-ids-and-run-ids).
3. Dans ce workflow, exécutez les activités de compensation dans l’ordre
   inverse, chacune idempotente et indexée par l’identifiant métier.

Une annulation susceptible d’arriver pendant que le workflow d’avancement
s’exécute encore peut d’abord être envoyée sous forme de
[demande d’annulation](./cancel-and-terminate.md#request-cancellation) ; si
l’exécution est déjà clôturée, démarrez plutôt le workflow de compensation.
