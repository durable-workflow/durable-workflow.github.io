---
sidebar_position: 3
description: Por qué el código de actividad debe poder repetirse sin riesgo, con qué identificadores deduplicar los efectos externos y qué no suponer sobre los intentos de actividad.
---

# Restricciones de actividades {#activity-constraints}

Las actividades son el punto en el que un workflow cruza la frontera durable
hacia la E/S y los efectos secundarios. No se reproducen con replay como el
código de workflow, pero la misma actividad lógica **puede ejecutarse más de una
vez**. Cuando un intento falla, agota su timeout o pierde su worker, el Server
inicia otro si la
[política de reintentos](../polyglot/activity-options.md#default-attempts) lo
permite. Incluso un único intento puede hacer su trabajo y perderse antes de
informar del resultado.

Es un comportamiento normal, no un camino de error. Si una actividad crea un
cargo, envía un correo electrónico, escribe en otro sistema o cambia un recurso
externo, la operación debe poder repetirse sin riesgo.

## Qué significa en la práctica {#what-this-means-in-practice}

- Cada actividad lógica tiene un `activity_execution_id`, el mismo en todos sus
  reintentos.
- Cada intento recibe además su propio `activity_attempt_id` y un número de
  intento.
- Un worker puede terminar el trabajo externo, perder su lease e informar tarde.
  El Server rechaza el informe tardío porque ese intento ya está cerrado,
  pero el efecto remoto puede haberse producido igualmente.
- El código de actividad puede usar E/S, el reloj, la aleatoriedad y el estado
  mutable del proceso. El código de workflow no. Mantén clara esa frontera.

## Patrones de idempotencia preferidos {#preferred-idempotency-patterns}

Muchas API externas aceptan un `Idempotency-Key`. Pasa la identidad durable de
la actividad cuando el servicio remoto admita una:

- Usa el ID de ejecución de actividad cuando el sistema remoto deba tratar los
  reintentos como la misma petición lógica.
- Usa el ID de intento solo cuando el sistema remoto deba distinguir intentos
  separados del mismo trabajo lógico.

Todos los SDK entregan estos valores al código de actividad; consulta
[Identidad de la actividad en cada SDK](./execution-guarantees.md#service-activity-identity).

Otros buenos patrones:

- Escribe en un recurso externo nombrado por el workflow o por una clave
  natural.
- Usa upserts o tablas de deduplicación con un identificador durable como
  clave.
- Haz que la operación sea idempotente por naturaleza, de modo que la segunda
  llamada no cambie nada.

Muchas operaciones son idempotentes por naturaleza. Codificar un vídeo dos veces
sigue dando el mismo vídeo. Eliminar el mismo archivo dos veces no hace nada la
segunda vez.

Algunas operaciones no son idempotentes, pero un duplicado puede seguir siendo
el fallo más seguro. Si no puedes saber si un correo salió del proveedor, un
correo duplicado puede ser mejor que descartar la notificación en silencio. Toma
esa decisión de forma deliberada.

## Qué no suponer {#what-not-to-assume}

- No supongas que una actividad solo se ejecuta siempre en un único worker.
- No supongas que un reintento significa que el efecto externo anterior falló.
- No supongas que una finalización tardía rechazada significa que la actividad
  nunca se ejecutó.
- No muevas efectos secundarios al código de workflow para evitar reintentos;
  eso solo convierte un problema de idempotencia en un error de determinismo.

Limita cada intento con un timeout start-to-close y envía heartbeats en los
intentos largos para que el Server detecte antes un worker perdido; consulta
[Opciones de actividad en todos los SDK](../polyglot/activity-options.md) y
[Heartbeats](../features/heartbeats.md).

Consulta [Garantías de ejecución e idempotencia](./execution-guarantees.md) para
el contrato completo y [Fallos y recuperación](../failures-and-recovery.md) para
saber cómo reintenta y se recupera el Server.
