---
sidebar_position: 15
description: Dónde preguntar sobre Durable Workflow, qué puedes operar por tu cuenta, qué soporte comercial hay y cómo patrocinar el proyecto.
---

# Soporte {#support}

Durable Workflow es de código abierto bajo la licencia MIT. No necesitas un
contrato para desarrollar con él ni para usarlo en producción.

## Pregunta a la comunidad {#community-support}

- **[GitHub
  Discussions](https://github.com/durable-workflow/workflow/discussions)** para
  preguntas e ideas. Quien tenga la misma pregunta más adelante encontrará allí
  la respuesta.
- **[Discord](https://discord.gg/xu5aDDpqVy)** para preguntas rápidas.
- **Un issue** en el [repositorio](https://github.com/durable-workflow) del
  Server, de la CLI o de tu SDK para un error. Indica qué versiones usas y añade
  la salida de `dw debug workflow <workflow-id>` si un workflow no hace lo que
  esperas.

Responden voluntarios, así que no hay un plazo garantizado.

## Qué puedes operar sin nosotros {#deployment-support-boundary}

La documentación cubre por completo estos casos:

- **[Un Server](./deployment.md#single-node-production)** en tu máquina o en
  producción, con Docker Compose
- **[Dos o tres Servers](./deployment.md#small-clustered-deployments)** con una
  base de datos compartida
- **[Kubernetes](./deployment.md#helm-chart-for-kubernetes)** con el chart de
  Helm

Habla primero con nosotros si necesitas varias regiones, conmutación automática
de la base de datos o tu propio acuerdo de nivel de servicio. Todo eso depende
de tu entorno, y no tenemos una receta que sirva para todos.

## Soporte comercial {#commercial-support-optional}

La persona que mantiene el proyecto ofrece ayuda de pago. Temas habituales:

- **Antes de empezar:** revisión de tus workflows y del despliegue, incluida su
  seguridad
- **Crecimiento:** dimensionamiento, copias de seguridad, actualizaciones e
  instalaciones más grandes
- **Problemas:** workflows atascados, errores de reproducción y otros
  comportamientos difíciles de explicar
- **Cambios para ti:** correcciones para la versión que usas e integraciones con
  tus sistemas

Escribe a **support@durable-workflow.com** y describe qué estás construyendo.
Con gusto empezamos con una conversación breve.

## Patrocinadores {#sponsors}

Los patrocinadores y los voluntarios mantienen vivo el proyecto. Gracias:

- <a href="https://freispace.com" target="_blank" rel="noopener sponsored">Freispace Resource Scheduling</a>
- <a href="https://translateabook.com" target="_blank" rel="noopener sponsored">Translate a Book</a>

Puedes unirte a ellos en [GitHub
Sponsors](https://github.com/sponsors/durable-workflow).
