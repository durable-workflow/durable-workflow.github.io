---
sidebar_position: 5
description: Los límites por ejecución que aplica el Durable Workflow Server al trabajo pendiente, los payloads, el memo, los atributos de búsqueda, las transacciones de historial y el tamaño de las peticiones, sus ajustes y cómo se informa de cada rechazo.
---

# Límites estructurales {#structural-limits}

Los límites estructurales acotan lo que una ejecución de workflow puede contener
o escribir de una vez. Protegen al Server frente a un fan-out sin límite, a
payloads demasiado grandes y al crecimiento desmedido de los metadatos. El
Server comprueba cada límite en el punto de entrada del trabajo, antes de
registrar nada, e informa de un rechazo con un tipo de límite legible por
máquina, el valor actual y el límite configurado.

## Límites y ajustes {#limits-and-settings}

| Tipo de límite | Predeterminado | Ajuste | Qué acota |
| --- | --- | --- | --- |
| `pending_activity_count` | 2.000 | `DW_V2_LIMIT_PENDING_ACTIVITIES` | Actividades pendientes o en curso en una ejecución |
| `pending_child_count` | 1.000 | `DW_V2_LIMIT_PENDING_CHILDREN` | Workflows hijos abiertos en una ejecución |
| `pending_timer_count` | 2.000 | `DW_V2_LIMIT_PENDING_TIMERS` | Temporizadores pendientes en una ejecución |
| `pending_signal_count` | 5.000 | `DW_V2_LIMIT_PENDING_SIGNALS` | Señales recibidas que la ejecución aún no ha aplicado |
| `pending_update_count` | 500 | `DW_V2_LIMIT_PENDING_UPDATES` | Actualizaciones aceptadas que la ejecución aún no ha cerrado |
| `payload_size` | 2 MiB | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | Un payload serializado |
| Anidamiento de un payload | 1.024 niveles | Fijo | Listas y mapas unos dentro de otros en un payload |
| `memo_size` | 256 KiB | `DW_V2_LIMIT_MEMO_SIZE_BYTES` | El mapa de memo codificado de una ejecución |
| `history_transaction_size` | 5.000 eventos | `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | Eventos de historial que escribe una finalización de tarea de workflow |
| `history_transaction_bytes` | 128 MiB | `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | Bytes de historial que escribe una finalización de tarea de workflow; el valor predeterminado es cuatro veces el límite de tamaño de la finalización |
| `history_transaction_rows` | 20.000 | `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` | Filas que escribe una finalización de tarea de workflow |
| Tamaño de grupo paralelo | 1.000 | Fijo | Miembros de un grupo paralelo |

Un valor de `0` o inferior desactiva ese límite. El
memo y los atributos de búsqueda también tienen los topes fijos que se describen
abajo.

