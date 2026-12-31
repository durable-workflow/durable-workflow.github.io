---
title: Escribir un worker sin SDK
description: Deja que dw escriba un pequeño worker o cliente en Bash o Python, cambia una función y ejecútalo donde un SDK no encaja. También explica qué debe hacer un worker en otro lenguaje.
tags:
  - workers
  - external-workers
  - polyglot
keywords:
  - worker en Bash
  - worker con script de shell
  - worker Avro JSON
  - worker sin SDK
---

# Escribir un worker sin SDK {#worker-without-sdk}

En una tarea de cron, un paso de CI o un contenedor pequeño a veces no hay sitio
para un [SDK](../capabilities.md). Para esos casos, `dw` escribe un script.
Habla HTTP y JSON, y solo tienes que cambiar una función.

Para todo lo demás, usa un SDK. Un script no admite pasos en paralelo, workflows
hijos, actualizaciones, consultas ni cambios versionados, y tampoco puede hacer
limpieza después de una cancelación.

## Deja que dw lo escriba {#dw-scaffold}

Esto escribe un worker para una actividad, un worker para un workflow que la
llama y un cliente:

```bash
dw scaffold worker --kind=activity --type=greet --queue=demo
dw scaffold worker --kind=workflow --type=greeting --queue=demo
dw scaffold client --type=greeting --queue=demo
```

Inicia el Server y los workers, cada uno en su propia terminal:

```bash
dw server:start-dev
```

```bash
./greet-activity-worker.sh
```

```bash
./greeting-workflow-worker.sh
```

Después, ejecuta el workflow:

```bash
./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

Los scripts de Bash necesitan curl y jq 1.7 o posterior. Con `--lang=python`
obtienes scripts de Python, que solo necesitan Python 3.9 o posterior. El
archivo `avro_json.sh` o `avro_json.py` que aparece al lado forma parte de
ellos, así que cópialo también. `dw scaffold --help` muestra las opciones.

Los scripts se conectan a `dw server:start-dev`. Para otro Server, define
`DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_AUTH_TOKEN` y
`DURABLE_WORKFLOW_NAMESPACE`, y [activa sus ajustes de JSON](#server-settings).

## Cambia la función {#handle}

**El `handle()` de una actividad** recibe los argumentos como un array JSON en
`$1` e imprime el resultado como JSON. Si falla un comando dentro de ella, falla
la actividad, y la salida de error es el mensaje. En Python recibe y devuelve
valores, y una excepción hace fallar la actividad.

**El `handle()` de un workflow** recibe `{"arguments": [...], "results": [...]}`
en `$1`, con un resultado por cada paso terminado. Responde con el paso
siguiente:

| Paso | Su resultado en la siguiente llamada |
| --- | --- |
| `{"activity": "charge", "arguments": [25]}` | Lo que devolvió la actividad |
| `{"signal": "approval"}` | Los argumentos de la señal, por ejemplo `[true]` |
| `{"signal": "approval", "timeout_seconds": 300}` | Lo mismo, o `null` cuando se acaba el tiempo |
| `{"sleep_seconds": 60}` | `null` |
| `{"complete": value}` o `{"fail": "message"}` | El workflow termina |

Este workflow cobra un pedido cuando alguien lo aprueba. Genera sus scripts:

```bash
mkdir approval && cd approval
dw scaffold worker --kind=workflow --type=approval --queue=approvals
dw scaffold worker --kind=activity --type=charge --queue=approvals
dw scaffold client --type=approval --queue=approvals
```

Pon esta función en `approval-workflow-worker.sh`:

```bash
handle() {
  jq -c '.arguments[0] as $order | .results as $results
    | if ($results | length) == 0 then {signal: "approval", timeout_seconds: 300}
      elif $results[0] != [true] then {complete: "not approved"}
      elif ($results | length) == 1 then {activity: "charge", arguments: [$order]}
      else {complete: $results[1]} end' <<<"$1"
}
```

Inicia los dos workers. Después, inicia un pedido y apruébalo:

```bash
./client.sh start order-1 '[25]'
./client.sh signal order-1 approval '[true]'
./client.sh result order-1     # "Hello, 25!", from the example activity
```

El worker vuelve a llamar a `handle()` para los pasos terminados y comprueba que
sigan siendo los mismos. Por eso, decide solo a partir de `$1` y deja el trabajo
lento, como las solicitudes HTTP, a las actividades. Una señal que llega antes
de su paso no se pierde, y una espera continúa cuando el worker vuelve a
iniciarse.

## Conviene saber {#good-to-know}

- **Reintentos.** Una actividad se intenta hasta que termina bien o se rinde con
  `give_up` (Python: `GiveUp`). Si el trabajo no debe hacerse dos veces, como un
  pago, añade `"retry_policy": {"max_attempts": 1}` a su paso.
- **Pasos modificados.** Una ejecución abierta conserva los pasos con los que
  empezó. Si `handle()` da ahora otro, el worker indica qué paso es y deja de
  trabajar en esa ejecución. Vuelve a poner el paso anterior o usa un nuevo tipo
  de workflow.
- **Cancelación.** El worker termina la ejecución de inmediato. Una actividad en
  curso llega hasta el final, pero su resultado se descarta.
- **Números.** `7` es un número entero y `7.0`, uno decimal. Al calcular, jq
  elimina el `.0`. Escribe `jq "$AVRO_JSON .[0] / 2 | double"` para conservarlo.
  La función `double` está en `avro_json.sh`.
- **Los bytes** se escriben como `{"$type": "bytes", "base64": "AP8="}`.
- **Los valores grandes** guardados en [almacenamiento
  externo](../features/external-payload-storage.md) no se pueden leer con estos
  scripts. Se detienen y lo indican. Mantén un worker con SDK en la misma cola y
  él se encargará de esas tareas.

## Ajustes del Server {#server-settings}

`dw server:start-dev` tiene estos ajustes activados. En cualquier otro Server
están desactivados, y el script indica cuál le falta. Pon en `true` los que
correspondan a lo que usas:

| Ejecutas | Ajustes |
| --- | --- |
| Workers de actividades | `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` |
| Workers de workflows | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`, `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` |
| `client.sh signal` | `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` |
| `client.sh update` | `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` |
| `client.sh message` | `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` |

