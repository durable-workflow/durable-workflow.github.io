---
sidebar_position: 4
title: Garantías de ejecución
description: Qué registra el Server exactamente una vez, qué trabajo puede ejecutarse dos veces, qué pasa cuando se pierde un worker y qué ID usar como clave de idempotencia.
tags:
  - idempotency
  - retries
  - leases
keywords:
  - exactamente una vez
  - al menos una vez
  - clave de idempotencia
  - vencimiento del lease
---

# Garantías de ejecución {#execution-guarantees-and-idempotency}

- **El historial es exacto.** Cada resultado se registra una sola vez. Un
  segundo informe del mismo paso se rechaza.
- **Una actividad puede ejecutarse más de una vez.** Un worker puede terminar el
  trabajo y perderse antes de informar del resultado. El siguiente intento
  vuelve a hacer entonces ese trabajo.

Así que tus actividades tienen que tolerar la repetición. Del resto se encarga
el Server.

## Cuando se pierde un worker {#lease-expiry-and-redelivery}

Un worker retiene una tarea solo durante un tiempo limitado, y lo va renovando
mientras trabaja. Cuando deja de hacerlo, el Server actúa:

| El worker perdido tenía | Qué pasa |
| --- | --- |
| Una tarea de workflow | Otro worker la toma y reconstruye el workflow a partir de su historial. Esto no gasta reintentos. |
| Una actividad a la que le quedan intentos | Empieza un nuevo intento tras la espera entre reintentos. |
| Una actividad sin más intentos | La actividad falla con `lease_expired`. El workflow recibe el error, y falla si no lo maneja. |

Sin una política de reintentos, una actividad tiene [un solo
intento](../defining-workflows/activities.md#options), así que perder su worker
la hace fallar. Si un worker se da de baja mientras retiene una actividad, el
efecto es el mismo, con `worker_deregistered`.

Da a cada worker en marcha su propio `worker_id`. Si un segundo proceso
registra el mismo ID, el primero pierde sus tareas de workflow, y el worker de un
SDK se detiene con un error.

## Haz que una actividad se pueda repetir sin riesgo {#activity-execution-is-at-least-once}

- Pasa una clave de idempotencia al otro sistema.
- Escribe en un lugar con un nombre fijo, como un archivo que lleve el nombre
  del pedido.
- Usa un upsert, o una tabla que recuerde qué ID ya están hechos.
- Es mejor «poner a 5» que «sumar 1».

Algunas cosas no se pueden repetir sin riesgo, como un correo electrónico. En
ese caso, decide qué es peor: enviarlo dos veces o no enviarlo. Para que nunca
se envíe dos veces, permite un solo intento y maneja el fallo en el workflow.

**Un fallo no significa que no haya pasado nada.** Un worker puede cobrar una
tarjeta y caerse antes de informar del resultado. El workflow ve una actividad
fallida, y el cobro ya está hecho.

## Qué ID usar {#default-idempotency-surfaces}

| ID | Qué identifica | Para qué usarlo |
| --- | --- | --- |
| ID de ejecución de la actividad | Una actividad, el mismo en todos sus intentos | Es la clave de idempotencia habitual para otro sistema |
| ID de intento de la actividad | Un intento | Solo cuando el otro sistema tiene que distinguir los intentos |
| Una clave tuya, como un ID de pedido | Una cosa de tu negocio | Cuando el trabajo no debe repetirse ni siquiera si haces [redrive](../failures-and-recovery.md#redrive) de una ejecución fallida, porque eso da a la actividad un ID de ejecución nuevo |
| ID de workflow | Un workflow | [No iniciar dos veces el mismo workflow](../defining-workflows/starting-workflows.md) |
| ID de solicitud de una señal o actualización | Un mensaje | [Volver a enviarlo](../polyglot/server-api-reference.md#command-keys) tras una respuesta incierta |

[Actividades](../defining-workflows/activities.md#idempotency-and-durable-identity)
muestra cómo leer los ID en cada SDK.

Las [actividades locales](../features/local-activities.md) pueden volver a
ejecutarse, diga lo que diga su política de reintentos, si el worker se pierde
antes de que el Server las haya registrado.
