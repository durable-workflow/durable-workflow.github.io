---
title: Workers Avro JSON y workers estrictos solo JSON
sidebar_label: Workers Avro JSON
description: Ejecuta un worker ligero que lee y escribe Avro JSON en lugar de Avro binario, y un worker estricto al que nunca se le envía binario.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - worker Avro JSON
  - worker solo JSON
  - worker estricto
  - worker sin biblioteca Avro
---

# Workers Avro JSON y workers estrictos solo JSON {#avro-json-and-strict-json-only-workers}

Cada carga útil de Durable Workflow es un valor del
[esquema Avro Value](/docs/polyglot/avro-value-protocol/) fijo. Los SDK oficiales
lo envían y lo reciben como Avro binario, `{"codec":"avro","blob":"…"}`, salvo que
se [adhieran a Avro JSON](#first-party-sdks). Un
worker ligero, como un script en un lenguaje sin biblioteca Avro, puede usar en
su lugar los mismos valores escritos como Avro JSON:

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

Native Server 3.55.0 y posteriores admiten dos tipos de estos workers:

- Un **worker adherido** solicita Avro JSON y escribe Avro JSON. El Server
  envía binario siempre que una respuesta no se puede convertir, así que este
  worker debe seguir pudiendo decodificar Avro binario.
- A un **worker estricto** nunca se le envía Avro binario. El Server le envía
  Avro JSON, o no le envía nada y deja la tarea para un worker que lea binario.
  Un worker estricto no necesita ninguna biblioteca Avro.

El almacenamiento, el historial, las exportaciones y la reproducción siguen
siendo binarios en ambos casos. El Server convierte en el límite HTTP y guarda
los mismos bytes que habría escrito un SDK, con cada mapa en el orden en que lo
envió su escritor. Consulta [Orden de los mapas](#map-order).

## Generar un script con `dw scaffold` {#dw-scaffold}

La forma más rápida de tener un worker estricto es dejar que lo escriba `dw`
2.39.0 o posterior, en bash o en Python solo con la biblioteca estándar:

```bash
dw scaffold worker --lang=python --kind=activity --type=greet --queue=demo
dw scaffold worker --lang=bash --kind=workflow --type=greeting --queue=demo
dw scaffold client --lang=python --type=greeting --queue=demo
```

Tú editas una sola función, `handle()`. El resto del script sigue las reglas de
esta página: se registra como worker estricto, comprueba la confirmación cada
vez que se registra, renueva su lease mientras se ejecuta una actividad y espera
más cada vez que tiene que volver a registrarse. Los scripts necesitan Native
Server 3.74.0 o posterior con los ajustes siguientes activados, como lo están en
`dw server:start-dev`. Un script nombra cualquier ajuste que esté desactivado.
Consulta [Workers y clientes sin SDK](/docs/polyglot/cli-reference/#scaffold)
para ver todas las opciones.

Sigue leyendo para escribir un worker en otro lenguaje o para ver por qué los
scripts hacen lo que hacen.

## Interruptores y capacidades {#switches-and-capabilities}

Cada interruptor es un ajuste de arranque del Server nativo. Todos están
desactivados por defecto y aceptan `true`, `false`, `1` o `0`. Cualquier otro
valor rechaza el arranque, y lo mismo ocurre con un interruptor activado sin los
interruptores que requiere.

| Ajuste | Desde | Qué activa | Requiere |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` | 3.43.0 | `task.arguments` de actividad como Avro JSON en un sondeo provisional de actividad. | — |
| `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED` | 3.55.0 | Avro JSON en lo que escribe un worker de actividad: el `result` de la finalización, el `failure.details` del fallo y los `details` del latido. | — |
| `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` | 3.55.0 | Workers de actividad estrictos. | Los dos interruptores de actividad anteriores |
| `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` | 3.55.0 | Avro JSON en cada carga útil que escribe un worker de workflow: los comandos de finalización y de punto de control de la tarea de workflow, el resultado y los comandos de la continuación de actividad, y el `result_envelope` de la consulta. | — |
| `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED` | 3.55.0 | Cada carga útil de una respuesta de tarea de workflow como Avro JSON: sondeos, páginas de historial, tareas de consulta y de validación de actualizaciones, sondeos encadenados e historial de continuación. | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` |
| `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` | 3.55.0 | Workers de workflow estrictos. | Los dos interruptores de workflow anteriores |

Un worker se adhiere con indicadores planos en el array `capabilities` de
`POST /api/worker/register`:

| Indicador | Significado |
| --- | --- |
| `avro_json_activity_arguments_v2` | Enviar los argumentos de actividad como Avro JSON, con cada mapa en el orden almacenado. Se usa junto con `activity_delivery_release_v1`, el contrato de entrega provisional. |
| `avro_json_workflow_task_responses_v2` | Enviar las respuestas de tareas de workflow como Avro JSON, con cada mapa en el orden almacenado. |
| `avro_json_activity_arguments_v1`, `avro_json_workflow_task_responses_v1` | Las mismas proyecciones, de Servers anteriores a la versión 2. |
| `avro_json_strict_v1` | No enviar nunca Avro binario a este worker. |

Las escrituras no necesitan indicador: con un interruptor de entrada activado,
el Server acepta un sobre `avro-json` en esos miembros de cualquier worker
autenticado. Con el interruptor activado y la autenticación exigida, el
descubrimiento del clúster (`GET /api/cluster/info`) anuncia
`avro_json_activity_worker_input_v1` y `avro_json_workflow_worker_input_v1` en
`capabilities`, y los descriptores `avro_json_activity_arguments` y
`avro_json_workflow_task_responses` en `worker_protocol.server_capabilities`.
Un Server que anuncia la versión 2 también anuncia la versión 1, y un worker
lista un indicador de la versión 2 solo cuando se anuncia su descriptor. El modo
estricto no tiene miembro de descubrimiento. Su respuesta de registro es la
única respuesta en la que se apoya un worker.

### Entrada de clientes {#client-input}

Otros interruptores admiten Avro JSON de los clientes que envían señales,
actualizaciones y mensajes de flujo. Son independientes de los interruptores de
workers y entre sí.

| Ajuste | Desde | Ruta y miembro | Miembro de descubrimiento |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` | 3.53.0 | `input` en `POST /api/workflows/{id}/signal/{name}` | `avro_json_signal_input_v1` |
| `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` | 3.54.0 | `input` en `POST /api/workflows/{id}/runs/{runId}/signal/{name}` | `avro_json_selected_run_signal_input_v1` |
| `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` | 3.54.0 | `signal_input` en `POST /api/workflows/{id}/signal-with-start/{name}`. El `input` de inicio sigue siendo binario. | `avro_json_signal_with_start_input_v1` |
| `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` | 3.56.0 | `input` en `POST /api/workflows/{id}/update/{name}` y `POST /api/workflows/{id}/runs/{runId}/update/{name}` | `avro_json_update_input_v1` |
| `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` | 3.56.0 | `input` en `POST /api/workflows/{id}/message-streams/{stream}/messages` | `avro_json_message_stream_input_v1` |

Cada miembro de descubrimiento aparece en `capabilities` solo mientras su
interruptor está activado y la autenticación se exige. Sin él, envía Avro
binario en esa ruta. El llamante debe autenticarse como operador o admin. El
controlador de autenticación `none` recibe `403 avro_json_requires_identity`.

- **Claves.** Las señales y las actualizaciones necesitan un `request_id`. Un
  mensaje de flujo se identifica por su `message_id`.
- **Rechazos.** La entrada mal formada, con nombres duplicados o con miembros
  repetidos se rechaza con `422` antes de escribir nada.
- **Reintentos.** Las señales y las actualizaciones comparan valores tipados,
  así que un reintento en cualquiera de las dos codificaciones, con cualquier
  orden de mapa, devuelve el recibo original. Un mensaje de flujo compara los
  bytes almacenados: Avro JSON y binario con el mismo orden de mapa son el mismo
  mensaje, pero el mismo mapa en otro orden con el mismo `message_id` es
  `409 message_identity_conflict`, en cualquiera de las dos codificaciones.
- **Signal-with-start.** La clave abarca el nombre de la señal, los argumentos
  tipados de la señal y el tipo de workflow, nunca la entrada de inicio. Un
  reintento con otra entrada de inicio devuelve los recibos originales, y la
  ejecución conserva su primera entrada. Usa un `request_id` nuevo para un
  inicio distinto.

## Orden de los mapas {#map-order}

El orden almacenado de un mapa es el orden en que lo envió su escritor, en
cualquiera de las dos codificaciones. Un blob binario se almacena tal como se
envió. Avro JSON se almacena con las entradas de cada mapa en el orden de los
miembros del objeto JSON, a cualquier profundidad. Toda respuesta Avro JSON
escribe los miembros de cada mapa en el orden de las entradas del binario
almacenado.

Así, un workflow que registra un efecto secundario o el resultado de una
actividad local `{"b": 1, "a": 2}` lee primero `b` en cada reproducción, tanto
con un worker binario como con un worker Avro JSON. Una ejecución puede pasar
de uno a otro, en una flota mixta o tras una reversión, y sus mapas conservan un
solo orden.

- **Lectura.** Conserva los miembros en el orden recibido. El módulo `json` de
  Python y `json_decode` de PHP lo hacen. Un worker que convierte Avro JSON de
  vuelta a binario escribe los miembros en ese orden y recupera los bytes
  almacenados.
- **Escritura.** Envía los miembros en el orden de tu mapa. No los ordenes.
- **Versión 2.** Los descriptores `avro_json_workflow_task_responses_v2` y
  `avro_json_activity_arguments_v2` son la promesa del Server de este orden, en
  ambos sentidos. Registra los indicadores de la versión 2 cuando se anuncien.
  Los Servers hasta Native 3.56.0 escribían la entrada Avro JSON en el orden de
  claves UTF-8, así que en esos Servers un worker cuyos mapas conservan el orden
  de inserción debe escribir como binario los valores que relee en el proceso,
  como los resultados de efectos secundarios y de actividades locales.
- **JSON simple.** El orden se conserva en los sobres de carga útil. El `output`
  en JSON simple de `GET /api/workflows/{id}` muestra ordenadas las claves de un
  mapa.
- **Reintentos.** Un reintento debe enviar sus mapas en el orden de la primera
  solicitud: los mensajes de flujo y las finalizaciones de tareas de workflow
  comparan los bytes almacenados.

## Tres condiciones {#three-gates}

A un worker se le envía Avro JSON, o se le trata como estricto, solo cuando se
cumplen las tres condiciones:

1. **El interruptor del Server** para esa superficie está activado.
2. **El worker se autentica** con una credencial de worker, operador o
   administrador. Con el driver de autenticación `none` no se convierte nada y
   se rechaza un registro estricto.
3. **La fila de registro guarda el indicador** para la encarnación actual, y la
   solicitud lleva el `registration_token` de ese registro en su cuerpo JSON.
   Una solicitud sin el token recibe la respuesta en binario, y se rechaza el
   sondeo de un worker estricto que no lo lleve.

Nada más otorga esta autorización: ni una cabecera de solicitud, ni un resultado
de descubrimiento, ni un recibo de sondeo guardado, ni un digest de capacidades.

## Registrar un worker estricto {#registering-a-strict-worker}

Los indicadores que necesita un registro estricto dependen de lo que ejecuta:

| El registro lista | Indicadores |
| --- | --- |
| Solo tipos de actividad | `avro_json_strict_v1`, `avro_json_activity_arguments_v2` (o `_v1`), `activity_delivery_release_v1` |
| Solo tipos de workflow | `avro_json_strict_v1`, `avro_json_workflow_task_responses_v2` (o `_v1`) |
| Ambos | Los cuatro, y los dos interruptores estrictos activados |

Un Server anterior a la versión 2 rechaza con `missing_capability` un registro
estricto que lista solo los indicadores de la versión 2, así que el worker nunca
consulta un Server que pueda ordenar sus mapas.

Un registro estricto solo se acepta cuando el Server puede cumplir su promesa
en todas las rutas que usa ese tipo de worker. En caso contrario, el Server
responde `409` con `reason: "avro_json_strict_unavailable"`, no escribe ningún
registro e indica la condición en `detail`:

| `detail` | Condición |
| --- | --- |
| `strict_switch_off` | El interruptor estricto que necesita el registro está desactivado. |
| `identity_required` | Se usa el driver de autenticación `none`. |
| `workflow_phase_reserved` | El registro lista tipos de workflow y solo está activado el interruptor estricto de actividad. |
| `missing_capability` | Falta un indicador de la tabla anterior. |
| `task_delivery_offers_unsupported` | Los indicadores incluyen `task_delivery_offers`. Las ofertas entregan binario. |
| `worker_sessions_unsupported` | El manifiesto de capacidades declara `worker_sessions` como admitido. La entrega por sesiones no tiene forma Avro JSON. |

Una respuesta de registro aceptada lleva la confirmación estricta. Con solo el
interruptor estricto de actividad activado, es:

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 1, "phase": "activity"}}
```

Con el interruptor estricto de workflow activado, es la versión 2. `phase` es
`workflow` cuando el registro lista tipos de workflow y `activity` en caso
contrario, y `phases` lista todas las fases que atiende este Server:

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 2, "phase": "workflow", "phases": ["activity", "workflow"]}}
```

**No sondees a menos que la respuesta lleve esta confirmación**, con
`capability` igual a `avro_json_strict_v1`. Compruébala en cada registro,
incluido un nuevo registro tras un reinicio del Server o un despliegue gradual.
La lista `capabilities` de la respuesta no es una confirmación: todo Server
devuelve los indicadores que guardó, incluido un Server anterior que no conoce
el modo estricto y enviaría binario. Un Server anterior no envía el miembro
`avro_json_strict`, así que un worker que sigue esta regla se detiene antes de
que pueda llegar ninguna carga útil binaria.

## Qué puede esperar un worker estricto {#what-a-strict-worker-can-expect}

**Nunca binario.** Cada carga útil de cada respuesta es
`{"codec":"avro-json","value":…}`. Aun así, un worker debe leer `codec` en cada
carga útil. Si alguna vez una es binaria, por ejemplo tras volver a una versión
anterior, no debe decodificarla. Comprueba `codec`, no la presencia de una clave
`blob`, porque un mapa de tus propios datos puede tener una clave con ese
nombre. El worker libera una entrega de actividad con
`POST /api/worker/activity-tasks/{task_id}/release`, que no necesita carga útil,
y deja de sondear.

**Declinaciones, no fallos.** Una tarea que el worker estricto no puede leer no
se le entrega. El Server devuelve la entrega a la cola sin consumir ningún
intento, y la tarea sigue pendiente y lista para cualquier worker capaz de leer
binario en la misma cola. El modo estricto nunca hace fallar, reintenta, deja
vencer ni descarta trabajo del usuario. Los plazos ordinarios de la tarea siguen
aplicándose, igual que a una tarea que ningún worker sondea.

- Una declinación **transitoria** (contención del códec, una lectura de
  autorización que agota su tiempo de espera, un registro reemplazado durante la
  codificación) deja la tarea sin marcar. Un sondeo posterior puede entregarla.
- Una declinación **determinista** marca la tarea como no apta para el modo
  estricto, con un motivo. Los sondeos estrictos posteriores la omiten antes de
  reclamar, así que no se vuelve a ofrecer a un worker estricto. Una marca de
  presupuesto registra los límites con los que se midió. Cuando un operador los
  aumenta, la tarea vuelve a ofrecerse a los workers estrictos y se marca de
  nuevo si sigue sin caber.

**Sondeos retenidos.** Un sondeo declinado no responde de inmediato. Vuelve a
reclamar, omitiendo las tareas marcadas, hasta que entrega una tarea o termina
su propia espera (`timeout_seconds`, o el valor predeterminado del Server). Tras
una declinación transitoria, espera brevemente antes de volver a reclamar. Una
respuesta vacía es un sondeo vacío normal, nunca una señal para volver a sondear
de inmediato.

**Las tareas de workflow se comprueban al reclamarlas.** Antes de que un worker
de workflow estricto obtenga la lease de una tarea de workflow, el Server lee
todo el historial de la ejecución y comprueba que cada carga útil se convierte
dentro de los límites. Por tanto, un worker estricto nunca tiene una lease cuya
página de historial posterior no pueda leer. Las tareas de consulta y de
validación de actualizaciones se comprueban igual, con sus propios argumentos.
Una que no puede leer se omite sin marca y la responde un worker capaz de leer
binario, o termina al vencer su propio plazo.

**Marcas visibles.** Una tarea no apta para el modo estricto aparece en tres
lugares:

- **Descripción.** La entrada de una actividad en
  `GET /api/workflows/{id}/runs/{runId}/activities` lleva
  `"avro_json_strict": {"eligible": false, "reason": "…"}`. La tarea de
  workflow lista de una ejecución aparece en `GET /api/workflows/{id}/runs/{runId}` como
  `"avro_json_strict": {"workflow_task": {"eligible": false, "reason": "…", "task_id": "…"}}`.
- **Diagnóstico de colas de tareas.** `GET /api/task-queues/{name}` lleva
  `avro_json_strict` con `ineligible_ready_activity_tasks`,
  `ineligible_ready_workflow_tasks` y un recuento por motivo.
- **Métrica.** `GET /metrics` lleva
  `dw_avro_json_strict_declines_total{reason}`, que cuenta cada declinación,
  transitoria (`reason="transient"`) o determinista.

| `reason` | Causa | Qué aumenta el límite |
| --- | --- | --- |
| `arguments_not_inline` | Los argumentos de la tarea son una referencia a una carga útil externa u otro sobre que no está en línea. | — |
| `arguments_not_value` | Los argumentos no son un único Value completo en línea, por ejemplo una trama protegida. | — |
| `arguments_over_budget` | El sobre binario o Avro JSON de los argumentos supera el límite en línea, o la respuesta supera `DW_MAX_PAYLOAD_BYTES`. | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` o `DW_MAX_PAYLOAD_BYTES` |
| `response_over_budget` | La respuesta cabe en `DW_MAX_PAYLOAD_BYTES`, pero no en el espacio que queda tras las cabeceras de digest de capacidades del worker. En una tarea de workflow, su primera página, reducida a un solo evento, sigue sin caber. | `DW_MAX_PAYLOAD_BYTES`, o cabeceras de digest más pequeñas |
| `history_not_inline` | Una carga útil del historial de la ejecución es una referencia externa u otro sobre que no está en línea. | — |
| `history_not_value` | Una carga útil del historial no es un único Value completo en línea, por ejemplo una trama protegida. | — |
| `history_over_budget` | Una carga útil del historial o un evento del historial supera el límite en línea o el presupuesto de la página de historial. | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` o `DW_MAX_PAYLOAD_BYTES` |
| `transient` | Solo en la métrica: una declinación que un sondeo posterior puede no repetir. | — |

La diferencia entre los dos motivos de presupuesto importa al dimensionar los
límites. `arguments_over_budget` significa que la propia carga útil es demasiado
grande como Avro JSON. `response_over_budget` significa que la carga útil cabe y
que solo la respuesta completa, con las cabeceras de digest del propio worker,
no cabe.

**Otras rutas.**

- Las ofertas y las sesiones de worker se rechazan en el registro. Una
  reclamación para un registro estricto que no procede de su propio sondeo
  estricto, como un sondeo de actividad encadenado a una finalización, se
  rechaza con
  `409 avro_json_strict_route_unsupported`.
- Una página `…/history` de un worker estricto que no puede enviarse como Avro
  JSON se rechaza con `503 avro_json_strict_unavailable`
  (`detail: "projection_unavailable"`). Vuelve a pedir la página.
- La finalización se confirma primero. Si su sondeo de workflow encadenado no se
  puede convertir, la tarea vuelve a la cola y la respuesta llega sin
  `workflow_poll`. Sondea como de costumbre.
- Una continuación de actividad cuya tarea de workflow reanudada no puede leer
  el worker estricto se declina con `reason: "avro_json_projection"`, y el
  resultado de la actividad se registra como de costumbre. El historial de
  continuación que no se puede convertir responde `eligible: false` con el mismo
  motivo. Admitir una actividad registra `ActivityStarted`, así que antes de una
  continuación de versión 2 un worker estricto lee `history_through_sequence` y
  `history_last_event_id` del historial de continuación.

Mantén al menos un worker capaz de leer binario en cada cola que atiendan
workers estrictos. Si una cola solo tiene workers estrictos, una tarea marcada
espera, de forma visible, hasta que sondea un worker capaz de leer binario o un
operador aumenta los límites.

## Despliegue y reversión {#rollout-and-rollback}

Despliega en orden de dependencias:

1. Actualiza todos los nodos del Server a Native 3.55.0 o posterior, con todos
   los interruptores desactivados.
2. Activa los interruptores de entrada, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`
   y `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`. Un worker que lee Avro JSON
   debe poder escribirlo.
3. Activa los interruptores de respuesta, `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`
   y `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`. Los workers adheridos
   reciben ahora Avro JSON, con binario como alternativa.
4. Activa los interruptores estrictos, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED`
   y `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`.
5. Inicia los workers estrictos, manteniendo un worker capaz de leer binario en
   cada cola.

Cada paso es un reinicio con el nuevo entorno. El arranque rechaza un
interruptor cuyos requisitos están desactivados, así que en un nodo no se puede
dar un paso fuera de orden. En un clúster, termina cada paso en todos los nodos
antes del siguiente: un sondeo estricto que llega a un nodo con su interruptor
desactivado se rechaza con `strict_switch_off`, y no se envía nada binario.

Revierte en orden inverso, reiniciando sobre la misma base de datos:

1. Desactiva los interruptores estrictos. Los sondeos de un registro estricto
   guardado se rechazan con `409 avro_json_strict_unavailable`
   (`strict_switch_off`) antes de cualquier reclamación, y un registro nuevo se
   rechaza al registrarse. Las marcas se quedan en sus tareas y se ignoran: los
   workers binarios reclaman todas las tareas, marcadas o no.
2. Desactiva los interruptores de respuesta. Los workers adheridos vuelven a
   recibir binario.
3. Detén los workers que escriben Avro JSON y después desactiva los
   interruptores de entrada. Con un interruptor de entrada desactivado, un sobre
   `avro-json` en sus miembros se rechaza con `422` y no escribe nada.

No hay que convertir filas en ninguna dirección. Un Server anterior a 3.55.0 no
envía confirmación estricta, así que un worker estricto que la comprueba nunca
lo sondea.

## SDK oficiales {#first-party-sdks}

Los SDK escriben y leen Avro binario de forma predeterminada. Cada uno puede
adherirse a Avro JSON en las rutas que anuncia un Server. Usa estas versiones o
posteriores:

| SDK | Versión | Opción |
| --- | --- | --- |
| Go | v1.4.0 | `client.Config{AvroJSON: true}` para un cliente y `worker.Config{AvroJSON: true}` para un worker |
| PHP | 3.57.0 | `new Client(..., avroJson: true)`. Un `Worker` usa la configuración de su cliente. El puente de Laravel lee `DURABLE_WORKFLOW_AVRO_JSON` y el bundle de Symfony lee `durable_workflow.avro_json`. |
| Python | 2.49.0 | `Client(..., avro_json=True)`. Un `Worker` usa la configuración de su cliente. |
| Rust | 5.16.0 | `Client::builder(url).avro_json(true)`. Un `Worker` usa la configuración de su cliente. |
| TypeScript | 0.1.1 | `avroJson: true` en las opciones de un `Client` o un `Worker` |

La opción llegó por primera vez en Go v1.1.0, PHP 3.55.0, Python 2.47.0 y Rust
5.15.0. PHP 3.55.0 y Python 2.47.0 ordenan los mapas de las respuestas de
tareas de workflow que leen como Avro JSON, y PHP 3.55.1 y Python 2.47.1 leen
esas respuestas en binario. Actualízalos antes de activar
`DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`.

Un SDK adherido hace cuatro cosas:

- **Lee el descubrimiento.** Solo envía Avro JSON en una ruta cuyo miembro se
  anuncia: señales y actualizaciones con un `request_id`, el `signal_input` de
  signal-with-start, los mensajes que se añaden a flujos y las escrituras de un
  worker. La entrada de inicio y los argumentos de consulta no tienen
  interruptor, así que siguen siendo binarios. Las cargas útiles protegidas y
  las referencias externas nunca se convierten. Los SDK de PHP y Python también
  mantienen en binario los resultados de efectos secundarios y de actividades
  locales, porque el código del workflow ya leyó esos valores en su propio
  orden de claves.
- **Pide respuestas Avro JSON en el orden almacenado.** Cada SDK registra
  `avro_json_workflow_task_responses_v2` cuando el Server lo anuncia, como
  hacen Native 3.57.0 y posteriores
  ([Server #1794](https://github.com/durable-workflow/server/issues/1794)).
  Convierte de nuevo a binario cada carga útil Avro JSON que recibe, en el
  orden en que llegaron sus miembros, así que tiene los bytes almacenados,
  igual que un worker binario, antes de que la vean el código del workflow, la
  reproducción o las comprobaciones del historial
  ([Orden de los mapas](#map-order)). Los Servers hasta Native 3.56.0 solo
  anuncian la versión 1 y almacenaban la entrada Avro JSON ordenada por claves.
  Con ellos, los SDK de PHP y Python, cuyos mapas mantienen el orden de
  inserción, no registran nada y leen binario. Los SDK de Go y Rust, cuyos
  mapas siempre están ordenados, registran en su lugar
  `avro_json_workflow_task_responses_v1`.
- **Pide argumentos de actividad en Avro JSON.** Los argumentos de actividad
  llegan como Avro JSON solo en un sondeo provisional de actividad, así que
  esto requiere la entrega provisional de actividades
  (`activity_delivery_release_v1`). Todo worker de SDK con actividades la
  negocia de forma predeterminada, esté o no activada la opción: Go desde
  v1.4.0, PHP desde 3.57.0 y Python desde 2.49.0, como ya hacía Rust. El worker
  admite cada entrega antes de que se ejecute la actividad. Un worker que se
  está cerrando libera una entrega que no ha empezado, y una reserva sin
  respuesta caduca en el Server; en ambos casos el siguiente worker la ejecuta
  como intento 1, sin que se registre ningún fallo ni reintento. Con la opción
  activada, el SDK registra entonces `avro_json_activity_arguments_v2` donde el
  Server lo anuncia, como hacen Native 3.57.0 y posteriores con
  `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` activado. Convierte de nuevo los
  argumentos a binario en el orden de sus miembros antes de que la actividad
  los lea. En los Servers que anuncian solo la versión 1, los SDK de Go y Rust
  registran `avro_json_activity_arguments_v1` y los SDK de PHP y Python no
  registran nada. Una actividad lee los mismos valores que en un worker
  binario. En PHP y Python, `{"b":1,"a":2}` llega a la actividad como `b, a`.
  Los mapas de Go y Rust no tienen un orden de miembros propio.
- **Recurre a binario por su cuenta.** Si una carga útil no se puede convertir
  localmente, el SDK envía binario. Si un Server responde `422` con
  `unsupported_payload_codec`, por ejemplo un nodo cuyo interruptor sigue
  desactivado durante un despliegue gradual, el SDK reenvía la misma solicitud
  una vez como binario, con la misma clave o lease. Ese `422` no escribió nada,
  así que el reenvío es la primera escritura. Después, la ruta sigue en binario
  hasta que el SDK vuelve a leer el descubrimiento.

Los workers de los SDK son workers adheridos, nunca workers estrictos.
Conservan su códec binario, así que la alternativa binaria del Server siempre
les llega. El modo estricto es para workers sin biblioteca Avro, como el del
ejemplo siguiente.

Los resultados, los historiales y las exportaciones son los mismos tanto si un
SDK se ha adherido como si no, así que activar o desactivar la opción no
requiere migración ni afecta a la reproducción.

## Ejemplo: workers de Python con la biblioteca estándar {#example-standard-library-python-workers}

Esta versión más corta de lo que escribe [`dw scaffold`](#dw-scaffold) muestra
las solicitudes que hace un worker estricto. Omite la renovación de la lease,
los reintentos tras perder la conexión y el cierre ordenado, así que usa los
scripts generados para el trabajo real.

Estos workers solo usan la biblioteca estándar de Python: ni el módulo `avro`
ni `fastavro`. El worker de actividad ejecuta `greet`. El worker de workflow
ejecuta `greeting`, que programa `greet` con la entrada del workflow y se
completa con el resultado de la actividad. Ninguno recibe nunca Avro binario.
Registran los indicadores de la versión 2, así que necesitan Native Server
3.57.0 o posterior.

Inicia un Server con todos los interruptores activados. La imagen publicada
guarda sus datos en SQLite dentro del contenedor:

```bash
docker run --rm -p 8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED=true \
  -e DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED=true \
  %%artifact.serverDockerHubImage%%
```

Guarda los helpers compartidos como `strict_json.py`. Convierten entre valores de
Python y Avro JSON, y registran un worker solo cuando el Server confirma el modo
estricto:

```python
"""Avro JSON helpers and a strict worker's HTTP client, standard library only."""
import http.client
import json
import os
import time
import urllib.parse
import uuid

SERVER = urllib.parse.urlparse(os.environ.get("DW_SERVER_URL", "http://localhost:8080"))
TOKEN = os.environ["DW_AUTH_TOKEN"]
QUEUE = os.environ.get("DW_TASK_QUEUE", "json-only")
P = "durable_workflow.protocol."


def call(path, body):
    """POST a worker-protocol request and return (status, answer)."""
    connection = http.client.HTTPConnection(SERVER.hostname, SERVER.port or 80, timeout=60)
    connection.request("POST", path, body=json.dumps(body), headers={
        "authorization": "Bearer " + TOKEN, "content-type": "application/json",
        "accept": "application/json", "x-namespace": "default",
        "x-durable-workflow-protocol-version": "1.20"})
    response = connection.getresponse()
    raw = response.read().decode()
    return response.status, (json.loads(raw) if raw else None)


def register(body, phase):
    """Register, and refuse to poll without the strict confirmation."""
    # Strict workers declare no worker sessions: their delivery is binary.
    body["capability_manifest"] = {feature: {"supported": False, "minimum_protocol_version": "1.18"}
                                   for feature in ("local_activities", "worker_sessions", "sticky_execution")}
    status, answer = call("/api/worker/register", body)
    assert status == 201, (status, answer)
    confirmation = answer.get("avro_json_strict") or {}
    if confirmation.get("capability") != "avro_json_strict_v1" or confirmation.get("phase") != phase:
        raise SystemExit(f"no strict confirmation, so no poll: {answer}")
    return answer["registration_token"]


def poll(kind, registration, token):
    """Poll once and return (task, token). A stale registration registers again,
    which checks the strict confirmation again."""
    status, answer = call(f"/api/worker/{kind}-tasks/poll", {
        "worker_id": registration["worker_id"], "task_queue": QUEUE, "timeout_seconds": 30,
        "poll_request_id": str(uuid.uuid4()), "registration_token": token})
    assert status == 200, (status, answer)
    if answer.get("poll_status") == "stale_worker_registration":
        time.sleep(5)
        return None, register(registration, kind)
    return answer.get("task"), token


def binary_payloads(node):
    """Paths of binary Avro payloads in an answer. A strict worker gets none."""
    found = []
    if isinstance(node, dict):
        if node.get("codec") == "avro":
            return ["$"]
        for key, value in node.items():
            # The Server describes its features under this key, and some of the
            # descriptions name the codec "avro". They aren't payloads.
            if key != "server_capabilities":
                found += [f"{key}.{path}" for path in binary_payloads(value)]
    elif isinstance(node, list):
        for index, value in enumerate(node):
            found += [f"{index}.{path}" for path in binary_payloads(value)]
    return found


def decode(envelope):
    """An {"codec":"avro-json","value":...} envelope as a Python value."""
    assert envelope["codec"] == "avro-json", envelope
    return _from_datum(envelope["value"])


def _from_datum(datum):
    inner = datum["value"]
    if inner is None:
        return None
    (branch, record), = inner.items()
    kind = branch[len(P):]
    if kind == "BooleanValue":
        return record["boolean"]
    if kind == "LongValue":
        return int(record["long"])
    if kind == "DoubleValue":
        return float(record["double"])
    if kind == "StringValue":
        return record["string"]
    if kind == "BytesValue":
        return record["bytes"].encode("latin-1")
    if kind == "ArrayValue":
        return [_from_datum(item) for item in record["items"]]
    if kind == "MapValue":
        return {key: _from_datum(item) for key, item in record["entries"].items()}
    raise ValueError(f"unknown Value branch {branch}")


def encode(value):
    """A Python value as an {"codec":"avro-json","value":...} envelope."""
    return {"codec": "avro-json", "value": _to_datum(value)}


def _to_datum(value):
    if value is None:
        return {"value": None}
    if isinstance(value, bool):
        return {"value": {P + "BooleanValue": {"boolean": value}}}
    if isinstance(value, int):
        return {"value": {P + "LongValue": {"long": value}}}
    if isinstance(value, float):
        return {"value": {P + "DoubleValue": {"double": value}}}
    if isinstance(value, str):
        return {"value": {P + "StringValue": {"string": value}}}
    if isinstance(value, bytes):
        return {"value": {P + "BytesValue": {"bytes": value.decode("latin-1")}}}
    if isinstance(value, (list, tuple)):
        return {"value": {P + "ArrayValue": {"items": [_to_datum(item) for item in value]}}}
    if isinstance(value, dict):
        return {"value": {P + "MapValue": {"entries": {str(key): _to_datum(item) for key, item in value.items()}}}}
    raise TypeError(f"{type(value).__name__} has no Value branch")
```

Guarda el worker de actividad como `activity_worker.py`:

```python
"""A strict activity worker: it never receives binary Avro."""
import uuid

from strict_json import QUEUE, binary_payloads, call, decode, encode, poll, register

registration = {
    # One ID per process. Two processes that share one take each other's work.
    "worker_id": f"json-only-activities-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": [], "supported_activity_types": ["greet"],
    "capabilities": ["avro_json_strict_v1", "avro_json_activity_arguments_v2", "activity_delivery_release_v1"],
}
token = register(registration, phase="activity")
print("registered for greet", flush=True)

while True:
    task, token = poll("activity", registration, token)
    if not task:
        continue  # an empty answer is an ordinary empty poll
    path = f"/api/worker/activity-tasks/{task['task_id']}"
    fence = {"lease_owner": task["lease_owner"], "activity_attempt_id": task["activity_attempt_id"],
             "registration_token": token}
    if binary_payloads(task):
        # Never decode binary: release the delivery and stop polling.
        call(path + "/release", fence)
        raise SystemExit("binary payload: released and stopped")
    status, admitted = call(path + "/admit", fence)
    assert status == 200, (status, admitted)
    name, = decode(task["arguments"])
    status, done = call(path + "/complete", {**fence, "result": encode(f"Hello, {name}!")})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["activity_type"], "for", name, flush=True)
