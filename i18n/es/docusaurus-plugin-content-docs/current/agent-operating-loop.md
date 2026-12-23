---
sidebar_position: 9.1
title: Usar Durable Workflow con un agente de programación
description: Da a un agente de programación la documentación, un Server local y el comando dw, para que pueda escribir, ejecutar, depurar y reparar workflows por sí mismo.
tags:
  - ai
  - agents
  - operations
keywords:
  - agente de durable workflow
  - depuración de workflows con IA
  - llms.txt
  - salida JSON de dw
---

# Usar Durable Workflow con un agente de programación {#agent-operating-loop}

Un agente de programación puede escribir, iniciar y reparar workflows por sí
mismo. Necesita tres cosas: la documentación, un Server y el comando `dw`. No
hay que instalar ningún plugin.

## Prepáralo {#prompt-shape}

1. [Instala `dw`](./polyglot/cli.mdx#install) en la máquina donde trabaja el
   agente.
2. Añade esto a las instrucciones del agente, por ejemplo en `AGENTS.md` o
   `CLAUDE.md`:

   ```text
   This project uses Durable Workflow.
   Documentation: https://durable-workflow.com/llms.txt lists all pages,
   https://durable-workflow.com/llms-full.txt has them in one file.

   - Start a local Server with `dw server:start-dev`. Connect `dw` to it once:
     `dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default`
   - Use `dw` with --output=json. Don't parse its tables or the web page.
   - Workflow code must do the same on every replay. Network calls, files, random
     values and the time belong in activities.
   - Give every start a --workflow-id, so that a second try can't start a second run.
   - When a workflow is stuck, run `dw debug workflow <workflow-id> --output=json`
     before you change or repair anything.
   - After a change, run the workflow again with a new --workflow-id, and check its
     status and history.
   ```

Al Server de `dw server:start-dev` solo se puede acceder desde esta máquina. Si
tú también lo usas en ella, dale al agente uno propio con
`--data-dir=./agent-data --port=8081`, y pon ese puerto en la línea de
`dw env:set`. Tus actividades siguen haciendo lo mismo que en
cualquier otro sitio, así que deja que el agente use cuentas de prueba.

## Déjalo trabajar en un Server real {#2-discover-the-local-workflow-surface}

Da al agente su propio token, con el rol más pequeño que baste:

| Rol | El agente puede |
| --- | --- |
| `viewer` | Ver workflows, historial y colas |
| `operator` | Además, iniciar, cancelar y reparar workflows y enviarles señales |

`dw doctor --output=json` indica si la dirección, el token y las versiones
encajan. Los argumentos, los resultados y los mensajes de error pueden contener
datos personales, y el agente puede leerlos.

## Qué usa {#4-run-through-structured-handles}

| Tarea | Comando |
| --- | --- |
| Iniciar un workflow | `dw workflow:start --type=order --task-queue=orders --workflow-id=order-1042 --output=json` |
| Ver su estado y su resultado | `dw workflow:describe order-1042 --output=json` |
| Responder a un workflow que espera | `dw workflow:signal order-1042 approve --output=json` |
| Averiguar por qué está atascado | `dw debug workflow order-1042 --output=json` |
| Ver cada paso | `dw workflow:history order-1042 --output=json` |
| Ver si hay workers | `dw task-queue:describe orders --output=json` |
| Reintentar un paso bloqueado, una vez corregido el código | `dw workflow:repair order-1042 --output=json` |

Todos los comandos tienen [códigos de salida](./polyglot/cli.mdx#exit-codes)
fijos. La [API HTTP](./polyglot/server-api-reference.md) puede hacer lo mismo.

## Cuando el agente informa de un problema {#6-report-with-contracts}

Pide datos que puedas comprobar: el ID del workflow y el de la ejecución, el
estado, el último error, si hay un worker escuchando en la cola, las versiones
del Server y del SDK, y qué ha cambiado el agente. Con los ID encuentras la
misma ejecución en [Waterline](./monitoring.md#built-in-waterline).

## Crea tus propias herramientas para agentes {#mcp-tool-design}

Si envuelves Durable Workflow en herramientas para un agente, por ejemplo en un
servidor MCP:

- Separa consultar y modificar, con herramientas distintas y tokens distintos.
- Devuelve los ID y los estados con los nombres que usa el Server.
- Limita cuánto historial devuelve una herramienta.
- No pongas nunca un token en una descripción ni en un resultado.

Para ejecutar un agente **como** workflow, de modo que sobreviva a una caída
entre dos turnos, consulta [Patrones de workflows](./workflow-patterns.md).
