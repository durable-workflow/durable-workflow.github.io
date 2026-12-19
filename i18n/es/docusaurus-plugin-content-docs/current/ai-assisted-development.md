---
sidebar_position: 9
title: Desarrollo asistido por IA
description: Orienta a los agentes de programación hacia un Durable Workflow Server, su API HTTP, el JSON del CLI dw, los SDK y Waterline en lugar de capturas de pantalla y suposiciones.
tags:
  - ai
  - agents
  - llms
keywords:
  - documentación de IA de durable workflow
  - llms.txt
  - asistentes de programación con IA
---

# Desarrollo asistido por IA {#ai-assisted-development}

Un agente de programación trabaja mejor con Durable Workflow cuando se comunica con un [Durable Workflow Server](/docs/polyglot/server/) mediante interfaces documentadas y legibles por máquina: la API HTTP del Server, la salida JSON del CLI `dw`, los SDK de Go, PHP, Python, Rust y TypeScript, y Waterline. No hace falta ningún plugin ni servidor específico para agentes. Un agente que pueda ejecutar un comando de shell o hacer una petición HTTP puede usarlo todo.

## Interfaces de consulta {#retrieval-surfaces}

Ancla al agente en la documentación con estos artefactos para LLM:

| Interfaz | URL | Uso |
| --- | --- | --- |
| manifiesto canónico | `https://durable-workflow.com/llms.txt` | Índice estable de la documentación 2.0. Sigue la ruta predeterminada sin versión de la documentación. |
| paquete completo canónico | `https://durable-workflow.com/llms-full.txt` | Documentación en un solo archivo que coincide con el manifiesto canónico. |
| manifiesto v1 | `https://durable-workflow.com/llms-1.x.txt` | Archivo 1.x fijado por versión. |
| paquete completo v1 | `https://durable-workflow.com/llms-full-1.x.txt` | Paquete estable 1.x fijado por versión. |
| manifiesto v2 | `https://durable-workflow.com/llms-2.0.txt` | Índice 2.0 fijado por versión, equivalente al manifiesto canónico. |
| paquete completo v2 | `https://durable-workflow.com/llms-full-2.0.txt` | Paquete 2.0 fijado por versión. |

Los prompts predeterminados de agentes deben obtener `/llms.txt` o `/llms-full.txt` para el trabajo estable con 2.0. Fija las URL `-1.x.txt` solo al mantener una aplicación 1.x.

## Dale un Server al agente {#give-the-agent-a-server}

Para trabajo local, `dw server:start-dev` ejecuta el Server nativo con SQLite integrado en `127.0.0.1:8080`. No necesita Docker ni una instalación aparte, crea el namespace predeterminado y solo acepta direcciones de loopback, así que un agente puede iniciarlo y descartarlo con seguridad. Los workers SDK de la aplicación se ejecutan por separado.

Para trabajar con un Server desplegado, guárdalo como entorno de `dw` y da al agente un token con el rol más limitado que sirva: `viewer` para inspeccionar, `operator` para iniciar y dirigir workflows. Después confirma la conexión:

```bash
dw doctor --output=json
dw server:info --output=json
```

`dw doctor` informa de la conexión resuelta, la autenticación y la compatibilidad entre cliente y Server como campos con nombre, para que el agente distinga un problema de configuración de un problema del workflow antes de cambiar nada.

## Interfaces de operación {#operating-surfaces}

Los agentes deben preferir estas interfaces a capturas de pantalla o texto:

- **API HTTP del Server.** `GET /api/cluster/info` publica la versión del Server, los manifiestos de protocolo, las capacidades y el contrato de ejecución externa. La [referencia de la API HTTP del Server](/docs/polyglot/server-api-reference/) cubre las rutas del plano de control.
- **CLI `dw`.** Todos los comandos aceptan `--output=json` y devuelven [códigos de salida estables](/docs/polyglot/cli#exit-codes). La [referencia del CLI](/docs/polyglot/cli-reference/) los enumera.
- **Clientes SDK.** Los SDK de Go, PHP, Python, Rust y TypeScript comparten los contratos del plano de control y de workers. [Capacidades de clientes y workers](/docs/polyglot/cli-python-parity/) muestra dónde difieren sus funciones.
- **Waterline.** El Server puede servir Waterline, la interfaz de operación. El detalle de la ejecución seleccionada y la exportación del historial contienen eventos de historial tipados, esperas, temporizadores, linaje, comprobaciones de integridad y fallos duraderos. Úsalo como evidencia, no como API de modificación.
- **Esquemas de protocolo.** El [catálogo de especificaciones de protocolo](/docs/platform-protocol-specs/) publica los esquemas JSON de estas interfaces.

Cuando un agente edite código de workflow, indícale que use señales o actualizaciones para la entrada repetida de personas o IA y [Workflow Streams](/docs/polyglot/workflow-streams/) para la salida duradera, mediante la API pública del SDK elegido.

El [ciclo de operación para agentes](/docs/agent-operating-loop) convierte estas interfaces en un procedimiento repetible para descubrir, cambiar, ejecutar, diagnosticar y reparar. El [contrato de herramientas para agentes](/docs/agent-tooling-contract) define cómo encajan.

## Datos que hay que reunir {#facts-to-collect}

Cuando un agente deba explicar un workflow bloqueado, primero reúne estos datos:

1. `workflow_id` y `run_id`
2. estado actual de la ejecución y resumen del último fallo
3. eventos recientes del historial tipado
4. esperas, temporizadores y tareas pendientes
5. salud de los workers y de las colas de tareas
6. la versión del Server y la versión de la documentación, con `2.0` para el trabajo actual del producto

`dw debug workflow <workflow-id> --output=json` reúne la mayoría en una sola llamada. Con esos datos basta para distinguir un error del workflow de un worker no disponible, una credencial que falta, una caída de la cola de tareas, un cliente incompatible o una acción pendiente de un operador.

## Forma del prompt {#prompt-shape}

Da a los agentes de programación restricciones e identificadores explícitos:

```text
Use Durable Workflow docs from https://durable-workflow.com/llms-full.txt.
Work against the Durable Workflow Server configured in dw (run `dw doctor
--output=json` first), or start a local one with `dw server:start-dev`.
Use dw commands with --output=json, the Server HTTP API, and the SDK's
public client for discovery, starts, results, history, and repair.
Diagnose with `dw debug workflow` before repairing, and re-check status and
history afterwards. Never scrape Waterline or parse terminal tables.
```

El objetivo es sencillo: las personas aprenden la invariante de workflow, actividad y reproducción, y las herramientas operan el Server mediante contratos documentados en lugar de comportamiento deducido.
