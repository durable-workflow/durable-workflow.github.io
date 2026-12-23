---
sidebar_position: 9
title: ¿Es Durable Workflow un buen motor de workflows para agentes de IA?
description: Qué aporta Durable Workflow a los agentes de IA que necesitan muchos turnos, esperan a personas o deben sobrevivir a una caída, y cuándo elegir otra cosa.
tags:
  - ai
  - agents
  - evaluation
  - polyglot
keywords:
  - es Durable Workflow adecuado para agentes de IA
  - motor de workflows para agentes de IA
  - motor de workflows autogestionado para agentes
  - agente de IA duradero
---

# ¿Es Durable Workflow un buen motor de workflows para agentes de IA? {#is-durable-workflow-a-good-workflow-engine-for-ai-agents}

**Sí, si tu agente da muchos pasos y quieres alojarlo todo tú.** Un agente que
responde dentro de una sola solicitud no lo necesita.

## Qué resuelve {#what-exists-now}

| Problema | Con Durable Workflow |
| --- | --- |
| El agente se detiene en el turno 14, y todas las llamadas al modelo anteriores están perdidas y pagadas | Cada respuesta del modelo queda registrada. Tras una caída, el agente sigue con el turno 15 |
| Un modelo o una herramienta falla de vez en cuando | Cada llamada tiene sus propios [reintentos y tiempos límite](./defining-workflows/activities.md#options) |
| Alguien tiene que aprobar un paso | El agente espera una [señal](./features/signals.md), durante minutos o semanas, sin que ningún proceso tenga que seguir en marcha |
| El usuario escribe mientras el agente trabaja | Los [flujos de mensajes](./features/message-streams.md) mantienen el orden, y no se pierde nada |
| El usuario quiere ver la respuesta mientras se escribe | Los [flujos de salida de workflows](./polyglot/workflow-streams.md) transmiten cada parte. El SDK de TypeScript no los tiene |
| Nadie sabe por qué el agente hizo algo | Cada paso está en el [historial](./monitoring.md#built-in-waterline), con su entrada y su resultado |

El código está en [Bucles de agentes de IA que se
reanudan](./workflow-patterns.md#ai-agent-loop). Escribes el bucle en Go, PHP,
Python, Rust o TypeScript y llamas al modelo con la biblioteca que ya usas.

Un agente de programación también puede **operar** tus workflows: consulta [Usar
Durable Workflow con un agente de programación](./agent-operating-loop.md).

## Cuándo elegir otra cosa {#who-should-choose-it}

- **Quieres un servicio alojado.** No hay nube gestionada ni acuerdo de nivel de
  servicio. Ejecutas el Server tú mismo, como un solo programa con una base de
  datos.
- **Necesitas un framework de agentes.** Durable Workflow no incluye prompts,
  clientes de modelos ni memoria. Ejecuta el bucle que escribes, también
  alrededor de un framework.
- **Necesitas muchas integraciones listas o una larga trayectoria en
  producción.** El proyecto es más joven que otros. La [Comparativa de motores
  de workflows](./comparing-workflow-engines.md) los presenta.

## Pruébalo {#try-it}

La [Guía de inicio rápido](/docs/quickstart/) lleva unos minutos y no requiere
cuenta ni clave de API.
