---
sidebar_position: 1
description: Qué es Durable Workflow, qué ejecutas tú y por dónde empezar.
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - motor de workflows políglota
  - motor de workflows para agentes de IA
  - orquestación duradera
---

# Introducción {#introduction}

Hay trabajo que consta de varios pasos y dura más que una solicitud. Un pago se
completa y la siguiente llamada falla. Una aprobación tarda tres días. Un agente
se detiene en el turno 14. Llega un despliegue justo en medio.

Durable Workflow recuerda hasta dónde ha llegado ese trabajo. Escribes los pasos
como código normal en Go, PHP, Python, Rust o TypeScript. Un Server que alojas
tú registra cada paso terminado, así que, después de una caída o un reinicio, el
trabajo continúa desde ahí. Esto se llama *ejecución duradera*.

¿Es tu primera vez aquí? Sigue la [Guía de inicio rápido](/docs/quickstart/) y
ejecuta tu primer workflow.

## Empieza por tu problema {#start-from-your-problem}

- **Tu cola de trabajos se está complicando:** [Colas o
  workflows](./queues-vs-workflows.md) explica cuándo basta con una cola y
  cuándo no.
- **Tienes un problema concreto:** [Patrones de
  workflows](./workflow-patterns.md) incluye código para aprobaciones, agentes
  de IA, columnas de estado, reversiones y timeouts en serverless.
- **Estás eligiendo una herramienta:** la [Comparativa de motores de
  workflows](./comparing-workflow-engines.md) trata Temporal, Airflow, Camunda y
  otros, y cuándo elegirlos a ellos.
- **Quieres saber si tu lenguaje lo permite:** consulta [Qué admite cada
  SDK](./capabilities.md).

## Qué ejecutas {#self-hosted-server}

- **[El Server](./polyglot/server.md).** Un programa con una base de datos.
  Registra los pasos, lleva los temporizadores y reparte el trabajo. Puedes
  activar una página web que muestra todos los workflows.
- **Tus workers.** Programas que escribes con un SDK y ejecutas donde quieras.
  Realizan los pasos y se conectan al Server por HTTP.
- **Tu aplicación.** Inicia workflows y pide sus resultados, con el mismo SDK.

No hay ningún otro servicio ni hace falta una cuenta en la nube. [Cómo
funciona](./how-it-works.md) muestra qué ocurre entre estas partes.

## Elige tu lenguaje {#choose-an-sdk}

[Go](./polyglot/go.md), [PHP](./polyglot/php.md),
[Python](./polyglot/python.md), [Rust](./polyglot/rust.md) o
[TypeScript](./polyglot/typescript.md). Puedes mezclarlos: un workflow en un
lenguaje puede llamar a actividades en otro.

## Cuándo no lo necesitas {#do-you-need-a-workflow}

Si tu tarea es «ejecuta cinco trabajos en orden y detente en el primer fallo»,
una cola de trabajos lo resuelve con menos esfuerzo. Durable Workflow es para el
trabajo que espera a personas o a otros sistemas, que dura más que un proceso o
que no puede perder el punto en el que estaba tras una caída.
