---
sidebar_position: 4
description: Qué puede hacer el código de workflow y el de actividad, en una sola tabla.
---

# Resumen de restricciones {#constraints-summary}

| Restricción | Código de workflow | Código de actividad |
| --- | --- | --- |
| E/S de red, archivos y base de datos | No permitida | Permitida |
| Estado global o estático mutable | No permitido | Permitido |
| Números aleatorios y UUID nuevos | Solo mediante los helpers seguros ante el replay del SDK o un efecto secundario | Permitidos |
| Leer el reloj del sistema | Solo mediante el reloj seguro ante el replay del SDK, cuando lo tenga | Permitido |
| Dormir el hilo o bloquear el bucle de eventos | No permitido; usa un temporizador durable | Permitido, dentro de los timeouts de la actividad |
| Iniciar hilos, goroutines o tareas sin `await` | No permitido; usa los helpers de paralelismo y selección del SDK | Permitido |
| Logs | Mediante el logger consciente del replay del SDK, cuando lo tenga | Permitidos |
| Efectos secundarios externos | Muévelos a actividades | Permitidos cuando pueden repetirse sin riesgo |

El código de workflow debe ser determinista porque el SDK reconstruye el estado
de un workflow reproduciendo su historial con replay: vuelve a ejecutar la
función de workflow, no sus actividades. Si la función hace llamadas durables
distintas durante el replay, el SDK no puede emparejarlas con el historial
registrado y la tarea de workflow falla. La función de workflow no necesita ser
idempotente; el determinismo es el requisito del replay.

Las actividades deben ser idempotentes porque la misma actividad puede
ejecutarse más de una vez. Cuando un intento falla, agota su timeout o pierde su
worker, el Server inicia otro si la
[política de reintentos](../polyglot/activity-options.md#default-attempts) lo
permite. Es un comportamiento normal, no un error. Hacer que la actividad o su destino externo puedan
repetirse sin riesgo, con una clave de idempotencia, un destino nombrado por el
workflow o una operación que pueda repetirse sin riesgo, evita que una segunda
ejecución produzca un segundo efecto.

Consulta [Restricciones de workflows](./workflow-constraints.md) para los
helpers seguros ante el replay de cada SDK,
[Workflows idempotentes frente a deterministas](/docs/constraints/idempotent-vs-deterministic/)
para ver ejemplos que separan las dos propiedades, y
[Garantías de ejecución e idempotencia](./execution-guarantees.md) para el
contrato que hay detrás de esos términos.
