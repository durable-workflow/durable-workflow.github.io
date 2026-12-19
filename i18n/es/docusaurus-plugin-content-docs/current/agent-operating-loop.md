---
sidebar_position: 9.1
title: Ciclo de operación para agentes
description: Un procedimiento para que los agentes de IA descubran, cambien, ejecuten, diagnostiquen y reparen workflows en un Durable Workflow Server.
tags:
  - ai
  - agents
  - operations
keywords:
  - ciclo de agentes de durable workflow
  - depuración de workflows con IA
  - exportación de historial de waterline
  - salida JSON de dw
---

# Ciclo de operación para agentes {#agent-operating-loop}

A los agentes les resulta más fácil operar Durable Workflow cuando cada paso tiene un identificador estable en el Server. El ciclo siguiente empieza con la misma invariante que aprende una persona y luego usa contratos legibles por máquina para el descubrimiento, la ejecución, el diagnóstico y la reparación.

## 1. Usa la línea de documentación correcta {#1-use-the-right-docs-line}

Para el trabajo estable con 2.0, usa el paquete canónico. Sigue la misma ruta predeterminada sin versión a la que llegan los lectores desde el sitio público:

```text
https://durable-workflow.com/llms-full.txt
```

Usa el paquete específico de 2.0 cuando la propia URL deba nombrar la versión principal actual:

```text
https://durable-workflow.com/llms-full-2.0.txt
```

Usa la versión fijada 1.x solo al mantener una aplicación 1.x:

```text
https://durable-workflow.com/llms-full-1.x.txt
```

## 2. Descubre el Server {#2-discover-the-local-workflow-surface}

Conéctate primero a un Server. Para trabajo local, `dw server:start-dev` ejecuta uno en `127.0.0.1:8080` sin más configuración. Después consulta lo que ofrece:

```bash
dw doctor --output=json
dw server:info --output=json
dw workflow:list --output=json
dw task-queue:list --output=json
```

Estos comandos devuelven la versión del Server, los manifiestos de protocolo y capacidades, el contexto de namespace, la visibilidad de workflows y la salud de las colas de tareas. `GET /api/cluster/info` devuelve los mismos datos por HTTP. Consulta el [índice de capacidades](./capabilities.md) para el SDK en uso antes de depender de una función.

## 3. Haz el cambio más pequeño {#3-make-the-smallest-change}

Al editar código de workflow, conserva el límite duradero:

- mantén las decisiones de orquestación en el código del workflow
- pon E/S, aleatoriedad, llamadas de red y credenciales externas en actividades
- usa señales, actualizaciones, consultas, temporizadores y flujos de mensajes en lugar de tablas improvisadas o trabajos de cola
- mantén la entrada repetida de personas o IA en señales o actualizaciones, y la salida duradera en [Workflow Streams](./polyglot/workflow-streams.md)

Ese límite importa más que el lenguaje. Los SDK de Go, PHP, Python, Rust y TypeScript, `dw` y los workers externos describen las mismas operaciones del plano de control.

Cuando no hace falta editar código, el paso de "cambiar" puede ser una decisión operativa explícita: elegir el tipo de workflow y la cola de tareas, dar al inicio un `--workflow-id` estable para que un reintento no inicie una segunda ejecución, o enviar la entrada de señal o actualización que espera el workflow, con un `--request-id`.

## 4. Ejecuta mediante identificadores estructurados {#4-run-through-structured-handles}

Usa el identificador más específico disponible:

| Tarea | Identificador preferido |
| --- | --- |
| Iniciar o dirigir un workflow | `dw workflow:start`, `dw workflow:signal`, `dw workflow:update` o el cliente SDK |
| Esperar un resultado | `dw workflow:describe <id> --output=json`, `dw workflow:update --wait=completed` o el handle del SDK |
| Comprobar la compatibilidad | `dw server:info --output=json` y `/api/cluster/info` |
| Inspeccionar la salud de una cola | `dw task-queue:describe <queue> --output=json` |
| Comparar interfaces de cliente y worker | [Capacidades de clientes y workers](./polyglot/cli-python-parity.md) |
| Implementar un worker en otro lenguaje | [Protocolo de workers](./polyglot/worker-protocol.md) |
| Implementar un handler externo | [Interfaz de ejecución externa](./polyglot/external-execution.md) |

Prefiere salidas JSON o JSONL en los ciclos de agentes. Las tablas de terminal son para personas.

## 5. Diagnostica antes de reparar {#5-diagnose-before-repairing}

Reúne datos antes de cambiar código o repetir comandos:

```bash
dw doctor --output=json
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw task-queue:describe <queue> --output=json
```

`dw debug workflow` reúne en una sola llamada el estado de ejecución, las tareas de workflow y actividad pendientes, la acumulación y los pollers de la cola de tareas, los fallos recientes y los metadatos de compatibilidad. Si Waterline está activado en el Server, la exportación del historial de la ejecución seleccionada añade esperas, temporizadores, linaje, metadatos de la fuente de proyección y comprobaciones de integridad.

Con esos datos, un agente distingue un error del workflow de un worker no disponible, una credencial que falta, una caída de la cola de tareas, un cliente incompatible o una acción pendiente de un operador. Repara solo cuando los datos apuntan a un estado de tareas atascado y no al código o a una entrada que falta:

```bash
dw workflow:repair <workflow-id> --output=json
```

## 6. Informa con contratos {#6-report-with-contracts}

Los informes de agentes deben citar datos estables, no capturas de pantalla:

- versión de la documentación y paquete LLM usado
- versión del Server según `server:info` o `/api/cluster/info`
- id de workflow, id de ejecución, namespace y cola de tareas
- comando o método del SDK llamado
- estado JSON, código de salida o motivo de fallo con nombre
- si se pidió una reparación y su resultado
- eventos recientes del historial tipado y último fallo duradero

Esa forma de informe es la misma para un Server de desarrollo local y para un despliegue de producción, use el SDK que usen los workers.

## 7. Verifica el cambio {#7-published-proof}

Después de un cambio o una reparación, vuelve a ejecutar el descubrimiento y los identificadores de ejecución. Confirma que el estado y el historial de la ejecución avanzaron como se esperaba, que los workers y las colas de tareas están sanos y que el fallo diagnosticado desapareció o cambió como se predijo. Informa de lo que se verificó, no solo de lo que se intentó.

## Páginas relacionadas {#related-pages}

- [Desarrollo asistido por IA](./ai-assisted-development.md)
- [Contrato de herramientas para agentes](./agent-tooling-contract.md)
- [Server independiente](./polyglot/server.md)
- [Referencia de comandos del CLI](./polyglot/cli-reference.md)
- [Protocolo de workers](./polyglot/worker-protocol.md)
- [Interfaz de ejecución externa](./polyglot/external-execution.md)
