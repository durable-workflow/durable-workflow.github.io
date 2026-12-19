---
sidebar_position: 2
title: Índice de capacidades de 2.0
description: Índice de canales en modo servicio, versiones mínimas de SDK, contratos de protocolo y capacidades de Durable Workflow 2.0 para Go, PHP, Python y Rust.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - capacidades de Durable Workflow 2.0
  - SDK Go PHP Python Rust
  - SDK de Go v1
  - matriz de funcionalidades del motor de workflows
  - versiones mínimas exactas de funcionalidades
---

# Índice de capacidades de Durable Workflow 2.0 {#durable-workflow-20-capability-index}

Este es el índice de capacidades de la línea estable Durable Workflow 2.0.
Durable Workflow funciona en modo servicio: un Server autogestionado conserva el
estado duradero y los workers de cualquier lenguaje admitido se conectan a él
por HTTP.

## Canales instalables admitidos {#supported-installable-channels}

Las identidades exactas de los artefactos corresponden a los registros de
paquetes y a los metadatos de publicación, no a este resumen de capacidades.

| Interfaz | Canal admitido | Función en este índice |
| --- | --- | --- |
| Server | 2.0 estable | Runtime nativo autogestionado para los protocolos v2 del plano de control y de workers. |
| CLI | 2.0 estable | Cliente de operador y diagnóstico con salida legible por máquina. |
| SDK de Go | v1 estable | Cliente y worker de workflows y actividades `go.durable-workflow.com/sdk` en modo servicio para un Server nativo autogestionado. Requiere Go 1.26 o 1.27. |
| SDK de PHP | 2.0 estable | Cliente y worker en modo servicio, independiente del framework, con puentes para Laravel y Symfony. |
| SDK de Python | 2.0 estable | Cliente y worker en modo servicio. |
| SDK de Rust | 2.0 estable | Cliente y worker en modo servicio. |
| Waterline | 2.0 estable | Interfaz de operador incorporada en Server desde 3.52.1, desactivada de forma predeterminada. La imagen de servicio `durableworkflow/waterline` está obsoleta y recibe correcciones de seguridad hasta 2027-06-30; consulta la [guía de migración](/docs/waterline-migration/). |

Go, PHP, Python y Rust son los cuatro lenguajes estables con SDK oficiales en modo
servicio. Comparten nombres de tipo estables de cadena, un modelo de comandos e
historial duradero, versión `2` del plano de control, versión mayor `1` del
protocolo de workers y el sobre público de cargas útiles. Rust es un SDK de
workflows: ejecuta código determinista de workflow, actividades y servicios de
workers, además de llamadas de protocolo de bajo nivel. Python combina la
autoría de workflows con interfaces de cliente para namespaces, programaciones,
workers, colas, historial, reparación y otras operaciones.

El SDK de Go tiene su propia línea de versiones, que empieza en `v1.0.0`.
Usa los mismos protocolos y el mismo formato de cargas útiles, de modo que un
worker Go intercambia entradas y resultados con workers PHP, Python y Rust. Cada
fila siguiente indica el soporte del SDK de Go y sus límites, y la
[guía del SDK de Go](/docs/polyglot/go/) documenta su API.

La evidencia de capacidades que
sigue solo se aplica si el runtime elegido anuncia el contrato necesario.

El SDK de PHP 2.3.2, el SDK de Python 2.5.7 y el SDK de Rust 3.5.0 usan por
defecto el protocolo de workers `1.20`. Los workers predeterminados necesitan
un Server que anuncie `1.20` o posterior dentro de la versión mayor `1`. Cada
SDK también permite seleccionar explícitamente `1.19` para un Server anterior
compatible. La cancelación cooperativa requiere `1.20` y habilitar explícitamente
su capacidad. El descubrimiento del runtime y los metadatos publicados del SDK
elegido determinan la compatibilidad. Consulta
[Compatibilidad de versiones](/docs/compatibility/) y
[Protocolo de workers](/docs/polyglot/worker-protocol/).

## Despliegues integrados o v1 existentes {#existing-embedded-or-v1-deployments}

La biblioteca Laravel integrada (`durable-workflow/workflow`) y Workflow v1 no
son canales del modo servicio, y este índice no los cubre. La biblioteca está
congelada: recibe correcciones de seguridad, pero no funciones nuevas, y no se
retira nada para los usuarios existentes. Para llevar una aplicación existente
al modo servicio, sigue
[Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/). El
[runbook de integrado a Server](/docs/polyglot/embedded-to-server/) cubre los
pasos del lado de Server, incluida la importación de las ejecuciones integradas
que reúnan los requisitos.

