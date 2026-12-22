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

Durable Workflow trata la ejecución externa como una interfaz de producto
definida por contrato, no como una convención de shell ni un único transporte de
workers. PHP Server 2.x publicaba el contrato general legible por máquinas en
`GET /api/cluster/info`, bajo
`worker_protocol.external_execution_surface_contract`.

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
