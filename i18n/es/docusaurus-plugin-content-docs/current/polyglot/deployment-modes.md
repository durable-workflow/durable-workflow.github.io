---
sidebar_position: 2
title: Modos de despliegue
description: Ejecuta Durable Workflow en modo servicio con un Server autogestionado y descubre qué cambia cuando un despliegue Laravel integrado pasa a él.
tags:
  - deployment
  - server
  - laravel
  - polyglot
keywords:
  - modos de despliegue de Durable Workflow
  - modo servicio
  - migración desde el modo integrado
---

# Modos de despliegue {#deployment-modes}

Durable Workflow se ejecuta en modo servicio: las aplicaciones y los workers se
conectan mediante SDK a un [Server autogestionado](/docs/polyglot/server/), que
posee el estado duradero. Desde 3.52.1, Server incluye Waterline, la interfaz de
operador. Actívalo con `DW_WATERLINE_ENABLED=true`.

La biblioteca Laravel integrada (`durable-workflow/workflow`), con la que una
aplicación Laravel operaba directamente el entorno, está congelada: recibe
correcciones de seguridad, pero no funciones nuevas. Los equipos Laravel que
trasladan una aplicación existente, desde Workflow v1 o desde la biblioteca
integrada, deben seguir [Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/), incluido el puente
Laravel publicado del SDK PHP y su implementación simulada para pruebas de
Laravel.

## Elige un entorno en modo servicio {#choose-a-service-mode-runtime}

| Entorno | Quién opera el estado duradero | Qué ejecuta tu equipo | Primer paso |
| --- | --- | --- | --- |
| Server autogestionado | Tu equipo despliega, protege, escala, respalda y actualiza Server y su persistencia. | Server, clientes de aplicación y workers de Go, PHP, Python, Rust o TypeScript. Si quieres, activa la interfaz Waterline incorporada en Server. | [Server autogestionado](/docs/polyglot/server/) |

## Qué cambia cuando se traslada un despliegue integrado {#same-durable-model-different-boundary}

La biblioteca integrada y el modo servicio comparten el núcleo de v2. Cuando un
despliegue integrado existente pasa al modo servicio, cambian el alojamiento, la
autenticación y el transporte. El modo servicio expone HTTP+JSON, sin gRPC
obligatorio ni un segundo motor.

| Superficie | Modo integrado | Modo servicio | Contrato compartido |
| --- | --- | --- | --- |
| Modelo de workflow duradero | Una aplicación Laravel aloja el paquete directamente y escribe el estado de workflow en su runtime. | Un Server autogestionado conserva el estado de workflow detrás de la API de servicio. | Los ID de workflow y ejecución, historial tipado, resultados de comandos, reintentos, semántica de reparación y exportación del historial conservan el mismo contrato v2. |
| Plano de control | Código de la aplicación o herramientas locales. | API, CLI o SDK con autenticación y cabeceras de protocolo. PHP usa `DurableWorkflow\Client` de `durable-workflow/sdk`. | Política de inicios duplicados, selección de ejecución, IDs de comandos y resultados. Los comandos posteriores van al entorno que aceptó el inicio. |
| Transporte de workers | Los workers de colas Laravel ejecutan tareas de workflow y actividad dentro del despliegue de la aplicación. | Los workers se registran, hacen long polling, envían heartbeats y completan trabajo mediante el protocolo HTTP+JSON de workers. Los workers PHP remotos usan `DurableWorkflow\Worker` de `durable-workflow/sdk`. | Las leases de tareas, marcas de compatibilidad, semántica de reproducción y políticas de reintentos de actividades se mantienen. |
| Despacho predeterminado | Colas Laravel dentro de la aplicación. | Despacho por polling para workers externos. Server permite cambiarlo explícitamente. | Ciclo de disponibilidad, lease y reparación de tareas duraderas. |
| Claves de tipo de workflow y actividad | Los alias PHP pueden resolver clases locales de la aplicación. | Los workers anuncian las claves de tipo admitidas al registrarse. | Las claves de tipo públicas deben ser estables e independientes del lenguaje. No conviertas los FQCN PHP ni tipos PHP vacíos que repliquen otros tipos en el contrato público. |
| Interfaz de operador | El paquete Waterline integrado o las herramientas locales de la aplicación leen su estado duradero de Laravel en el mismo proceso. | Activa la interfaz Waterline incorporada en Server (3.52.1 y posteriores) con `DW_WATERLINE_ENABLED=true`. | Los atributos de búsqueda, memos, estado de ejecución, diagnósticos de colas y exportación del historial son hechos duraderos del runtime que posee la ejecución. Waterline no combina runtimes ni namespaces. |
| Límite de autenticación y aislamiento entre clientes | La aplicación Laravel define la autenticación que expone para sus propias rutas y sesiones. | La selección de namespace y los tokens de autenticación de Server son límites obligatorios de la API. | Los nombres de namespaces, colas de tareas, marcas de compatibilidad y contrato fijo de cargas útiles Avro deben mantenerse estables durante la transición. |
| Descubrimiento del runtime | La aplicación puede resolver servicios en el mismo proceso o mediante su configuración local. | Los workers y clientes deben dirigirse a una URL base remota explícita. | No acoples ningún modo a `APP_URL` o `APP_KEY` compartidos, suposiciones sobre localhost ni descubrimiento dentro del mismo contenedor. |
| Migración | Las ejecuciones existentes permanecen en su entorno. | Las nuevas empiezan en el entorno elegido. | No hay migración automática de ejecuciones activas. Exportar sirve para auditoría y diagnóstico, no para importar estado activo. |

