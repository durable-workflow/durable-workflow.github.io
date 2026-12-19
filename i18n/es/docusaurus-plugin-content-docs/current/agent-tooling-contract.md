---
sidebar_position: 9.3
title: Contrato de herramientas para agentes
description: La API HTTP del Server, el JSON del CLI dw, los diagnósticos del Server, las exportaciones de Waterline y los fixtures de SDK forman un único contrato operable por máquina de Durable Workflow.
tags:
  - ai
  - agents
  - operations
keywords:
  - herramientas para agentes de durable workflow
  - contrato de herramientas de IA
  - diagnóstico de workflows para agentes
  - operaciones de workflow legibles por máquina
---

# Contrato de herramientas para agentes {#agent-tooling-contract}

Durable Workflow hace que la operación asistida por IA sea predecible al exponer los datos del Server mediante contratos estables. Una herramienta no debe deducir el estado de un workflow a partir de HTML, tratar los registros como fuente de verdad ni adivinar qué comportamiento del SDK corresponde a un comando del CLI. Debe leer la versión de la documentación, descubrir el Server, llamar a operaciones documentadas e informar de datos con nombre.

Esta página define la forma del contrato que deben conservar los agentes, los scripts, los SDK y cualquier herramienta construida sobre ellos.

## Capas del contrato {#contract-layers}

| Capa | Identificador estable | Expectativa del contrato |
| --- | --- | --- |
| Consulta de documentación | `llms.txt` y `llms-full.txt` canónicos siguen la documentación estable 2.0. `llms-2.0.txt` y `llms-full-2.0.txt` son alias fijados de la misma línea. | Usa URL canónicas para el trabajo de producto 2.0. Fija `-1.x.txt` cuando una URL deba nombrar la línea archivada 1.x, o `-2.0.txt` cuando un consumidor necesite una URL con versión principal explícita. |
| Descubrimiento del Server | `GET /api/cluster/info`, `dw server:info --output=json`, `dw doctor --output=json` | La versión, los manifiestos de protocolo y capacidades, la autenticación y la compatibilidad del cliente son campos con nombre. |
| Operaciones de workflow | Rutas del plano de control del Server; comandos JSON de `dw`; clientes SDK de Go, PHP, Python, Rust y TypeScript | Cada cliente informa del id de workflow, id de ejecución, namespace, cola de tareas, estado del comando y campos de fallo con nombre sin extraer datos de una interfaz. |
| Diagnóstico | `dw debug workflow --output=json`, `dw workflow:history --output=json`, `dw task-queue:describe --output=json` | Los datos de ejecuciones bloqueadas, historial, colas de tareas, workers y compatibilidad son legibles por máquina y acotados. |
| Evidencia duradera | Detalle y exportación del historial de la ejecución seleccionada en Waterline | La reproducción, las esperas, los temporizadores, el linaje, la fuente de proyección, las comprobaciones de integridad, los fallos duraderos y la capacidad de acción del operador provienen de estado tipado. |
| Paridad entre lenguajes | Fixtures de peticiones compartidos y pruebas de SDK | Las operaciones compartidas del plano de control mantienen la misma forma de petición en el CLI y los SDK. |

Cada capa debe poder usarse por sí sola. Juntas dan a un agente contexto suficiente para hacer un cambio pequeño, demostrarlo y explicar el resultado.

## Diseño de herramientas {#mcp-tool-design}

Una herramienta para agentes construida sobre el Server, como un script envoltorio o la integración de agentes propia de una aplicación, debe exponer directamente los conceptos de Durable Workflow:

- Usa sustantivos del producto como workflow, ejecución, cola de tareas, programación, historial, fallo, worker, namespace y compatibilidad.
- Devuelve identificadores estables y campos de estado con nombre en lugar de resúmenes solo en prosa.
- Incluye arrays y vistas previas acotados para historial, fallos y payloads, para que un cliente pueda inspeccionarlos sin descargar una traza ilimitada.
- Separa el descubrimiento de la modificación. Un cliente debe poder preguntar qué existe y qué puede hacer antes de iniciar o dirigir un workflow.
- Encamina las modificaciones por las operaciones documentadas del Server, como `workflow:repair`, para que sus rechazos sigan siendo estructurados.
- Usa el rol del Server más limitado que sirva: `viewer` para inspeccionar, `operator` para comandos.
- Nunca incluyas valores secretos, nombres de host de clientes ni credenciales de cuentas concretas en las descripciones de herramientas o en los metadatos de resultados.

