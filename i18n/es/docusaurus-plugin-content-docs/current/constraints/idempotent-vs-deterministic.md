---
sidebar_position: 2
title: "Idempotencia frente a determinismo"
sidebar_label: Idempotente frente a determinista
description: En Durable Workflow, el determinismo mantiene la orquestación segura ante el replay, mientras que la idempotencia hace seguros los efectos de las actividades reintentadas.
slug: /constraints/idempotent-vs-deterministic
canonical_path: /es/docs/constraints/idempotent-vs-deterministic/
image: /img/idempotent-vs-deterministic.png
tags:
  - constraints
  - determinism
  - idempotency
  - replay
keywords:
  - idempotente frente a determinista
  - idempotencia frente a determinismo
  - determinista frente a idempotente
  - workflow determinista
  - actividad idempotente
---

# Workflows idempotentes frente a deterministas: ¿cuál es la diferencia? {#idempotent-vs-deterministic-workflows-whats-the-difference}

**Un comportamiento determinista toma las mismas decisiones cuando recibe las mismas entradas y el mismo historial. Un comportamiento idempotente tiene el mismo efecto previsto tanto si una operación se ejecuta una vez como si se ejecuta varias.** El determinismo hace predecible una ejecución; la idempotencia hace seguras las ejecuciones repetidas. Ninguna de las dos propiedades implica la otra.

| Pregunta | Determinista | Idempotente |
| --- | --- | --- |
| ¿Qué se mantiene igual? | Las decisiones tomadas a partir de las mismas entradas y el mismo historial | El efecto externo previsto tras una o muchas llamadas |
| ¿Por qué lo necesita Durable Workflow? | El replay debe reconstruir el mismo recorrido del workflow | Los intentos repetidos no deben duplicar efectos secundarios |
| ¿Dónde corresponde? | En el código de workflow y de orquestación | En las actividades y los sistemas a los que llaman |
| ¿Prohíbe la E/S o la aleatoriedad? | Sí, dentro del código de workflow que se reproduce, salvo que el resultado quede registrado | No; una actividad puede usar E/S, la hora o la aleatoriedad y aun así hacer que su efecto sea seguro de repetir |

## Las propiedades son independientes {#the-properties-are-independent}

### Determinista pero no idempotente {#deterministic-but-not-idempotent}

Considera una operación que incrementa un contador:

```text
increment(counter):
    counter.value = counter.value + 1
```

Con el mismo valor inicial del contador, esta operación siempre hace el mismo cálculo, así que es determinista. No es idempotente: llamarla dos veces incrementa el contador dos veces, mientras que llamarla una vez lo incrementa una sola vez.

### Idempotente pero no determinista {#idempotent-but-not-deterministic}

Ahora considera una actividad que pone un pedido en un estado conocido pero usa una espera aleatoria entre reintentos al contactar con el servicio:

```text
archive(order_id):
    wait(random_backoff())
    PUT /orders/{order_id}/status {"status": "archived"}
```

El momento y el número de intentos internos pueden variar, así que esta implementación no es determinista. Aun así, la operación puede ser idempotente: tras una llamada correcta o varias, el pedido queda archivado. La respuesta, la latencia y el recorrido interno no tienen por qué ser idénticos; el efecto externo previsto sí.

## Por qué el código de workflow debe ser determinista {#why-workflow-code-must-be-deterministic}

Cada tarea de workflow entrega a un worker el historial confirmado de la ejecución, y el SDK reconstruye el estado de la orquestación reproduciéndolo con replay. Con la misma entrada de workflow y el mismo historial, el código de workflow debe programar las mismas actividades, temporizadores y esperas en el mismo orden. Una lectura del reloj, un valor aleatorio, una consulta en vivo a la base de datos o una respuesta de red dentro del cuerpo del workflow pueden elegir otra rama durante el replay y hacer que las nuevas decisiones no coincidan con el historial.

Mueve esas operaciones a actividades, o usa un helper de workflow que registre el valor en el historial. Así, el replay devuelve el resultado registrado de la actividad o del efecto secundario en lugar de volver a realizar la operación externa. El determinismo no exige que cada invocación de actividad produzca una respuesta universal e intemporal; exige que la orquestación reproducida tome decisiones que coincidan con su historial registrado.

Consulta [Restricciones de workflows](./workflow-constraints.md) para las reglas de autoría y [Cómo funciona](../how-it-works.md) para el modelo de replay.

Para las reglas específicas de Rust sobre `HashMap`, el reloj, la aleatoriedad y el orden de los futures, consulta los [sustitutos durables](../polyglot/rust.md#rust-determinism-rules). El SDK de Rust 4.5.0 añade [pruebas de actividades y workflows sin Server y replay de historiales registrados](../polyglot/rust.md#offline-testing-and-replay); mantén las pruebas de integración para sus límites de ejecución documentados.

## Por qué las actividades y los efectos secundarios deben ser idempotentes {#why-activities-and-side-effects-must-be-idempotent}

Las actividades cruzan la frontera durable hacia bases de datos, API de pagos, proveedores de correo, almacenamiento de objetos y otros sistemas. El Server puede volver a ejecutarlas tras un fallo, un timeout o la pérdida de un worker, hasta donde lo permita su [política de reintentos](../polyglot/activity-options.md#default-attempts). Un worker puede incluso completar el cambio externo y fallar antes de que el Server reciba su informe.

Diseña el efecto previsto de la actividad para que otro intento sea seguro:

- envía una clave de idempotencia estable a la API remota
- haz upsert por un identificador de negocio durable o por el ID de ejecución de la actividad
- escribe en un objeto o recurso con nombre determinista
- usa una operación idempotente por naturaleza, como fijar un valor o eliminar un recurso conocido

Una clave de idempotencia no hace determinista el código de la actividad ni impide que empiece otro intento. Permite que el sistema externo reconozca que los intentos repetidos representan la misma operación lógica.

Consulta [Restricciones de actividades](./activity-constraints.md), [Modelo de ejecución de actividades](../features/activity-execution-model.md) y [Garantías de ejecución e idempotencia](./execution-guarantees.md) para los contratos de reintento, reentrega e historial durable.

## Una frontera, en todos los SDK {#one-boundary-across-every-sdk}

El mismo diseño se aplica tanto si el worker está escrito en Go como en PHP, Python, Rust o TypeScript:

1. Mantén la orquestación segura ante el replay: con la misma entrada y el mismo historial, emite los mismos comandos durables.
2. Pon las llamadas de red, los relojes, la aleatoriedad y el estado externo mutable detrás de una frontera de actividad.
3. Da a cada actividad con efectos secundarios una identidad estable que el sistema de destino pueda deduplicar.

La sintaxis del lenguaje cambia. La frontera entre determinismo e idempotencia no.
