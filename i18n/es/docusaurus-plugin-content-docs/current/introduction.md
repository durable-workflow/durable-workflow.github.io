---
sidebar_position: 1
description: Ejecuta el Server autogestionado de Durable Workflow y completa tu primer workflow con un SDK oficial.
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - motor de workflows políglota
  - motor de workflows para agentes de IA
  - orquestación duradera
  - conceptos de workflows v2
---

import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# Introducción {#introduction}

Hay trabajo que consta de varios pasos y dura más que una solicitud. Un pago se
completa y la siguiente llamada falla. Una aprobación tarda tres días. Un agente se
detiene en el turno 14. Llega un despliegue justo en medio.

Durable Workflow recuerda hasta dónde ha llegado ese trabajo. Escribes los pasos
como código normal en Go, PHP, Python, Rust o TypeScript. Un Server que alojas tú
registra cada paso terminado, así que, después de una caída o un reinicio, el
trabajo continúa desde ahí. Esto se llama *ejecución duradera*.

¿Es tu primera vez aquí? Sigue la [Guía de inicio rápido](/docs/quickstart/) y
ejecuta tu primer workflow.

## Empieza por tu problema {#start-from-your-problem}

- **Tu cola de trabajos se está complicando:**
  [Colas o workflows](./queues-vs-workflows.md) explica cuándo basta con una cola y
  cuándo no.
- **Tienes un problema concreto:** [Patrones de workflows](./workflow-patterns.md)
  incluye código para aprobaciones, agentes de IA, columnas de estado, reversiones y
  timeouts en serverless.
- **Estás eligiendo una herramienta:** la
  [Comparativa de motores de workflows](./comparing-workflow-engines.md) trata
  Temporal, Airflow, Camunda y otros, y cuándo elegirlos a ellos.
- **Buscas algo concreto:** ve al [Índice de capacidades](/docs/capabilities/).

## Server autogestionado {#self-hosted-server}

Las aplicaciones y los workers se conectan a un
**[Server autogestionado](/docs/polyglot/server/)** mediante los SDK oficiales. Tu
equipo despliega, protege, escala, respalda y actualiza el entorno de ejecución.
Desde la versión 3.52.1, el Server incluye Waterline, la interfaz de operador;
permanece desactivada hasta que la activas.

El Server ofrece un plano de control HTTP+JSON versionado, un protocolo de workers,
un modelo de espacios de nombres y un formato de datos independiente del lenguaje.

## Elige un SDK {#choose-an-sdk}

- **[SDK Go](/docs/polyglot/go/):** escribe workflows y actividades
  deterministas en Go con el mismo protocolo público de workers.
- **[SDK PHP](/docs/polyglot/php/):** instala `durable-workflow/sdk` en una
  aplicación PHP independiente del framework o en un worker remoto.
- **[SDK Python](/docs/polyglot/python/):** escribe workflows deterministas y
  actividades, y usa el cliente asíncrono del plano de control. La
  <PythonPackageReleaseLink authority="qualified">versión estable de
  Python</PythonPackageReleaseLink> figura en el mismo manifiesto de versiones
  estables, legible por máquinas, que la guía de inicio rápido del Server.
- **[SDK Rust](/docs/polyglot/rust/):** escribe workflows deterministas y
  actividades, y ejecuta servicios de workers nativos.
- **[SDK TypeScript](/docs/polyglot/typescript/):** escribe workflows como
  funciones `async` que se reproducen y ejecuta workers en Node.js, Bun o Deno.
  El cliente también funciona en Cloudflare Workers y en navegadores.

Todos los SDK oficiales implementan la misma interfaz pública de servicio. La guía
de [Capacidades de clientes y workers](/docs/polyglot/cli-python-parity/) detalla
qué funciones de cliente y de worker se admiten y cuáles difieren a propósito.

## Tu primer workflow completado {#your-first-completed-workflow}

La [Guía de inicio rápido](/docs/quickstart/) indica desde el principio el objetivo,
los requisitos, el tiempo estimado y el resultado esperado. Go, PHP, Python, Rust y
TypeScript están disponibles por igual, y solo se muestra la ruta ejecutable de un
lenguaje a la vez.

## Cómo encajan las piezas de Durable Workflow {#how-durable-workflow-fits-together}

Un despliegue de Durable Workflow tiene tres partes:

- **El entorno de ejecución** se encarga del estado duradero, el registro de
  comandos e historial, la asignación de tareas, los temporizadores, las
  programaciones, los espacios de nombres y los protocolos autenticados.
- **Los workers de la aplicación** ejecutan el código de workflows y actividades con
  los SDK de [Go](/docs/polyglot/go/), PHP, Python, Rust o TypeScript. Pueden
  desplegarse junto a una aplicación o como servicios independientes, y escalan por
  separado del entorno de ejecución.
- **Los clientes y las herramientas de operación** inician, inspeccionan y controlan
  ese mismo estado mediante los clientes de los SDK, el CLI `dw`, las API HTTP, los
  esquemas legibles por máquinas, Waterline y las interfaces para agentes.

## Un contrato público de ejecución duradera {#one-public-durable-execution-contract}

Los SDK oficiales comparten nombres de tipos de workflow y actividad registrados
como cadenas, y un formato público para los datos. Ese formato identifica su códec y
contiene valores portables en lugar de serialización PHP, pickles de Python o tipos
internos de Rust.

Los workers de workflows reconstruyen las decisiones a partir de los registros
duraderos de comandos e historial. Las entradas y los resultados de actividades y
workflows hijos pueden pasar de un lenguaje a otro cuando los workers anuncian el
mismo códec público y registran los mismos nombres de tipos. Consulta el
[Índice de capacidades](/docs/capabilities/) y la información que publica el entorno
de ejecución antes de depender de una función concreta de un SDK.

## Aprende con los ejemplos de tu lenguaje {#learn-from-the-matching-examples}

Usa la [Guía de inicio rápido](/docs/quickstart/) y la guía del SDK de
[Go](/docs/polyglot/go/), [PHP](/docs/polyglot/php/),
[Python](/docs/polyglot/python/), [Rust](/docs/polyglot/rust/) o
[TypeScript](/docs/polyglot/typescript/) para ejecutar ejemplos de principio a fin.

## Operación por agentes mediante un contrato explícito {#agent-operable-by-contract}

Las personas y los agentes autónomos usan el mismo contrato legible por máquinas. El
ciclo verificable es **Descubrir → Cambiar → Ejecutar → Diagnosticar → Reparar**:
manifiestos de versiones y capacidades, comandos de workflow explícitos, resultados
estructurados, historial tipado y diagnósticos de workers y colas, modificaciones
seguras y verificación posterior a los cambios. Consulta el
[Ciclo de operación para agentes](/docs/agent-operating-loop/) y la
[evaluación directa para agentes de IA](/docs/ai-agent-workflow-engine/).

## ¿Necesitas un workflow? {#do-you-need-a-workflow}

Probablemente necesitas un workflow si:

- El proceso dura minutos, horas o días.
- Debes esperar a que una persona apruebe algo.
- Debes esperar un webhook u otro evento externo.
- Necesitas pausar y continuar más tarde sin mantener un proceso en marcha.
- Necesitas poder reiniciar después de una caída sin provocar errores ni duplicar
  trabajo.

Si tu tarea es «ejecuta cinco trabajos de la cola en orden y detente en el primer
fallo», una cadena de trabajos suele encajar mejor. Durable Workflow es para los casos
en que el siguiente paso depende de un evento externo, una espera o una decisión que
no puede conocerse de antemano.