```

Guarda el worker de workflow como `workflow_worker.py`:

```python
"""A strict workflow worker: it reads and writes Avro JSON only."""
import uuid

from strict_json import QUEUE, binary_payloads, call, poll, register

registration = {
    "worker_id": f"json-only-workflows-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": ["greeting"], "supported_activity_types": [],
    "capabilities": ["avro_json_strict_v1", "avro_json_workflow_task_responses_v2"],
}
token = register(registration, phase="workflow")
print("registered for greeting", flush=True)


def history(task):
    """Every history event of the task, following the page token."""
    events, page_token = list(task.get("history_events", [])), task.get("next_history_page_token")
    while page_token:
        status, page = call(f"/api/worker/workflow-tasks/{task['task_id']}/history", {
            "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
            "next_history_page_token": page_token, "registration_token": token})
        assert status == 200 and not binary_payloads(page), (status, page)
        events += page["history_events"]
        page_token = page.get("next_history_page_token")
    return events


while True:
    task, token = poll("workflow", registration, token)
    if not task:
        continue
    assert not binary_payloads(task), "a strict worker is never sent binary"
    completed = [event for event in history(task) if event["event_type"] == "ActivityCompleted"]
    if completed:
        # The activity's result is already an Avro JSON envelope: return it.
        commands = [{"type": "complete_workflow", "result": completed[-1]["payload"]["result"]}]
    else:
        # The workflow's arguments are already Avro JSON: pass them on.
        commands = [{"type": "schedule_activity", "activity_type": "greet", "arguments": task["arguments"]}]
    status, done = call(f"/api/worker/workflow-tasks/{task['task_id']}/complete", {
        "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
        "commands": commands, "registration_token": token})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["workflow_id"], "with", commands[0]["type"], flush=True)
