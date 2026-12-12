---
sidebar_position: 15
title: Actualizaciones graduales
description: Actualiza de forma gradual y autónoma las réplicas nativas del Durable Workflow Server y los workers sin detener el tráfico.
tags:
  - operations
  - upgrades
  - rollouts
  - rollback
keywords:
  - actualización gradual
  - seguridad del despliegue
  - drenaje de workers
  - protección del esquema
  - contrato de disponibilidad
  - reversión de workflows
---

# Actualizaciones graduales {#rolling-upgrades}

## Replay antes de cambiar builds {#replay-before-changing-builds}

Antes de promover un candidato, reproduzca historiales representativos abiertos y cerrados recientemente con su código exacto. Antes de revertir, reproduzca los historiales escritos por el build nuevo con el artefacto antiguo. Siga la [comprobación de replay](./testing.md#replay-before-deployment); una cohorte de enrutamiento compatible o una comprobación de integridad satisfactoria no demuestra, por sí sola, compatibilidad de replay.

Ejecute una actualización gradual cuando quiera sustituir réplicas nativas del Server o workers sin dejar el despliegue fuera de servicio. Este contrato cubre la forma de clúster pequeño de la guía de [despliegues autoalojados](/docs/deployment) y el chart de Helm: dos o más réplicas nativas del Server detrás de un balanceador, una base de datos MySQL o PostgreSQL externa compartida, un volumen de payload compartido y workers escalados de forma independiente.

Una actualización gradual está admitida cuando se cumplen todas las garantías de esta página. Fuera de ese marco, use en su lugar la actualización con parada total de la guía de despliegue.

## Qué significa aquí una actualización gradual {#what-rolling-upgrade-means-here}

Una **actualización gradual** sustituye los procesos de uno en uno, drenando cada uno antes de detenerlo, mientras el resto de la flota sigue atendiendo tráfico. El resultado es cero tiempo de inactividad para el despliegue en su conjunto y una ventana de solapamiento acotada en la que conviven procesos antiguos y nuevos.

El contrato abarca dos clases de procesos, cada una con su propia postura de despliegue:

- **Réplicas del Server**: procesos nativos del Server. Cada una sirve la API HTTP y ejecuta sus propias pasadas de mantenimiento, por lo que no hay un programador, worker de cola ni proceso de inicialización separado que actualizar.
- **Workers**: procesos del SDK que sondean el plano de workers y ejecutan tareas de actividad y de workflow.

Las réplicas del Server y los workers se actualizan de forma independiente.

## Reglas de coexistencia de versiones compatibles {#compatible-version-skew-rules}

La ventana de solapamiento de una actualización gradual es el tiempo durante el que hay activa más de una imagen del Server o compilación de worker. La ventana debe cumplir todas las reglas de esta sección.

### Imagen del servidor {#server-image}

- **Solo la misma línea menor nativa.** Las versiones de parche dentro de una línea menor nativa conservan el esquema, de modo que sus réplicas pueden servir juntas una base de datos. Una versión cuyas notas anuncian un cambio de esquema necesita `schema-upgrade`, que exige detener todos los Servers: use la actualización con parada total para esa versión. Las réplicas rechazan una base de datos cuyo esquema no coincide con su binario, con `native_schema_upgrade_required` o `native_schema_newer_than_binary`.
- **Versiones adyacentes del plano de control y del protocolo de workers.** Cada réplica publica sus `control_plane.version` y `worker_protocol.version` admitidas en `GET /api/cluster/info`. El rango admitido de la nueva imagen debe solaparse con el de cada réplica antigua activa. Descubra el rango antes del despliegue y aborte si no se solapa.
- **Misma configuración.** Mantenga idénticos en las réplicas antiguas y nuevas los tokens de autenticación, los códecs de payload, la conexión de base de datos y el volumen de payload.

### SDK de worker e identidad de compilación {#worker-sdk-and-build-identity}

- **Los workers etiquetan cada compilación.** Todo worker que pueda participar en una actualización gradual debe registrarse mediante `POST /api/worker/register` con un `build_id` estable. La cohorte sin versión (`build_id: null`) es el valor por defecto antes del despliegue; la [guía de despliegue por build-id de workers](/docs/polyglot/worker-build-id-rollout) explica la primera transición.
- **Conservar el enrutamiento original y cualificar las definiciones modificadas.** Una ejecución conserva su vinculación de compilación y la huella registrada en `WorkflowStarted`. El Server nativo siempre prefiere los workers aptos con la definición registrada. Si no queda ninguno, un reemplazo con `workflow_entry_arguments_validation` puede reclamar bajo las protecciones originales de namespace, cola, tipo, compilación y replay. El SDK debe seguir validando la entrada original y reproduciendo los comandos confirmados. Siga el [enrutamiento por definición](./polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution) y la [compatibilidad de entrada](./features/versioning.md#service-sdk-entry-safeguard), y conserve los artefactos de reversión hasta que la nueva vía esté cualificada.

## Drenaje y admisión durante el solapamiento {#drain-and-admission-during-the-overlap-window}

Para mantener corta la ventana de solapamiento de workers, drene las cohortes antiguas a medida que se conectan los nuevos workers. Use el flujo de [despliegue por build-id de workers](/docs/polyglot/worker-build-id-rollout):

```bash
dw task-queue:drain orders-critical --build-id orders-worker-2026-04-21-z9
```

El `drain_intent` de la cohorte pasa a `draining`. Los workers de esa compilación terminan el trabajo en curso pero dejan de reclamar tareas nuevas. Espere a que `active_worker_count` y `draining_worker_count` de la cohorte lleguen a cero antes de detener los procesos de worker antiguos.

Una tarea lista cuya compatibilidad requerida no tiene ningún worker activo se conserva y se cuenta en la métrica de backlog `compatibility_blocked_runs`, y la comprobación de salud `worker_compatibility` informa de una advertencia. La seguridad del enrutamiento nunca se convierte en silencio en pérdida de tareas; la garantía de ejecución al menos una vez sigue aplicándose tras un drenaje de enrutamiento.

## Disponibilidad y transición {#readiness-and-cutover}

Use el contrato de disponibilidad —no solo la sonda de vida— para decidir cuándo fluye tráfico hacia una réplica.

- `GET /api/health` demuestra que el proceso sirve HTTP.
- `GET /api/ready` demuestra que el proceso puede usar su base de datos y que el esquema coincide con su binario.
- `GET /api/cluster/info` demuestra que un cliente autenticado puede descubrir la identidad de compilación, el protocolo del plano de control, el protocolo de workers, los códecs de payload y las capacidades del servidor.
- `POST /api/worker/register` demuestra que los workers pueden autenticarse en el namespace y la cola de tareas esperados.

Secuencia de transición para una réplica del Server:

1. Saque la réplica de la rotación del balanceador.
2. Drene las peticiones HTTP en curso. La mayoría de los clientes reintentan al restablecerse la conexión; las conexiones largas (long polls de workers) se reconectan contra el resto de la flota.
3. Detenga el contenedor antiguo y arranque el nuevo con la nueva imagen.
4. Espere a que `GET /api/ready` devuelva 200 y a que `GET /api/cluster/info` anuncie la nueva identidad de compilación.
5. Devuelva la réplica a la rotación.

Repita una réplica cada vez. No actualice la siguiente hasta que la anterior vuelva a estar en rotación y atienda tráfico sin problemas. En Kubernetes, la actualización gradual del chart de Helm con `maxUnavailable: 0` sigue el mismo orden.

Para los workers, la transición es por cohorte:

1. Conecte la nueva cohorte de workers con un nuevo `build_id`.
2. Confirme que ambas cohortes informan `rollout_status: "active"` y un `active_worker_count` distinto de cero con `dw task-queue:build-ids <queue> --json`.
3. Drene la cohorte antigua con `dw task-queue:drain`.
4. Espere a que `active_worker_count` y `draining_worker_count` de la cohorte antigua lleguen a cero.
5. Detenga los procesos de worker antiguos.

## Reversión {#rollback}

Planifique la reversión antes de empezar.

- **Reversión de una réplica.** Dentro de una línea menor nativa el esquema no cambia, así que revertir es un cambio de imagen: sustituya cada réplica nueva por la imagen anterior, de una en una, con la misma secuencia de transición.
- **Reversión del esquema.** No existe la degradación de esquema. Tras un `schema-upgrade` con parada total, volver atrás significa restaurar la copia de seguridad tomada antes, lo que descarta todo lo escrito después.
- **Reversión de workers.** Reanude la cohorte drenada anteriormente, drene la cohorte defectuosa y vuelva a escalar la compilación buena conocida:

  ```bash
  dw task-queue:resume orders-critical --build-id orders-worker-2026-04-21-z9
  dw task-queue:drain  orders-critical --build-id orders-worker-2026-04-22
  ```

  Reanudar borra `drain_intent` y `drained_at`, y cualquier worker que envíe heartbeats con el `build_id` reanudado vuelve a `active` en el siguiente poll. Ambas llamadas son idempotentes.

## Verificación del operador {#operator-verification}

Verifique cada fase del despliegue desde las superficies del operador, no desde los registros.

| Pregunta | Superficie |
| --- | --- |
| ¿Está lista la nueva réplica? | `GET /api/ready` devuelve 200; `GET /api/cluster/info` informa de la nueva compilación. |
| ¿Está sana la compatibilidad? | En `GET /api/system/operator-metrics`, `workers.active_workers` y `workers.active_workers_supporting_required` coinciden en un número de workers compatibles distinto de cero para el marcador de compatibilidad requerido. |
| ¿Avanza el drenaje de workers? | `dw task-queue:build-ids <queue> --json` muestra que `active_worker_count` y `draining_worker_count` bajan para la cohorte en drenaje. |
| ¿Es seguro el enrutamiento? | En `GET /api/system/operator-metrics`, `backlog.compatibility_blocked_runs` se mantiene cerca de cero; la comprobación de salud `worker_compatibility` no está en `warning`. |
| ¿Están al día las programaciones? | En `GET /api/system/operator-metrics`, `schedules.missed` es cero. |
| ¿Se acumulan ejecuciones bloqueadas? | En `GET /api/system/operator-metrics`, `runs.repair_needed` se mantiene cerca de su referencia previa al despliegue. |

`dw system:operator-metrics --json` expone la misma instantánea de métricas del operador en la consola. La API del servidor y la CLI están documentadas en el [Operator Operating Envelope](/docs/operator-operating-envelope).

## Modos de fallo y medidas {#failure-modes-and-what-to-do}

| Síntoma | Causa probable | Acción |
| --- | --- | --- |
| La nueva réplica falla `GET /api/ready` con `native_schema_upgrade_required` | La nueva versión cambia el esquema | Vuelva a poner la imagen antigua en esa réplica y planifique una actualización con parada total con `schema-upgrade`. |
| La comprobación de salud `worker_compatibility` informa `warning` durante el despliegue | El marcador de compatibilidad requerido no tiene ningún worker activo que lo admita | Conecte más workers con un `build_id` compatible; reanude una cohorte drenada si la reversión es lo correcto. |
| `backlog.compatibility_blocked_runs` aumenta | Hay tareas en cola para un marcador que ningún worker activo admite | Igual que arriba; las tareas se conservan y se reasignan automáticamente en cuanto un worker compatible envía heartbeats. |
| `dw task-queue:drain` devuelve éxito pero los workers siguen reclamando tareas | El proceso del worker no envió heartbeat tras el drenaje | Espere un ciclo de heartbeat; si la cohorte sigue activa, reinicie el proceso del worker para que recoja la intención de drenaje. |

Si un síntoma no está en esta lista, trate el despliegue como fallido: deje de añadir procesos nuevos, drene las cohortes nuevas que haya iniciado y restaure la compilación anterior antes de seguir depurando.

## Referencias relacionadas {#related-references}

- [Despliegues autoalojados](/docs/deployment) para las formas de despliegue que supone este contrato y las actualizaciones de esquema con parada total.
- [Despliegue por build-id de workers](/docs/polyglot/worker-build-id-rollout) para las llamadas de drenaje y reanudación por cohorte.
- [Operator Operating Envelope](/docs/operator-operating-envelope) para el contrato de diagnóstico, colas y reconstrucción que los operadores leen junto a las señales del despliegue.
- [Referencia de la API del servidor](/docs/polyglot/server-api-reference) para los endpoints de disponibilidad, información del clúster y métricas del operador usados para verificar cada fase del despliegue.
