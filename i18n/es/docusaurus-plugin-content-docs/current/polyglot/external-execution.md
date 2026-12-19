---
sidebar_position: 3
title: Interfaz de ejecución externa
description: Utiliza el contrato de ejecución externa independiente del transportador, con garantías de actividad, para tareas acotadas, puentes y manejadores operables por IA.
tags:
  - external-execution
  - bridge-adapters
  - worker-protocol
  - AI
keywords:
  - ejecución externa
  - adaptador puente
  - protocolo de workers de actividad
  - sobre de resultado de tarea
---

# Interfaz de ejecución externa {#external-execution-surface}

Durable Workflow v2 trata la ejecución externa como una interfaz de producto
definida por contrato, no como una convención de shell ni un único transporte de
workers. PHP Server 2.x publicaba el contrato general legible por máquinas en
`GET /api/cluster/info`, bajo
`worker_protocol.external_execution_surface_contract`.

:::note Server nativo 3.x

El Server nativo 3.x no publica los manifiestos de esta página. Su
descubrimiento del clúster no incluye `external_execution_surface_contract`,
`external_task_input_contract`, `external_task_result_contract`,
`invocable_carrier_contract` ni `external_executor_config_contract`, y se niega
a arrancar con una configuración de ejecutor externo
(`DW_EXTERNAL_EXECUTOR_CONFIG_PATH` o `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`).