## Capacidades y versiones mínimas de SDK {#capability-and-sdk-floors}

Cada fila describe el modo servicio: un Server autogestionado opera el runtime y
los workers de los SDK oficiales ejecutan el código de workflows y actividades.
La columna de SDK registra las diferencias deliberadamente. Una entrada vacía o
un SDK limitado no implica paridad.

| Capacidad | Contrato actual de 2.0 y versión mínima oficial | Evidencia explícita de 2.0 |
| --- | --- | --- |
| Workflows | Los workers remotos Go, PHP, Python y Rust permiten escribir workflows deterministas. | [SDK de Go](/docs/polyglot/go/#workflows), [SDK de PHP](/docs/polyglot/php/), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Actividades y servicios | Los cuatro SDK en modo servicio permiten escribir actividades. Los workflows y actividades Go y Rust se ejecutan en servicios de workers oficiales. Python y PHP también ofrecen clientes oficiales de control y servicio. | [Opciones de actividad en los SDK](/docs/polyglot/activity-options/), [Actividades en el SDK de Go](/docs/polyglot/go/#activities), [SDK de PHP](/docs/polyglot/php/), [Ejecución externa](/docs/polyglot/external-execution/) |
| Llamadas de servicio entre espacios de nombres | El SDK de Go 1.15.0 y posteriores, el SDK de PHP y el SDK de Python crean operaciones de servicio duraderas registradas con espera de finalización o solo admisión y resultados registrados. El espacio de destino en PHP en modo servicio usa actualmente la opción de array `namespace`. Las llamadas de autoría Rust no están disponibles hasta [sdk-rust #86](https://github.com/durable-workflow/sdk-rust/issues/86). | [Catálogo compartido y soporte de SDK](/docs/polyglot/service-operations/), [Operaciones de servicio en el SDK de Go](/docs/polyglot/go/#service-operations) |
| Señales | Las interfaces de workflow de Go, PHP, Python y Rust ofrecen modificaciones duraderas y asíncronas en sus versiones mínimas actuales. Los clientes Go envían señales, con claves de solicitud y reintentos preparados, y usan signal-with-start; los workflows Go esperan señales y envían señales a otros workflows. | [Señales en el SDK de Go](/docs/polyglot/go/#signals), [Señales de workflow](/docs/polyglot/workflow-signals/), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Consultas | Se admiten consultas de solo lectura mediante reproducción. Go, PHP, Python y Rust ofrecen manejadores y clientes de consultas. Las tareas de consulta reproducidas de Rust requieren el protocolo de workers `1.8` o posterior, y las consultas de Go requieren Native Server 3.30.0 o posterior. | [Consultas en el SDK de Go](/docs/polyglot/go/#queries), [SDK de PHP](/docs/polyglot/php/), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Actualizaciones | Go, PHP, Python y Rust ofrecen interfaces de cliente y manejadores de worker para actualizaciones. `worker.RegisterUpdateValidator` de Go y los validadores declarados de Python utilizan validación síncrona previa a la aceptación cuando el descubrimiento de Server anuncia ese contrato exacto: la aceptación sigue a la aprobación, mientras que el rechazo, la pérdida del worker, el tiempo de espera agotado y una finalización sin autoridad válida fallan explícitamente. PHP y Rust no ofrecen autoría de validadores y no declaran ninguno. | [Actualizaciones en el SDK de Go](/docs/polyglot/go/#updates), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/#workflow-updates) |
| Temporizadores | Los temporizadores duraderos respaldados por el runtime del servicio se reproducen en Go, PHP, Python y Rust. Los temporizadores de Go usan segundos enteros. | [Workflows en el SDK de Go](/docs/polyglot/go/#workflows), [Duraciones en el SDK de PHP](/docs/polyglot/php/#durations), [SDK de Rust](/docs/polyglot/rust/) |
| Reintentos | La política duradera de reintentos de actividades se registra con el comando. Go, PHP, Python y Rust ofrecen opciones de reintento de actividades en sus versiones mínimas actuales. | [Opciones de actividad en los SDK](/docs/polyglot/activity-options/), [Actividades en el SDK de Go](/docs/polyglot/go/#activities), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Tiempos de espera | Los runtimes en modo servicio de Server autogestionado aplican las familias de tiempos de espera de actividades y workflows. Rust incluye opciones de actividad y plazos de ejecución del workflow y de inicio de la ejecución. Go solo establece tiempos de espera de actividades; sus opciones de inicio no incluyen tiempo de espera de ejecución del workflow ni de la ejecución. | [Opciones de actividad en los SDK](/docs/polyglot/activity-options/), [Actividades en el SDK de Go](/docs/polyglot/go/#activities), [SDK de Rust](/docs/polyglot/rust/) |
| Workflows hijos | Go, PHP, Python y Rust inician y esperan hijos duraderos. La identidad de tipo entre lenguajes es una cadena estable y las cargas útiles de los hijos usan el sobre compartido. Go inicia un hijo en la cola del padre con un ID asignado por Server y establece sus políticas de cancelación y de cierre del padre. | [Cancelación en el SDK de Go](/docs/polyglot/go/#cancellation), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Composición paralela determinista | `all()`/`parallel()` de PHP, list-yield anidado de Python y `WorkflowContext::parallel()`/`join()` de Rust programan grupos de actividades, workflows hijos, temporizadores, grupos mixtos y anidados mediante comandos ordinarios. Los tres publican metadatos compartidos de identidad y ruta del grupo, y restauran los resultados en el orden de las entradas anidadas. `workflow.Parallel` y `workflow.All` de Go 1.11.0 agrupan actividades, workflows hijos y temporizadores, mixtos y anidados, y devuelven los resultados en el orden de entrada. Las esperas de condición solo se agrupan entre sí. Los grupos de actividades o temporizadores admiten actualizaciones y entrega de cancelación; los grupos con un hijo admiten solo actualizaciones; los grupos de esperas de condición no admiten ninguna de las dos. | [SDK de Go](/docs/polyglot/go/#parallel-groups), [SDK de Python](/docs/polyglot/python/#fan-out), [SDK de Rust](/docs/polyglot/rust/#deterministic-parallel-groups) |
| <span id="durable-first-completion-selection-capability">Selección duradera de la primera finalización</span> | Los SDK de servicio de PHP, Python y Rust inician miembros independientes de actividad, workflow hijo, temporizador, espera de entrada externa y grupos anidados. Se persiste un ganador con identidad estable de miembro. Los demás continúan y conservan handles para esperar o cancelar. El soporte de Go es parcial: `workflow.Select` hace competir dos futures, en cualquier orden: una actividad y un temporizador (Native Server 3.49.0 o posterior), un workflow hijo y una señal, o dos señales (Go 1.11.0), un workflow hijo o un grupo de hijos con una condición, o un grupo de hijos con una señal (Go 1.12.0), y un workflow hijo o un grupo de hijos con un temporizador, o un temporizador con una condición (Go 1.17.0, Native Server 3.67.0 o posterior). `CancelLosers` cancela una actividad o un temporizador perdedor, y solo una selección de actividad y temporizador admite entrega de cancelación. | [SDK de Go](/docs/polyglot/go/#selection), [SDK de PHP](/docs/polyglot/php/#first-completion-selection), [SDK de Python](/docs/polyglot/python/#first-completion-selection), [SDK de Rust](/docs/polyglot/rust/#durable-first-completion-selection) |
| Compensación de sagas | `workflow.Saga` de Go, los helpers Saga de PHP, `WorkflowContext.saga()` de Python y `WorkflowContext::saga()` de Rust registran compensaciones duraderas después del éxito de la operación hacia delante y las ejecutan secuencialmente en orden inverso por defecto. Go, Python y Rust se detienen en el primer fallo de compensación y conservan tanto el fallo inicial como el de compensación. Go y PHP también ofrecen una política opcional de continuación tras errores, y PHP una política opcional de ejecución paralela. | [SDK de Go](/docs/polyglot/go/#saga-compensation), [SDK de Python](/docs/polyglot/python/#saga-compensation), [SDK de Rust](/docs/polyglot/rust/#saga-compensation) |
| Cancelación | Go, PHP, Python y Rust en modo servicio admiten solicitudes cooperativas de cancelación con una identidad raíz, un plazo inmutable y limpieza acotada en workers que las habilitan explícitamente. La cancelación terminal inmediata sigue disponible con seguridad sobre la ejecución seleccionada y resultados con tipos definidos. Los workers Go necesitan Native Server 3.42.0 o posterior, y los grupos de esperas de condición de Go no reciben la cancelación. | [Cancelación en modo servicio](/docs/polyglot/cancellation/), [SDK de Go](/docs/polyglot/go/#cancellation), [SDK de Rust](/docs/polyglot/rust/) |
| Terminación | La terminación cierra una ejecución de inmediato con un resultado terminal propio; está disponible en los runtimes de Server autogestionado, el CLI y las interfaces de control de Go, PHP, Python y Rust. | [API de Server](/docs/polyglot/server-api-reference/), [Referencia del CLI](/docs/polyglot/cli-reference/), [SDK de Go](/docs/polyglot/go/#cancellation) |
| Side effects | Go, PHP, Python y Rust registran valores no deterministas exactamente una vez y decodifican el valor registrado durante la reproducción. Go también registra enteros aleatorios y UUID. | [Workflows en el SDK de Go](/docs/polyglot/go/#workflows), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Workflow Streams | Go (desde 1.11.0), PHP, Python y Rust ofrecen operaciones tipadas para listar, describir, suscribirse o reanudar por posición, añadir, cerrar y marcar errores en flujos de salida asociados a una ejecución y gestionados por Server. Los cuatro permiten emitir de forma segura para la reproducción a partir de una identidad de comando duradera; las emisiones de Go requieren Native Server 3.62.0 o posterior. Python resuelve cargas útiles externas con su controlador de almacenamiento configurado. Go, PHP y Rust conservan referencias opacas. | [Workflow Streams](/docs/polyglot/workflow-streams/), [Matriz exacta de SDK](/workflow-stream-capabilities.json), [Escenarios de runtime](/platform-conformance/workflow-stream-runtime-scenarios.json) |
| Marcadores de versión | Go, PHP, Python y Rust ofrecen marcadores duraderos de versión para evolucionar el código de forma compatible. Go usa `workflow.Patched` y `workflow.DeprecatePatch`, y declara los parches escalonados con `SupportedPatchIDs`. | [Despliegue por ID de compilación de workers](/docs/polyglot/worker-build-id-rollout/), [Workflows en el SDK de Go](/docs/polyglot/go/#workflows), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Reproducción determinista | Los workers de workflow de Go, PHP, Python y Rust reconstruyen decisiones a partir del historial duradero e informan del no determinismo con tipos definidos, sin volver a ejecutar trabajo externo. Go también reproduce sin conexión historiales exportados con el comparador de comandos del worker. | [Protocolo de workers](/docs/polyglot/worker-protocol/), [Conformidad de la plataforma](/docs/platform-conformance/), [Reproducción en el SDK de Go](/docs/polyglot/go/#replay), [SDK de Rust](/docs/polyglot/rust/) |
| Programaciones | Los runtimes de Server autogestionado gestionan las programaciones duraderas. Go (desde 1.10.0), PHP, Python y el CLI ofrecen operaciones de programación. Rust no ofrece una API de gestión de programaciones. | [Referencia del CLI](/docs/polyglot/cli-reference/), [SDK de Go](/docs/polyglot/go/#schedules), [SDK de Python](/docs/polyglot/python/#schedules) |
| Namespaces | Los runtimes en modo servicio están limitados por namespace. Los clientes PHP/Python y el CLI gestionan namespaces cuando el runtime elegido expone esa operación. Los workers y clientes Go y Rust se dirigen a un namespace, pero no ofrecen administración de namespaces en la versión mínima actual. | [Namespaces, autenticación y workers](/docs/polyglot/namespace-auth-workers/), [API de Server](/docs/polyglot/server-api-reference/) |
| Atributos de búsqueda | Los runtimes de Server autogestionado indexan atributos de búsqueda tipados. PHP y Python ofrecen interfaces de autoría y control; el CLI y las API de operador permiten descubrirlos y filtrarlos de forma estructurada. El SDK de Go no establece ni consulta atributos de búsqueda. | [Lenguaje de consultas de visibilidad](/docs/polyglot/visibility-query-language/), [SDK de Python](/docs/polyglot/python/#search-attributes) |
| Compatibilidad de workers | Los SDK registran runtime, versión del SDK, ID de compilación, tipos admitidos, versión del protocolo y capacidad. El servidor publica las versiones aceptadas y los hechos de enrutamiento. El SDK de Go registra su runtime, la versión del SDK, un ID de compilación opcional, los tipos admitidos, las huellas de las definiciones de workflow, la versión del protocolo y la capacidad de slots. | [Compatibilidad](/docs/compatibility/), [Compatibilidad y enrutamiento de workers](/docs/polyglot/worker-compatibility-routing/) |
| Actividades locales | Disponibles en el SDK de Go 1.10.0 y en el SDK de Rust 3.1.0, con habilitación explícita del worker, y en los SDK de servicio PHP y Python. El SDK de Go 1.13.0 también las ejecuta en ámbitos de cancelación y grupos paralelos. | [Matriz de compatibilidad en modo servicio](/docs/polyglot/portable-worker-affinity/) |
| Sesiones de workers | Disponibles en el SDK de Go 1.14.0 y en el SDK de Rust 3.2.0, con habilitación explícita del worker, y en los SDK de servicio PHP y Python. | [Matriz de compatibilidad en modo servicio](/docs/polyglot/portable-worker-affinity/), [SDK de Python](/docs/polyglot/python/#worker-sessions) |
| Ejecución sticky | Disponible en el SDK de servicio PHP. Go (desde 1.13.0), Python y Rust también ofrecen cachés de historial opcionales y acotadas que deben habilitarse explícitamente en el worker. Todos los workers deben seguir reproduciendo correctamente desde cero. | [Matriz de compatibilidad en modo servicio](/docs/polyglot/portable-worker-affinity/) |
| Interoperabilidad de códecs | Go, PHP, Python y Rust usan el sobre público `codec` + `blob` y un único esquema recursivo fijo Avro Value. Las ramas con nombre preservan enteros frente a doubles, texto frente a bytes, booleanos frente a enteros y listas frente a mapas. El códec de Go está escrito a mano y se verifica con los vectores de referencia compartidos. | [Protocolo Avro Value](/docs/polyglot/avro-value-protocol/), [Protocolo de workers](/docs/polyglot/worker-protocol/), [Paquetes del SDK de Go](/docs/polyglot/go/#packages), [SDK de Rust](/docs/polyglot/rust/) |
| Diagnósticos | Server, el CLI, los clientes SDK y Waterline exponen el historial de ejecuciones, el estado de tareas y workers y los fallos con tipos definidos. El cliente Go lista workflows y las ejecuciones de un workflow, describe una ejecución y lee su resultado, pero no lee páginas del historial. | [Monitorización](/docs/monitoring/), [Referencia del CLI](/docs/polyglot/cli-reference/), [API de operador de Waterline](/docs/waterline-operator-api/) |
| Herramientas de agentes | El ciclo Descubrir -> Cambiar -> Ejecutar -> Diagnosticar -> Reparar está disponible mediante manifiestos públicos, esquemas, operaciones HTTP, JSON del CLI, clientes SDK, historial y diagnósticos con tipos definidos y modificaciones seguras. El cliente Go cubre las operaciones de ejecución, listado, descripción, mensajes, cancelación y terminación, no el descubrimiento ni la reparación. | [Contrato de herramientas para agentes](/docs/agent-tooling-contract/), [Ciclo operativo de agentes](/docs/agent-operating-loop/) |

## Límite de interoperabilidad de cargas útiles {#payload-interoperability-boundary}

Las llamadas a workflows y actividades entre lenguajes no pasan objetos PHP
serializados, pickles de Python ni tipos de implementación Rust. Pasan nombres
de tipo de cadena registrados y un sobre público de cargas útiles. Con `avro`,
los SDK de PHP, Python y Rust utilizan la implementación oficial de su lenguaje,
el SDK de Go usa su propio códec verificado con los vectores de referencia
compartidos, y los cuatro usan el mismo esquema fijo Value. Los mapas, listas,
cadenas, bytes, enteros, doubles,
booleanos y nulos decodificados conservan su tipo primitivo. Las clases
específicas de un lenguaje solo se reconstruyen dentro de su propio SDK.

Este contrato se aplica a entradas y resultados de workflow, workflows hijos,
entradas y resultados de actividad, señales, consultas, actualizaciones y
ejecución externa. Los despliegues deben verificar los códecs anunciados por
`GET /api/cluster/info` antes de admitir un worker.

## Alcance de publicación y madurez {#release-and-maturity-boundary}

Los contratos de plataforma de este índice constituyen la interfaz del producto
estable 2.0. Usa el [evaluador para agentes de IA](/docs/ai-agent-workflow-engine/)
para decidir de forma concisa si se ajusta a tus necesidades.