```

Ejecuta cada worker en su propio terminal, en el directorio que contiene los
tres archivos:

```bash
export DW_AUTH_TOKEN=dev-token
python3 activity_worker.py
```

```bash
export DW_AUTH_TOKEN=dev-token
python3 workflow_worker.py
```

`DW_SERVER_URL` (por defecto `http://localhost:8080`) y `DW_TASK_QUEUE`
(por defecto `json-only`) seleccionan otro Server u otra cola. Inicia un
workflow y lee su resultado:

```bash
curl -sS -X POST http://localhost:8080/api/workflows \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2' \
  -H 'Content-Type: application/json' \
  -d '{"workflow_id":"hello-ada","workflow_type":"greeting","task_queue":"json-only","input":["Ada"]}'

curl -sS http://localhost:8080/api/workflows/hello-ada \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2'
```

El `status` de la ejecución es `completed` y su `output` es `Hello, Ada!`. Los
workers imprimen:

```text
registered for greet
completed greet for Ada
```

```text
registered for greeting
completed hello-ada with schedule_activity
completed hello-ada with complete_workflow
```

Un worker de workflow real reproduce todo el historial en cada tarea, como hace
un SDK. Este solo busca el resultado de la actividad, lo que basta para un
workflow de dos pasos.

## Contratos {#contracts}

El repositorio del Server contiene los contratos normativos:

- [Modo estricto de Avro JSON](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)
- [Argumentos Avro JSON en sondeos provisionales de actividad](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-activity-poll.md)
- [Respuestas de tareas de workflow en Avro JSON](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-workflow-task-responses.md)
- [Entrada de Avro JSON](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-ingress.md), para la entrada de workers, señales, actualizaciones y flujos

## Guías relacionadas {#related-guides}

- [Protocolo de workers](/docs/polyglot/worker-protocol/) define los sondeos,
  leases y finalizaciones que usan estos workers.
- [Protocolo Avro Value](/docs/polyglot/avro-value-protocol/) define el
  esquema Value que llevan ambas codificaciones.
- [Referencia de configuración de Server](/docs/polyglot/server-config-reference/#native-server-3x)
  enumera todos los ajustes del Server nativo.