Los resultados deben citar datos duraderos del workflow que una persona pueda reproducir con `dw`, Waterline o un SDK.

## Paridad entre comandos y SDK {#command-and-sdk-parity}

La automatización debe poder pasar de un cliente a otro sin deriva semántica:

| Familia de operaciones | Señal de paridad requerida |
| --- | --- |
| start, signal, update, query, repair, cancel, terminate, archive | Los cuerpos de petición del CLI y del SDK coinciden con la forma documentada del plano de control. |
| history, describe, list, result | Las respuestas conservan identificadores estables, nombres de estado, marcas de tiempo y campos de fallo. |
| colas de tareas y workers | La capacidad, los leases, los slots, la compatibilidad y los ids de worker siguen siendo datos estructurados. |
| ejecución externa | Los sobres de entrada y resultado siguen siendo neutrales al lenguaje y llevan resultados de bridge con nombre. |

Al añadir un comando del CLI o un método del SDK para una acción del plano de control, prefiere un fixture compartido o un ejemplo JSON documentado contra el que otro cliente pueda comprobar. Puede haber tablas para personas, pero JSON o JSONL es el contrato de automatización.

## Forma del informe de diagnóstico {#diagnosis-report-shape}

Cuando una herramienta explica una ejecución fallida o bloqueada, el informe debe incluir:

- versión de la documentación y página de origen usada
- versión del Server
- comando o método del SDK llamado
- id de workflow, id de ejecución, namespace y cola de tareas
- estado actual y resumen del último fallo duradero
- nombres de eventos recientes del historial tipado
- esperas, temporizadores, tareas o leases de actividades externas pendientes
- datos de compatibilidad de workers y colas de tareas cuando estén disponibles
- código de salida, estado HTTP, error de validación o motivo de bloqueo con nombre
- si se pidió una reparación y si se despachó, se rechazó o no era necesaria

Esa forma mantiene los informes portables entre despliegues del Server y todos los SDK.

## Diagnosticar y reparar {#root-cause-and-remediation}

Usa el contrato JSON del CLI `dw` y las rutas del plano de control del Server para inspeccionar y reparar una ejecución:

```bash
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw workflow:repair <workflow-id> --output=json
dw system:repair-status --output=json
dw system:repair-pass --output=json
```

Esos comandos son el contrato admitido para inspección, modificación segura, diagnóstico y automatización de reparaciones. Diagnostica antes de reparar y, después de una reparación, vuelve a leer el estado y el historial de la ejecución para confirmar la transición esperada.

## Límites para agentes {#guardrails-for-agents}

Da permiso a los agentes para automatizar el trámite, no para saltarse el modelo duradero:

- Mantén determinista la orquestación del workflow.
- Pon la E/S, la aleatoriedad, las llamadas a API externas y las credenciales en actividades o handlers externos.
- Usa señales, actualizaciones, consultas, programaciones, temporizadores y flujos de mensajes en lugar de tablas de estado improvisadas para controlar workflows.
- Trata la exportación del historial de Waterline como evidencia, no como API de modificación.
- Trata las tablas de base de datos y las rutas internas del Server como detalles de implementación, salvo que la documentación pública las nombre explícitamente.

La invariante sigue siendo legible para las personas: los workflows registran decisiones duraderas, las actividades hacen el trabajo que puede fallar y la reproducción debe poder explicar lo que ocurrió. El contrato de herramientas da a los agentes identificadores estables para todo lo demás.

## Páginas relacionadas {#related-pages}

- [Desarrollo asistido por IA](./ai-assisted-development.md)
- [Ciclo de operación para agentes](./agent-operating-loop.md)
- [Capacidades de clientes y workers](./polyglot/cli-python-parity.md)
- [Referencia de la API HTTP del Server](./polyglot/server-api-reference.md)
- [Monitorización](./monitoring.md)
