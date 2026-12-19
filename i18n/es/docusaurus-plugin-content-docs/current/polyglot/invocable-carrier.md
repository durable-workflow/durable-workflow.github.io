---
sidebar_position: 4
title: Transportador HTTP invocable
description: El transportador invocable_http exclusivo de actividades era una asignación de manejadores de PHP Server 2.x que el Server nativo rechaza. Utiliza en su lugar transportadores invocables de llamadas de servicio o un worker de actividades normal.
tags:
  - external-execution
  - invocable-carrier
  - worker-protocol
keywords:
  - transportador invocable
  - invocable_http
  - configuración de ejecutor externo
  - DW_INVOCABLE_CARRIERS_PATH
  - manejador HTTP de actividad
  - sobre de entrada de tarea externa
  - sobre de resultado de tarea externa
---

# Transportador HTTP invocable {#invocable-http-carrier}

:::caution No compatible con el Server nativo

El transportador `invocable_http` exclusivo de actividades que se describe en
esta página, con sus asignaciones de manejadores de actividad, es una función de
PHP Server 2.x. PHP Server 2.x está
[retirado](./server.md#retired-php-server-security). El Server nativo 3.x no
admite asignaciones de manejadores de actividad:

- Se niega a arrancar cuando se define `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` o
  `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`. Consulta
  [Server nativo 3.x](./server-config-reference.md#native-server-3x).
- Su descubrimiento del clúster no publica
  `worker_protocol.invocable_carrier_contract` ni
  `worker_protocol.external_executor_config_contract`, y comunica ambos como
  `false` en `capabilities`.

Para ejecutar trabajo detrás de un endpoint HTTPS en el Server nativo, utiliza
una de las [opciones nativas](#on-the-native-server) que se describen a
continuación.

:::

## En el Server nativo {#on-the-native-server}

### Transportadores invocables de llamadas de servicio {#service-call-invocable-carriers}

A partir de la versión 3.68.0, el Server nativo envía él mismo las solicitudes a
los transportadores invocables para las **llamadas de servicio**: operaciones de
servicio entre espacios de nombres cuyo vínculo de catálogo es
`handler_binding_kind: invocable_http`. El operador enumera los únicos
endpoints a los que puede acceder el Server en un archivo
`durable-workflow.invocable-carriers.config`, indicado por
`DW_INVOCABLE_CARRIERS_PATH`. Cada transportador enumera los espacios de nombres
de destino que pueden usarlo:

```json
{
  "schema": "durable-workflow.invocable-carriers.config",
  "version": 1,
  "auth_refs": {
    "billing-token": {"type": "env", "env": "DW_BILLING_CARRIER_TOKEN"}
  },
  "carriers": {
    "billing-http": {
      "type": "invocable_http",
      "url": "https://carrier.example.com/run",
      "namespaces": ["billing"],
      "auth_ref": "billing-token",
      "timeout_seconds": 30,
      "retry_policy": {"max_attempts": 3, "backoff_seconds": [1, 5]}
    }
  }
}
```

El espacio de nombres de destino publica una operación cuyo `handler_binding`
nombra el transportador, por ejemplo
`{"carrier": "billing-http", "handler": "billing.reconcile-ledger"}`.
Después, el código del workflow o un cliente llama a esa operación. Una vez
admitida la llamada, el Server envía al transportador un `POST` con un sobre
`external-task-input` de tipo `activity_task`, y el sobre `external-task-result`
del transportador completa la llamada o la hace fallar. La entrada del workflow
nunca proporciona un endpoint.

En versiones anteriores a la 3.68.0, o cuando el vínculo no nombra ningún
transportador configurado, una llamada desde el código del workflow falla con
`invocable_carrier_unavailable`, y una llamada de cliente permanece en
`accepted`. Consulta
[Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
en la referencia del Server para conocer las reglas de destino, TLS, secretos,
entrega y límites, y
[Llamadas de servicio entre espacios de nombres](./service-operations.md) para
publicar una operación y llamarla desde código de workflow en Go, PHP, Python o
Rust.

### Un worker de actividades que llama a tu servicio HTTP {#activity-worker-that-calls-your-http-service}

Para mantener el trabajo como un paso de actividad en el workflow, ejecuta un
worker de actividades normal con el SDK de Go, PHP, Python, Rust o TypeScript. Registra una
actividad cuyo código llame a tu servicio HTTP y ejecuta el worker en la cola de
tareas en la que el workflow planifica la actividad. El worker hace sondeo al
Server como cualquier otro worker, se aplican la política de reintentos y los
plazos propios de la actividad, y las credenciales del servicio permanecen en el
worker. Consulta
[Opciones de actividad entre SDKs](./activity-options.md).

### Migrar una asignación de PHP Server 2.x {#moving-a-php-server-2x-mapping}

Elimina `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` y
`DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` antes de arrancar el Server nativo. Para
conservar el endpoint HTTPS, trasládalo a un transportador de llamadas de
servicio:

- Copia el transportador en el archivo de transportadores. Los transportadores y
  los `auth_refs` usan los mismos nombres de campo que en
  `durable-workflow.external-executor.config`. Añade `namespaces` y define
  `auth_ref` en el propio transportador, porque el archivo de transportadores no
  tiene `defaults`, `mappings` ni superposiciones.
- Usa una referencia de autenticación `env`, `token_file` o `hmac_sha256`. El
  Server nativo rechaza `profile`, `mtls` y `signed_headers`.
- Publica una operación de servicio por cada asignación anterior. Pon el
  `handler` de la asignación en el `handler_binding` de la operación y llama a
  la operación desde el workflow en lugar de planificar una actividad.

El endpoint sigue recibiendo un sobre `external-task-input` y devolviendo un
sobre `external-task-result`.

## Transportador de PHP Server 2.x {#php-server-2x-carrier}

El resto de esta página describe el transportador exclusivo de actividades tal
como lo publicaba PHP Server 2.x.

El transportador HTTP invocable fue el primer transportador concreto definido en
la [interfaz de ejecución externa](./external-execution.md). PHP Server 2.x lo
publicaba mediante `GET /api/cluster/info` en
`worker_protocol.invocable_carrier_contract`, con
`schema: durable-workflow.v2.invocable-carrier.contract`, `version: 1` y
`carrier_type: invocable_http`.

Cuando una asignación de manejador configurada se resuelve a un transportador
`invocable_http`, el proceso transportador invoca el endpoint configurado con el
[sobre de entrada de tarea externa](./external-execution.md#published-contract-seams)
independiente del transportador y concilia la respuesta con el
[sobre de resultado de tarea externa](./external-execution.md#published-contract-seams).
Las tareas de workflow, el orden de señales/actualizaciones, la reproducción y
la modificación del historial permanecen en el servidor. El transportador solo
traslada los sobres declarados de entrada y resultado a través de HTTPS.

PHP Server 2.x nunca envió la solicitud HTTP por sí mismo. Validaba la
asignación y la devolvía en la respuesta del sondeo de actividades. Un proceso
que ejecutaras tenía que hacer sondeo de la cola, llamar al endpoint e informar
del resultado, y si nadie hacía sondeo de la cola, la tarea de actividad
esperaba. La entrega a transportadores del Server nativo solo envía llamadas de
servicio, no tareas de actividad.

### Qué es {#what-it-is}

El transportador sirve para trabajo con garantías de actividad que el equipo
operador prefiera alojar como manejador HTTPS en lugar de worker de sondeo largo:

- actividades de mantenimiento y automatización de plataforma alojadas en un
  servicio HTTP interno
- traspasos de integración acotados que ya terminan en un endpoint HTTPS
- manejadores de actividad serverless o en contenedores con una ruta POST por tipo de actividad

La ejecución de la actividad se delega al endpoint configurado. El servidor
conserva la responsabilidad del estado duradero del workflow, el historial y el
contrato de finalización de actividades.

### Alcance exclusivo de actividades {#activity-only-scope}

El manifiesto publicado fija el alcance en `task_kinds: [activity_task]` y
declara exclusiones explícitas para que la configuración no desplace el límite:

- `workflow_task_execution`: las tareas de workflow permanecen en runtimes reales de workflows
- `workflow_replay`: el transportador nunca reproduce el historial del workflow
- `history_mutation`: los manejadores no pueden editar directamente el historial de eventos
- `generic_webhook_ingress`: la entrada genérica pasa por un adaptador puente,
  no por este transportador

Una asignación con un `kind` que no sea actividad, o un transportador con una
capacidad distinta de `activity_task`, falla la validación de configuración con
`invalid_invocable_carrier_scope` antes de aparecer en la respuesta de sondeo.

### Destino y método HTTPS {#https-target-and-method}

El servidor valida los `target_fields` del transportador antes de exponer una asignación:

| Campo | Obligatorio | Valores permitidos | Notas |
| --- | --- | --- | --- |
| `url` | sí | URL HTTPS absoluta, o HTTP de loopback para desarrollo (`localhost`, `127.0.0.0/8`, `::1`) | Se prohíben las credenciales en la URL (`scheme://user:pass@host`). |
| `method` | no | `POST` | Valor predeterminado: `POST`. No se acepta otro método HTTP. |
| `timeout_seconds` | no | entero 1–900 | Plazo de transporte para un intento de manejador. El servidor/runtime exige por separado el plazo de la tarea. |
| `retry_policy` | no | objeto (véase abajo) | Presupuesto de reintentos de transporte a cargo del transportador. |

Los destinos no válidos se rechazan con `invalid_carrier_target` y nunca
aparecen en la salida de descubrimiento.

### Modelo de autenticación {#auth-model}

Las asignaciones `invocable_http` fuera de loopback deben resolver un `auth_ref`
desde la configuración del ejecutor externo. Solo se permite HTTP invocable
sin autenticación hacia destinos HTTP de loopback para desarrollo local.

- Los `auth_refs` se declaran una vez al inicio de la configuración y se
  referencian desde los valores predeterminados o cada asignación. Los tipos
  admitidos incluyen `profile`, `env`, `token_file`, `mtls` y `signed_headers`.
- Una asignación a un destino fuera de loopback sin `auth_ref` efectivo falla
  la validación con `missing_invocable_auth_ref`.
- Los tokens, secretos, firmas y cabeceras de autorización nunca se reproducen
  en diagnósticos del clúster, la salida de `dw server:info` ni respuestas de
  sondeo. Los diagnósticos indican qué `auth_ref` se resolvió y su resumen
  censurado, nunca el valor de la credencial.

Así el operador puede leer los diagnósticos censurados del runtime y confirmar
qué secreto de autenticación se usará sin que el servidor exponga su valor.

### Reintentos de transporte y de actividad duradera {#transport-retry-versus-durable-activity-retry}

La `retry_policy` opcional del transportador invocable es **solo de transporte**.
Rige la entrega HTTP antes de que el manejador informe de un resultado:

| Campo de `retry_policy` | Valores permitidos | Predeterminado | Significado |
| --- | --- | --- | --- |
| `max_attempts` | entero 1–5 | `1` | Máximo de intentos de entrega HTTP por lease de tarea. |
| `backoff_seconds` | array de enteros de 0–300, hasta 5 entradas | `[]` | Espera por intento antes del siguiente intento HTTP. |
| `retryable_status_codes` | subconjunto de `[408, 425, 429, "5xx"]` | `[408, 429, "5xx"]` | Códigos de respuesta reintentables en el transporte. |

Los reintentos de transporte nunca se convierten en eventos del historial. El
servidor solo conoce el intento final: el sobre estructurado de éxito/fallo
devuelto por el manejador, un vencimiento de transporte convertido en
`failure.kind=timeout, classification=deadline_exceeded` o una de las rutas
de salida malformada.

Cuando el manejador informa de un resultado, la **política de reintentos
duraderos de actividad sigue bajo la autoridad del servidor/runtime**. Los
reintentos, la planificación y las esperas de tarea siguen la política de
actividad declarada por el workflow. La `retry_policy` del transportador no
la amplía, reemplaza ni sustituye.

### Sobres de solicitud y respuesta {#request-and-response-envelope}

El proceso transportador envía el sobre de entrada independiente del transportador y espera
recibir el sobre de resultado independiente del transportador:

| Sentido | Tipo de contenido | Esquema |
| --- | --- | --- |
| Solicitud | `application/vnd.durable-workflow.external-task-input+json` | `external_task_input_contract` |
| Respuesta | `application/vnd.durable-workflow.external-task-result+json` | `external_task_result_contract` |

El manejador debe conservar `task.id`, `task.attempt` y `task.idempotency_key`
del sobre de entrada y responder con el sobre declarado de éxito o fallo
(o rechazar la salida mediante una conversión a salida malformada).

El transportador convierte de forma determinista los hechos de transporte en resultados:

- vencimiento de transporte → `failure.kind=timeout`,
  `classification=deadline_exceeded`
- respuesta no 2xx sin sobre de resultado válido → `malformed_output`
- JSON no válido o esquema de respuesta no coincidente → `malformed_output`
- sobre de resultado que contiene una referencia de carga útil no admitida →
  `unsupported_payload`

Los manejadores deben ser idempotentes. El mismo `task.id` y
`task.idempotency_key` puede llegar más de una vez si el transportador reintenta
la entrega o el runtime vuelve a entregar una lease sin finalizar.

### Ejemplo de configuración {#configuration-example}

PHP Server 2.x leía las asignaciones de manejadores de
`DW_EXTERNAL_EXECUTOR_CONFIG_PATH` y podía seleccionar una configuración
superpuesta con `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`. El Server nativo se niega
a arrancar cuando se define cualquiera de las dos. Consulta la
[referencia de configuración del servidor](./server-config-reference.md) para
ver todas las variables de entorno.

Este documento mínimo `durable-workflow.external-executor.config` registra un
transportador `invocable_http` y una asignación de actividad:

```json
{
  "schema": "durable-workflow.external-executor.config",
  "version": 1,
  "defaults": {
    "profile": "prod",
    "namespace": "operations",
    "task_queue": "operator-tasks",
    "auth_ref": "handler-token"
  },
  "auth_refs": {
    "handler-token": {
      "type": "env",
      "env": "DURABLE_WORKFLOW_HANDLER_TOKEN"
    }
  },
  "carriers": {
    "ops-invocable": {
      "type": "invocable_http",
      "url": "https://handlers.example.com/durable/activity",
      "method": "POST",
      "timeout_seconds": 60,
      "capabilities": ["activity_task"],
      "retry_policy": {
        "max_attempts": 3,
        "backoff_seconds": [2, 5],
        "retryable_status_codes": [408, 429, "5xx"]
      }
    }
  },
  "mappings": [
    {
      "name": "billing.reconcile-ledger",
      "kind": "activity",
      "task_queue": "operator-tasks",
      "activity_type": "billing.reconcile-ledger",
      "carrier": "ops-invocable",
      "handler": "billing.reconcile-ledger",
      "timeout_seconds": 60
    }
  ]
}
```

Una variante local de desarrollo utiliza `"url": "http://127.0.0.1:8080/durable/activity"`
y puede omitir `auth_ref` porque HTTP de loopback es la única ruta sin
autenticación permitida.

### Inspección y diagnóstico {#inspection-and-diagnostics}

Dos comandos de CLI muestran el contrato publicado del transportador invocable
de un PHP Server 2.x en ejecución. El Server nativo no publica el contrato, por
lo que no tienen ningún bloque de transportador que mostrar para él:

- `dw server:info` muestra el nombre del esquema, la versión del contrato, el
  tipo de transportador y tareas, los tipos de contenido permitidos de solicitud
  y respuesta y los diagnósticos censurados de asignaciones del ejecutor externo.
  Úsalo para confirmar que el servidor cargó las asignaciones esperadas.
- `dw doctor` ejecuta el diagnóstico cluster-info, imprime el bloque
  `invocable_carrier_contract` y muestra los errores
  `invalid_carrier_target`, `missing_invocable_auth_ref`,
  `invalid_invocable_carrier_scope`, `unknown_carrier`, `unknown_auth_ref`,
  o `unknown_handler` que impidieron anunciar una asignación.

La respuesta de sondeo de actividad informa de la asignación resuelta, el
destino del transportador (con autenticación censurada) y la `retry_policy`
efectiva. Los workers y las herramientas operativas utilizan estos campos como
fuente de verdad en lugar de guardar su propia copia del archivo de configuración.

### Coexistencia y despliegue {#coexistence-and-rollout}

El mismo manifiesto publica los límites del despliegue del transportador:

- Un transportador de sondeo y uno `invocable_http` solo pueden compartir cola
  si las asignaciones son específicas del tipo de actividad. Dos asignaciones
  no pueden reclamar el mismo par `(task_queue, activity_type)`.
- Los operadores deben eliminar las asignaciones invocables o deshabilitarlas
  mediante superposición antes de borrar sus credenciales. Retirarlas antes de
  drenar la asignación hace que cada intento nuevo produzca `failure.kind=auth`,
  no un éxito silencioso.
- La `retry_policy` del transportador solo rige el transporte. La política
  duradera de actividad es la única autoridad sobre cuántos intentos observa
  el workflow.

## Interfaces relacionadas {#related-surfaces}

- [Llamadas de servicio entre espacios de nombres](./service-operations.md):
  cómo publicar y llamar las operaciones de servicio que ejecutan los
  transportadores nativos de llamadas de servicio.
- [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
  en la referencia del Server: el archivo nativo `DW_INVOCABLE_CARRIERS_PATH` y
  sus reglas.
- [Interfaz de ejecución externa](./external-execution.md): el límite de producto
  independiente del transportador que implementa este componente.
- [Manejador PHP de actividades invocables](./invocable-php-handler.md): el
  método auxiliar PHP que un endpoint HTTPS utiliza para analizar sobres de
  entrada, despachar funciones de actividad y emitir los sobres de resultado
  estructurados que espera un transportador.
- [Referencia de configuración del servidor](./server-config-reference.md): las
  variables de PHP 2.x `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` y
  `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`, que el Server nativo rechaza.
- [Almacenamiento externo de cargas útiles](../features/external-payload-storage.md):
  cómo se trasladan cargas grandes de solicitud o resultado a un controlador
  configurado y se representan mediante referencias verificables dentro de los
  mismos esquemas de entrada y resultado del transportador.
- [Protocolo de workers](./worker-protocol.md): el contrato general del plano de
  workers con el que PHP Server 2.x publicaba este transportador junto a
  manejadores basados en sondeo.