Una ejecución no tiene un límite fijo de eventos de historial, pero cada paso de una
ejecución larga tarda más. El Server recomienda
[continue-as-new](../features/continue-as-new.md) a los 5.000 eventos
(`DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD`) o con 5 MiB de historial
(`DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`). Lo mejor es continuar tras un número fijo
de pasos; consulta
[Presupuesto de historial](../features/continue-as-new.md#history-budget).

## Aplicación {#enforcement}

### Actividades, hijos y temporizadores pendientes {#pending-activities-children-and-timers}

Cuando una finalización de tarea de workflow programaría una actividad, un
workflow hijo o un temporizador mientras la ejecución ya está en el límite, el
Server rechaza la finalización completa con `422`,
`reason: "structural_limit_exceeded"`, `limit_kind`, `current_value` y
`configured_limit`. No se registra nada de esa finalización. Reproducir la tarea
produce los mismos comandos, así que el rechazo se repite: mantén acotado el
fan-out, por ejemplo procesando los elementos por lotes y esperando a cada lote
antes de programar el siguiente, o moviendo trabajo a workflows hijos.

### Señales y actualizaciones pendientes {#pending-signals-and-updates}

Una señal enviada a una ejecución que ya tiene `pending_signal_count` señales
recibidas se rechaza con `409` y `reason: "structural_limit_exceeded"`. Una
actualización enviada a una ejecución que tiene `pending_update_count`
actualizaciones aceptadas se rechaza con `structural_limit_exceeded`,
`structural_limit_kind`, `structural_limit_value` y
`structural_limit_configured`. La ejecución sigue abierta, y quien llama puede
reintentar cuando el workflow se haya puesto al día.

Una señal o actualización rechazada que se envió con un `request_id` conserva
ese rechazo: reutilizar la clave devuelve el rechazo original, incluso después
de que se libere capacidad. Usa una clave nueva para un intento nuevo. Consulta
[claves de comando](../polyglot/server-api-reference.md#command-keys).

Mantén por debajo de unos 4.900 los [mensajes de flujo](../features/message-streams.md) que
esperan a una ejecución. Un workflow de Go puede leerlos todos en una sola tarea y escribe un
evento por cada uno, y una finalización puede escribir como máximo 5.000 eventos
(`history_transaction_size`).

### Tamaño de payload {#payload-size}

`payload_size` acota un payload serializado, 2 MiB de forma predeterminada:

- Una señal cuyos argumentos superan el límite se rechaza con `409` y
  `structural_limit_exceeded`, y una actualización se rechaza con
  `structural_limit_exceeded`.
- Un resultado de actividad que supera el límite hace fallar la actividad sin
  reintento, con `failure_category = structural_limit`.
- Todo cuerpo de petición está acotado además por `DW_MAX_PAYLOAD_BYTES`, así
  que un inicio o un argumento de comando mayor que eso se rechaza en la
  [frontera de la petición](#server-request-boundary-limits).

Para no superar el límite, guarda los datos grandes en otro lugar y pasa una
referencia, como describe
[Pasar datos](../defining-workflows/passing-data.md#keep-payloads-small), o
activa el [almacenamiento externo de payloads](../features/external-payload-storage.md)
en el namespace. El SDK sube entonces los payloads que superan el umbral del
namespace y registra en el historial un sobre de referencia verificable, de modo
que el límite mide la referencia, no los bytes.

### Tamaño del memo {#memo-size}

El memo de una ejecución tiene topes fijos: como máximo 100 claves, cada valor
de hasta 10.240 bytes una vez codificado y 65.536 bytes en total. `memo_size`
mide el mapa codificado, claves incluidas, y solo puede endurecer el total. Con
su valor predeterminado de 256 KiB, se aplica antes el total fijo.
Un valor puede anidar como máximo 24 listas y mapas.

Un inicio, o un comando `upsert_memo` desde el código de workflow, se comprueba
contra el memo que dejaría la escritura en la ejecución, antes de escribir nada.
Un memo que supera `memo_size` se rechaza con `422`,
`reason: "structural_limit_exceeded"` y `limit_kind: "memo_size"`; uno que
incumple un tope fijo se rechaza con `422` y `workflow_memo_validation_failed`.
Consulta [Memo](../features/memo.md).

### Tamaño de la transacción de historial {#history-transaction-size}

Una finalización de tarea de workflow escribe los eventos, bytes y filas de
historial de todos sus comandos en una sola transacción. Una finalización que
supera cualquier límite de transacción de historial se rechaza con `409`,
`reason: "history_transaction_limit_exceeded"`, `limit_kind`, `current_value` y
`configured_limit`, y no se registra nada de ella. Los eventos leídos durante el
replay no cuentan; solo cuentan los eventos nuevos.

Esto detecta un workflow que programa miles de operaciones en una sola tarea.
Procesa los lotes grandes en fragmentos acotados, para que cada fragmento lo
registre una tarea de workflow distinta.

### Tamaño de los atributos de búsqueda {#search-attribute-size}

Los atributos de búsqueda tienen topes fijos: como máximo 100 atributos en una
ejecución, valores de cadena de hasta 2.048 caracteres, valores keyword y de
lista de keywords de hasta 255 caracteres y 65.536 bytes en total. En un inicio,
cada clave está limitada a `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` bytes (128) y
cada valor de cadena a `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` (2.048). Un
namespace puede registrar como máximo `DW_MAX_SEARCH_ATTRIBUTES` atributos
personalizados (100).

Un inicio o un comando `upsert_search_attributes` se comprueba antes de escribir
nada, y un valor no válido se rechaza con `422` y los campos que fallan.
Consulta [Atributos de búsqueda](../features/search-attributes.md).

## Qué le pasa a una ejecución en un límite {#failure-taxonomy}

La ejecución sigue abierta. Si el Server rechaza los pasos de una tarea de workflow por un
límite, el worker informa de la tarea como fallida, con el límite y lo que la tarea
necesitaba. El Server lo vuelve a intentar por sí solo, y
[la ejecución dice qué está mal](../monitoring.md#invalid-step). Cada intento necesita lo
mismo, así que corrige el código del workflow, por ejemplo con lotes más pequeños. La
ejecución continúa entonces desde donde está.

Un resultado de actividad que supera el límite de payload es distinto: hace fallar la
actividad con `failure_category = structural_limit`, y el workflow lo recibe como
cualquier otro fallo de actividad.

## Límites del Server en la frontera de la petición {#server-request-boundary-limits}

El Server también acota cada petición HTTP antes de cualquiera de las
comprobaciones anteriores. Un cuerpo que supera `DW_MAX_PAYLOAD_BYTES` (2 MiB)
se rechaza con `413` y `reason: "payload_too_large"`, y los límites de campo,
como el del [ID de workflow de 128 caracteres](../defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id),
se rechazan con `422`. Los valores actuales se publican bajo `limits` en
`GET /api/cluster/info`. Consulta la
[referencia de peticiones del Server](../polyglot/server-config-reference.md#server-request-boundary-limits)
y los [límites de campo de los comandos de worker](../polyglot/server-config-reference.md#native-worker-command-name-limits).

### Tamaño de la finalización de tarea de workflow {#workflow-task-completion-size}

Una finalización de tarea de workflow puede ocupar 16 veces
`DW_MAX_PAYLOAD_BYTES`, 32 MiB de forma predeterminada, y el Server anuncia el
valor exacto como `limits.max_workflow_task_completion_bytes`. Una finalización
mayor se rechaza con `413` y `limit_kind: "workflow_task_completion_bytes"`
antes de registrar nada. Los argumentos de cada comando siguen cumpliendo el
límite por payload. Consulta
[Tamaño de la finalización de tarea de workflow](../polyglot/server-config-reference.md#workflow-task-completion-size)
para ver cómo mantenerse dentro del límite.