En el Server nativo, ejecuta el trabajo de actividades fuera de un runtime de
workflows con un worker de actividades normal del SDK de Go, PHP, Python,
Rust o TypeScript. A partir de la versión 3.68.0, el Server nativo también envía el sobre de
entrada de tarea externa a los
[transportadores invocables de llamadas de servicio](./invocable-carrier.md#service-call-invocable-carriers)
y lee el sobre de resultado que devuelven. El
[adaptador puente](#bridge-adapters) de webhooks funciona en el Server nativo.

:::

El contrato se llama `activity_grade_external_execution`. Sirve para trabajo
duradero y acotado que puede ejecutarse fuera de un runtime completo de workflows:

- actividades de mantenimiento del operador
- automatización de plataforma
- traspasos de integración
- adaptadores puente que inician, señalizan, actualizan o traspasan trabajo
- manejadores mediante scripts, daemons, HTTP, colas, serverless o agentes

El uso principal es la automatización de operaciones, plataforma e integración.
Los agentes de IA y los scripts son consumidores importantes porque necesitan
referencias estables, pero no redefinen el límite del runtime.

## Límites {#boundary}

Los manejadores externos pueden:

- ejecutar una tarea de workflow o actividad con una lease
- comunicar el progreso de la lease con latidos del protocolo de workers
- devolver un sobre estructurado de éxito o fallo
- utilizar un adaptador puente para iniciar, señalizar, actualizar o traspasar trabajo acotado

Los manejadores externos no deben:

- interpretar la semántica de reproducción de workflows
- gestionar el comportamiento de `ContinueAsNew`
- aplicar reglas de orden de señales, actualizaciones o consultas fuera del contrato del runtime
- modificar directamente el historial de eventos
- actuar como un runtime de workflows sin límites

Esas reglas permanecen en el servidor y los runtimes reales de SDK. Un
transportador solo debe trasladar los sobres declarados de entrada y resultado
a través de un límite de transporte.

## Puntos de integración publicados del contrato {#published-contract-seams}

En PHP Server 2.x, consulta `GET /api/cluster/info` antes de conectar un
transportador. Las rutas v2 pertinentes se indican a continuación; el Server
nativo no publica ninguna de ellas.

| Ruta | Finalidad |
| --- | --- |
| `worker_protocol.external_execution_surface_contract` | Límites del producto y del runtime, clases válidas de transportador y estado de los puntos de integración. |
| `worker_protocol.external_task_input_contract` | Sobre de entrada independiente del transportador para una tarea de workflow o actividad con una lease. |
| `worker_protocol.external_task_result_contract` | Sobre independiente del transportador para éxito, fallo y salida malformada. |
| `worker_protocol.server_capabilities.external_execution_surface` | Referencia compacta a la capacidad para la negociación del plano de workers. |

La interfaz también identifica puntos de integración previstos para composición
determinista de autenticación/perfil/TLS, asignaciones de manejadores definidas
por configuración, adaptadores puente acotados, almacenamiento externo de cargas
útiles y seguridad de admisión/despliegue. Son puntos del contrato, no detalles
privados de implementación.

## Requisitos del transportador {#carrier-requirements}

Un transportador válido puede ser una CLI o daemon de sondeo, una invocación de
manejador HTTP, un worker basado en colas o una invocación serverless. El
transporte puede variar, pero estos requisitos son comunes:

- emitir el esquema de entrada declarado
- aceptar el esquema de resultado declarado
- conservar `task.id`, `task.attempt` y `task.idempotency_key`
- convertir los fallos de transporte en un fallo estructurado o un resultado de salida malformada
- resolver de forma determinista las entradas de autenticación, TLS, perfil y entorno

Los códigos de salida, stderr, fallos de proceso, fallos HTTP, vencimientos de
visibilidad de cola y errores de plataformas serverless son hechos del
transporte. Solo pasan a ser hechos del workflow cuando el transportador los
convierte al sobre de resultado declarado o a `malformed_output`.

El primer transportador concreto de este contrato fue el
[transportador HTTP invocable](./invocable-carrier.md) de PHP Server 2.x,
publicado en `worker_protocol.invocable_carrier_contract`. Solo admitía tareas
de actividad, exigía HTTPS (HTTP de loopback solo para desarrollo) y resolvía la
autenticación mediante la configuración del ejecutor externo. Su `retry_policy`
de transporte era distinta de la política de reintentos duraderos de actividad,
cuya autoridad seguía en el servidor/runtime cuando se informaba de un
resultado. El Server nativo rechaza estas asignaciones de manejadores de
actividad. A partir de la versión 3.68.0, envía
[llamadas de servicio a transportadores invocables](./invocable-carrier.md#service-call-invocable-carriers)
que el operador configura en `DW_INVOCABLE_CARRIERS_PATH`.

## Adaptadores puente {#bridge-adapters}

Los adaptadores puente son interfaces acotadas de entrada o traspaso. Pueden
iniciar, señalizar, actualizar o traspasar trabajo, pero no son runtimes de
workflows y no deben ocultar la reproducción ni el comportamiento del historial.

Cada adaptador puente necesita resultados explícitos legibles por máquinas para:

- destino desconocido
- fallo de autenticación
- carga útil malformada
- inicio duplicado
- enrutamiento no compatible
- traspaso aceptado
- traspaso rechazado

Mantén la claridad operativa del resto del plano de control: códigos de estado
estables, valores `reason` con nombre y contexto suficiente para que `dw`,
Waterline, SDK y agentes expliquen lo ocurrido sin analizar texto libre.

La CLI ofrece directamente la interfaz del puente webhook:

```bash
dw bridge:webhook stripe \
  --action=start_workflow \
  --idempotency-key=stripe-event-1001 \
  --target='{"workflow_type":"orders.fulfillment","task_queue":"external-workflows","business_key":"order-1001"}' \
  --input='{"order_id":"order-1001"}' \
  --json
```

La respuesta JSON sigue el contrato de resultados de adaptadores puente, con
`outcome`, `reason`, `control_plane_outcome`, `idempotency_key` y el resumen
censurado de `target`. PHP Server 2.x también publicaba ese contrato en
`/api/cluster/info`; el Server nativo devuelve los mismos campos sin publicar el
contrato.

## Forma operable por agentes {#agent-operable-shape}

La interfaz de ejecución externa forma parte del desarrollo asistido por IA de
v2. Las personas aprenden el invariante de workflow/actividad/reproducción;
las herramientas operan mediante contratos estables:

1. leer el contrato de la interfaz de ejecución externa
2. elegir un transportador que cumpla los requisitos publicados
3. emitir un sobre de entrada de tarea externa
4. conservar la identidad y la idempotencia de la tarea
5. devolver un sobre de éxito, fallo o salida malformada
6. informar de fallos de puente y transporte con resultados con nombre

Así, la generación asistida por IA y la automatización operativa son predecibles:
la herramienta puede citar el manifiesto del protocolo, el sobre de tarea, el
sobre de resultado y el resultado del puente sin inferir el comportamiento de
un único script de demostración.