## Primeros pasos con el modo servicio {#get-started}

- Un solo Server puede dar servicio a varias aplicaciones y equipos.
- Los workers, clientes del plano de control y operadores pueden usar cualquier
  lenguaje admitido.
- Los namespaces y los tokens de autenticación establecen un límite remoto
  explícito entre los clientes y el motor de workflows.
- Los nodos de Server y los workers escalan de forma independiente.
- Waterline, incorporado en Server, es la interfaz de operador para los
  namespaces gestionados por Server.

Empieza con la [guía de inicio rápido](/docs/quickstart/) y continúa con
[Server](/docs/polyglot/server/) y
[Despliegues autogestionados](/docs/deployment/). Elige después el
[SDK Go](/docs/polyglot/go/), [SDK PHP](/docs/polyglot/php/),
[SDK Python](/docs/polyglot/python/),
[SDK Rust](/docs/polyglot/rust/) o [SDK TypeScript](/docs/polyglot/typescript/). Para activar la interfaz Waterline incorporada
en un entorno autogestionado, consulta la
[API de Server](/docs/polyglot/server-api-reference/) y
[Monitorización](/docs/monitoring#built-in-waterline).

## Transición al modo servicio autogestionado {#migration-tooling-to-self-hosted-service-mode}

La ruta admitida del modo integrado al modo servicio es una adopción gradual,
no un traspaso en vivo del estado de ejecuciones en curso:

- Sigue [Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/) para los cambios en la aplicación, y
  [Migración del modo integrado a Server](/docs/polyglot/embedded-to-server)
  para la transición en Server.
- Antes de cambiar el tráfico, comprueba la versión y las capacidades del Server
  de destino con `GET /api/cluster/info`.
- Registra workers con `POST /api/worker/register` y verifica que ejecutan los
  nombres de tipos estables elegidos.
- Antes de cambiar el tráfico, comprueba la cobertura de workers compatibles
  mediante `GET /api/system/operator-metrics`, `dw worker:list` o Waterline.
- Consulta [Capacidades de clientes y workers](/docs/polyglot/cli-python-parity/)
  al sustituir llamadas locales por automatización remota.
- Usa Waterline o la exportación de historial nativa del Server como evidencia de
  auditoría. Las ejecuciones existentes terminan en su runtime de origen.

Respeta estas tres reglas:

1. Las ejecuciones existentes permanecen donde empezaron.
2. Las nuevas usan nombres estables de tipos, espacios de nombres, colas y el
   contrato Avro desde el primer cambio de tráfico.
3. Señales, consultas, actualizaciones, reparación, cancelación, terminación y
   archivo se dirigen al entorno que posee la ejecución.

## Referencias relacionadas {#related-references}

[Trasladar cargas entre runtimes](/docs/polyglot/runtime-migration/) explica cómo drenar el origen y dirigir los nuevos inicios a un Server de destino.

- [Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/)
- [Server](/docs/polyglot/server)
- [SDK PHP](/docs/polyglot/php)
- [Migración a Server](/docs/polyglot/embedded-to-server)
- [Configuración de Server](/docs/polyglot/server-config-reference)
