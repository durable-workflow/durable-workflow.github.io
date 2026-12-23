---
title: Desplegar workers y Servers sin interrupciones
description: Sustituye workers y Servers uno tras otro mientras hay workflows abiertos, mantén las ejecuciones antiguas en el código de worker antiguo con ID de compilación y vuelve atrás cuando algo vaya mal.
tags:
  - deployment
  - upgrades
  - workers
  - operations
keywords:
  - actualización gradual
  - ID de compilación
  - reversión
  - drenar workers
---

# Desplegar workers y Servers sin interrupciones {#worker-build-id-rollout}

Los workflows pueden estar abiertos durante días, así que siempre hay alguno que
empezó con el código antiguo. No tienes que esperar a que termine. Los workers y
los Servers se sustituyen por separado. Si los workers nuevos usan una versión
nueva del SDK, [actualiza primero el
Server](../compatibility.md#runtime-protocol-compatibility).

## Sustituir los workers {#replace-workers}

Lo que necesitas depende del cambio:

| El código nuevo | Qué hacer |
| --- | --- |
| Puede continuar las ejecuciones del código antiguo | Sustituye los workers uno tras otro |
| No puede | [Da a cada versión un ID de compilación](#build-ids), para que las ejecuciones antiguas se queden en los workers antiguos |

**¿Cómo lo sabes?** Haz el replay de ejecuciones registradas con el código nuevo
antes de desplegarlo. Consulta [Probar el cambio con una ejecución
registrada](../features/versioning.md#test). Un cambio con un [marcador de
versión](../features/versioning.md) puede continuar las ejecuciones antiguas, y
entonces no necesitas ID de compilación.

En el primer caso:

1. Arranca workers con el código nuevo junto a los antiguos.
2. Detén los workers antiguos uno tras otro, con SIGTERM. El SDK no acepta
   tareas nuevas y termina las que están en curso.
3. Comprueba que una ejecución antigua continúa: si está bloqueada,
   `dw debug workflow <workflow-id>` muestra un replay fallido, y Waterline
   también.

Otro worker se hace cargo de lo que un worker no termina a tiempo. Una actividad
solo vuelve a ejecutarse si su [política de
reintentos](../defining-workflows/activities.md#options) permite otro intento.

## Mantener las ejecuciones antiguas en los workers antiguos {#build-ids}

Da un ID de compilación a los workers de cada versión, por ejemplo el nombre de
la versión. Una ejecución se queda entonces en la compilación con la que empezó,
incluidos sus reintentos y sus workflows hijos.

| SDK | Ajuste |
| --- | --- |
| Go | `BuildID` en `worker.Config` |
| PHP | `buildId` del `Worker` |
| Python | `build_id` del `Worker` |
| Rust | `.build_id()` en el `Worker` |
| TypeScript | `buildId` del `Worker` |

Una versión nueva se despliega entonces así:

1. **Arranca los workers nuevos** junto a los antiguos, con un ID de compilación
   nuevo. Comprueba que están los dos:

   ```bash
   dw task-queue:build-ids orders
   ```

2. **Envía las ejecuciones nuevas a la compilación nueva:**

   ```bash
   dw task-queue:promote orders --build-id orders-v2
   ```

3. **Deja en marcha los workers antiguos** hasta que hayan terminado las
   ejecuciones antiguas. Pregunta al Server si algo los necesita todavía.
   También cuenta las ejecuciones que solo están esperando:

   ```bash
   dw task-queue:retirement orders --build-id orders-v1
   ```

4. **Retira la compilación antigua** cuando no quede nada, y detén sus workers
   después. Mientras una ejecución necesite la compilación, el Server lo
   rechaza:

   ```bash
   dw task-queue:retire orders --build-id orders-v1
   ```

No te saltes el paso 2. Cuando hay varias compilaciones activas y ninguna está
elegida, una ejecución nueva no recibe ID de compilación y cualquiera de los
workers puede tomarla. El Server no puede enviar un porcentaje de las
ejecuciones a una compilación. Para probar una con pocas ejecuciones, dale una
cola de tareas propia.

### Workers sin ID de compilación {#first-cutover-unversioned-to-versioned}

Una ejecución que empezó sin ID de compilación no está ligada a ningún worker.
Los workers nuevos también la toman, y se bloquea si no pueden hacer su replay.
Por eso, da primero un ID de compilación al código que ya tienes en marcha:

1. Arranca workers con el mismo código y el ID de compilación `orders-v1`, envía
   las ejecuciones nuevas a esa compilación y detén los workers sin ID de
   compilación.
2. Espera a que terminen las ejecuciones anteriores, o haz que la versión
   siguiente [pueda continuarlas](../features/versioning.md). Con
   `--unversioned` en lugar de `--build-id orders-v1` puedes verlas:

   ```bash
   dw task-queue:retirement orders --unversioned
   ```

3. A partir de ahí, sigue los pasos de arriba.

### Workflows que nunca terminan {#move-a-chain-at-its-next-continuation}

Un workflow que continúa con [continue-as-new](../features/continue-as-new.md)
también se queda en su compilación antigua. Para que pase en ese momento a la
compilación elegida, indícalo en la llamada a continue-as-new. El código nuevo
debe entender los argumentos que pasa el antiguo.

## Volver a los workers antiguos {#roll-back-a-bad-build}

1. Vuelve a arrancar los workers antiguos, si ya no están.
2. Envíales las ejecuciones nuevas y detén la compilación defectuosa:

   ```bash
   dw task-queue:promote orders --build-id orders-v1
   dw task-queue:drain orders --build-id orders-v2
   ```

3. Las ejecuciones que empezaron en la compilación defectuosa se quedan en ella
   y esperan. Corrige el código, despliégalo con el mismo ID de compilación y
   levanta la detención con `dw task-queue:resume orders --build-id orders-v2`.
   O cancela esas ejecuciones.

`drain` es una parada de emergencia: los workers de esta compilación dejan de
recibir tareas al instante, y nadie más se hace cargo de ellas. No lo uses en un
despliegue normal.

Sin ID de compilación, arranca los workers antiguos y detén los nuevos. Una
ejecución que ya ha dado un paso nuevo queda entonces
[bloqueada](../features/versioning.md#blocked-run) hasta que vuelva a estar el código
correcto. Después continúa por sí sola.

## Sustituir los Servers {#replace-servers}

Para esto necesitas dos o más Servers detrás de un balanceador de carga, con una
sola base de datos MySQL o PostgreSQL. **Lee primero las notas de versión.** Si
anuncian un esquema de base de datos nuevo, hay que detener todos los Servers
para actualizar; consulta [Actualizar el Server](../deployment.md#upgrading). En
los demás casos, haz esto con un Server tras otro:

1. Sácalo del balanceador de carga.
2. Detenlo y arranca la versión nueva con los mismos ajustes.
3. Espera a que `GET /api/ready` responda 200. Así también se comprueba que el
   esquema de la base de datos es el correcto para esta versión.
4. Vuelve a añadirlo.

Los workers se conectan por sí solos a otro Server. El [chart de
Helm](../deployment.md#helm-chart-for-kubernetes) hace estos cuatro pasos por ti
cuando ejecuta dos o más Servers.

Para volver atrás, haz lo mismo con la versión antigua. Después de una
actualización con un esquema nuevo no es posible: tendrías que restaurar la
copia de seguridad anterior a ella.

## Cuando algo espera {#pending-workflow-tasks-by-cohort}

`dw task-queue:build-ids <queue>` muestra cada compilación con sus workers y sus
tareas en espera:

| Ves | Significado | Qué hacer |
| --- | --- | --- |
| `no_compatible_worker` | Hay tareas que esperan una compilación sin workers | Arranca un worker con exactamente ese ID de compilación |
| `draining` | Alguien ha detenido esta compilación | `dw task-queue:resume`, si no era intencionado |
| `stale_only` | Sus workers ya no dan señales de vida | Revisa los procesos de los workers |
| Un Server responde `native_schema_upgrade_required` | Esta versión necesita un esquema nuevo | Vuelve a poner la versión antigua y planifica una actualización con todos los Servers detenidos |

Una tarea que ningún worker puede tomar no se pierde. Espera, pero los límites
de tiempo de su workflow siguen corriendo.

Las rutas de la API detrás de estos comandos están en la [referencia de la
API](./server-api-reference.md).
