---
sidebar_position: 5
title: Variables de entorno de los SDK
description: Los nombres de variables de entorno que leen los SDK de Go, PHP, Python, Rust y TypeScript y sus integraciones con frameworks para la URL del Server, las credenciales, el namespace y la cola de tareas.
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
  - config
  - reference
keywords:
  - DURABLE_WORKFLOW_SERVER_URL
  - DURABLE_WORKFLOW_AUTH_TOKEN
  - DURABLE_WORKFLOW_NAMESPACE
  - DURABLE_WORKFLOW_TASK_QUEUE
  - variables de entorno de los SDK
---

# Variables de entorno de los SDK {#sdk-environment-variables}

Todos los SDK oficiales y sus integraciones con frameworks usan los mismos
nombres de variables de entorno para conectarse al Server. Define estos nombres
una vez y cualquier aplicación de Durable Workflow podrá leerlos, sea cual sea
su lenguaje.

| Ajuste | Variable | Valor predeterminado |
| --- | --- | --- |
| URL del Server | `DURABLE_WORKFLOW_SERVER_URL` | `http://localhost:8080` en las integraciones con frameworks |
| Token compartido | `DURABLE_WORKFLOW_AUTH_TOKEN` | ninguno |
| Token de cliente | `DURABLE_WORKFLOW_CLIENT_TOKEN` (opcional) | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Token de worker | `DURABLE_WORKFLOW_WORKER_TOKEN` (opcional) | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Namespace | `DURABLE_WORKFLOW_NAMESPACE` | `default` |
| Cola de tareas | `DURABLE_WORKFLOW_TASK_QUEUE` | el valor predeterminado del SDK o de la integración |

La URL del Server es el origen sin ruta, como `https://workflow.example.com`.
Los SDK añaden la ruta `/api` por su cuenta.

## Cómo se resuelven los valores {#resolution}

- La configuración pasada en el código siempre prevalece sobre el entorno.
- Un valor vacío cuenta como no definido.
- `DURABLE_WORKFLOW_AUTH_TOKEN` es una sola credencial para ambos roles. Cuando
  cada rol tiene su propia credencial, define `DURABLE_WORKFLOW_CLIENT_TOKEN`
  para los procesos que inician e inspeccionan workflows, y
  `DURABLE_WORKFLOW_WORKER_TOKEN` para los procesos que consultan tareas. Un
  token específico de un rol sustituye al token compartido solo para ese rol.
- Cada proceso necesita solo la credencial de su rol. Un proceso web puede
  ejecutarse sin el token de worker.

## Qué SDK las leen {#sdk-support}

| SDK | Lee el entorno | Primera versión con estos nombres |
| --- | --- | --- |
| Go | La [integración con Laravel Go](./go.md#laravel-go). El SDK principal no lee el entorno: pasa los valores a `client.Config` y `worker.Config`. | Integración con Laravel Go v0.10.0 |
| PHP | El [puente Laravel](./php.md#laravel-and-symfony-bridges), mediante su `config/durable-workflow.php` publicado. Un `Client` independiente del framework no lee el entorno. | SDK PHP 3.51.0 |
| Python | [`Client.from_env()`](https://python.durable-workflow.com/guides/client/#settings-from-the-environment) y `EnvironmentConfig.from_env()`. Construir `Client(...)` directamente no lee el entorno. | SDK de Python 2.44.0 |
| Rust | La [integración `durable-workflow-laravel`](./rust-coming-from-laravel-workflows.md). El SDK principal no lee el entorno: pasa los valores a `Client::builder`. | `durable-workflow-laravel` 0.7.0 |
| TypeScript | Ninguna. Pasa los valores a `Client` y `Worker`, leyendo estos nombres de `process.env` o del equivalente de tu runtime si los quieres. | No aplica |

Una aplicación Laravel en PHP cuyo `config/durable-workflow.php` se publicó con
una versión anterior del SDK sigue leyendo los nombres con los que se publicó.
Vuelve a publicar la configuración o copia sus entradas `runtime_url` y
`namespace` de la configuración del paquete.

## Alias aceptados {#aliases}

Las versiones anteriores leían algunos ajustes con otros nombres. Se siguen
aceptando. Si ambos están definidos, prevalece el nombre de la tabla anterior.

| Variable | Alias aceptado |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | `DURABLE_WORKFLOW_RUNTIME_URL` |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | `DURABLE_WORKFLOW_TOKEN` |
| `DURABLE_WORKFLOW_NAMESPACE` | `DURABLE_WORKFLOW_RUNTIME_NAMESPACE` |

Estos son los nombres que leen las aplicaciones y los workers. Los ajustes
`DW_*` propios del Server se enumeran en la [referencia de configuración del Server](./server-config-reference.md),
y los del CLI `dw`, en la [guía del CLI](./cli.mdx#configure).
