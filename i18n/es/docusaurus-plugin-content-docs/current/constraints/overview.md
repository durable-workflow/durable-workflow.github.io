---
sidebar_position: 1
description: Por qué el código de workflow debe ser determinista y el código de actividad debe ser idempotente, y qué garantiza el Durable Workflow Server a cada lado de esa frontera.
---

# Resumen {#overview}

Los workflows y las actividades están a lados opuestos de la frontera durable y
tienen restricciones distintas. El código de workflow se **reproduce con
replay**; el código de actividad se **reintenta**. Son operaciones distintas, y
las reglas se derivan de esa separación. Son las mismas en todos los SDK, porque
provienen del protocolo del Server, no de un lenguaje concreto.

Empieza por [Workflows idempotentes frente a deterministas](/docs/constraints/idempotent-vs-deterministic/)
para ver una comparación directa y ejemplos que muestran por qué ninguna de las
dos propiedades implica la otra.

- **El código de workflow debe ser determinista.** Cada tarea de workflow
  entrega a un worker el historial de la ejecución, y el SDK vuelve a ejecutar
  la función de workflow desde el principio contra ese historial. Eso ocurre en
  otro worker, tras un reinicio, tras un despliegue y a lo largo de todo un
  workflow de larga duración. El replay llama a la función de workflow, no a las
  actividades, así que debe hacer las mismas llamadas durables en el mismo orden
  cada vez que ve el mismo historial. No leas el reloj, números aleatorios,
  cachés en vivo ni la red en el código de workflow. Usa en su lugar los helpers
  seguros ante el replay del SDK, los
  [efectos secundarios](../features/side-effects.md) y las actividades; consulta
  [Restricciones de workflows](./workflow-constraints.md).

- **El código de actividad debe ser idempotente.** La misma actividad lógica
  puede ejecutarse más de una vez. Un fallo, un timeout o la pérdida de un worker
  consumen un intento, y el Server inicia otro si la
  [política de reintentos](../polyglot/activity-options.md#default-attempts) lo
  permite. Es un comportamiento normal, no un error. El Server registra como máximo un
  resultado por actividad, pero el cuerpo de una actividad puede empezar más de
  una vez antes de que el Server vea el informe ganador. Usa el ID de ejecución
  de actividad como clave de idempotencia, escribe en un destino nombrado por el
  workflow o usa una operación que pueda repetirse sin riesgo; consulta
  [Restricciones de actividades](./activity-constraints.md).

- **El historial registra resultados; el replay no vuelve a ejecutar efectos
  secundarios.** El Server escribe cada paso durable, como una actividad
  completada, un temporizador vencido, una señal recibida o un efecto secundario
  registrado, como un evento tipado del historial. El replay lee ese historial y
  devuelve los resultados registrados a la función de workflow; no vuelve a
  programar actividades, temporizadores ni señales. Los eventos del historial se
  registran exactamente una vez, incluso cuando el transporte que hay detrás
  entregó trabajo más de una vez.

Juntos, el determinismo y la idempotencia permiten que un workflow continúe a
través de despliegues, reinicios de workers y reintentos sin perder su posición
y sin duplicar sus efectos externos.

[Garantías de ejecución e idempotencia](./execution-guarantees.md) establece el
contrato exacto para el replay, la reentrega, el vencimiento de leases y el
historial exactamente una vez.
[Límites estructurales](./structural-limits.md) enumera los límites de tamaño y
de cantidad que el Server aplica a cada ejecución.