Si tienes varios Servers, defínelos en todos antes de iniciar el primer script.
El Server debe tener un [token](./server.md#authentication). Si se ejecuta sin
él, rechaza estos scripts.

## Un worker en otro lenguaje {#another-language}

El worker de Python generado es un ejemplo completo en dos archivos, con unas
400 líneas en total. Úsalo como modelo. El [protocolo de
workers](./worker-protocol.md) describe cada solicitud. Esto es lo importante
para un worker que solo lee JSON:

1. **Regístralo como estricto,** con `avro_json_strict_v1` en `capabilities`.
   Los workers de actividades añaden `avro_json_activity_arguments_v2` y
   `activity_delivery_release_v1`. Los de workflows añaden
   `avro_json_workflow_task_responses_v2`.
2. **Comprueba la respuesta** en cada registro. Pide tareas solo si contiene
   `avro_json_strict` con la misma capacidad.
3. **Envía el `registration_token`** de esa respuesta en todas las solicitudes.
4. **Admite cada actividad** con `/admit` antes de ejecutarla.
5. **Renueva su lease** cada cinco segundos con `/renew-lease` mientras se
   ejecuta, en paralelo a tu código. En la limpieza de una ejecución cancelada,
   un lease dura como máximo 60 segundos, y menos si la limpieza termina antes. Sin la renovación, el Server inicia
   la actividad otra vez mientras todavía se está ejecutando. Envía también
   `/heartbeat` si el workflow fijó un tiempo de espera de heartbeat.
6. **Lee todas las páginas del historial,** hasta que `next_history_page_token` sea `null`.
7. **Conserva el orden de los miembros de un mapa,** al leer y al escribir. No
   los ordenes.

Un valor tiene este aspecto, con un nombre para cada tipo:

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

El [formato de valores](./avro-value-protocol.md) enumera los tipos. El Server
nunca envía a un worker así un valor que no pueda leer. En ese caso, la tarea
espera a un worker con SDK, y el
[contrato](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)
enumera todos los motivos.

## JSON en los SDK {#first-party-sdks}

Los SDK envían valores binarios. Para ver valores legibles en un proxy o un
registro, activa JSON en el SDK y los ajustes anteriores en el Server. Los datos
guardados no cambian, así que puedes desactivarlo cuando quieras.

| SDK | Opción |
| --- | --- |
| Go | `AvroJSON: true` en `client.Config` y `worker.Config` |
| PHP | `avroJson: true` en `Client` |
| Python | `avro_json=True` en `Client` |
| Rust | `.avro_json(true)` en `Client::builder` |
| TypeScript | `avroJson: true` en `Client` y en `Worker` |
