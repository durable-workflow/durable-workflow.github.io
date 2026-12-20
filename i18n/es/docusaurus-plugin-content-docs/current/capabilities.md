---
sidebar_position: 2
title: Índice de capacidades
description: Índice de canales en modo servicio, versiones mínimas de SDK, contratos de protocolo y capacidades de Durable Workflow para Go, PHP, Python, Rust y TypeScript.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - capacidades de Durable Workflow
  - SDK Go PHP Python Rust TypeScript
  - SDK de Go v1
  - matriz de funcionalidades del motor de workflows
  - versiones mínimas exactas de funcionalidades
---

# Índice de capacidades {#capability-index}

Este es el índice de capacidades de Durable Workflow.
Durable Workflow funciona en modo servicio: un Server autogestionado conserva el
estado duradero y los workers de cualquier lenguaje admitido se conectan a él
por HTTP.

## Canales instalables admitidos {#supported-installable-channels}

Las identidades exactas de los artefactos corresponden a los registros de
paquetes y a los metadatos de publicación, no a este resumen de capacidades.

| Interfaz | Canal admitido | Función en este índice |
| --- | --- | --- |
| Server | Estable (3.x) | Runtime nativo autogestionado para los protocolos v2 del plano de control y de workers. |
| CLI | Estable (2.x) | Cliente de operador y diagnóstico con salida legible por máquina. |
| SDK de Go | Estable (v1) | Cliente y worker de workflows y actividades `go.durable-workflow.com/sdk` en modo servicio para un Server nativo autogestionado. Requiere Go 1.26 o 1.27. |
| SDK de PHP | Estable (3.x) | Cliente y worker en modo servicio, independiente del framework, con puentes para Laravel y Symfony. |
| SDK de Python | Estable (2.x) | Cliente y worker en modo servicio. |
| SDK de Rust | Estable (6.x) | Cliente y worker en modo servicio. |
| SDK de TypeScript | Estable (0.1) | Cliente `@durable-workflow/sdk` y worker de workflows y actividades en modo servicio. Requiere Node.js 22.18 o posterior, Bun o Deno; el cliente también funciona en Cloudflare Workers y en navegadores. |
| Waterline | Incorporado en Server | Interfaz de operador incorporada en Server desde 3.52.1, desactivada de forma predeterminada. La imagen de servicio `durableworkflow/waterline` está obsoleta y recibe correcciones de seguridad hasta 2027-06-30; consulta la [guía de migración](/docs/waterline-migration/). |

Go, PHP, Python, Rust y TypeScript son los cinco lenguajes estables con SDK
oficiales en modo servicio. Comparten nombres de tipo estables de cadena, un modelo de comandos e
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

El SDK de TypeScript también tiene su propia línea de versiones. Sus workflows
son funciones `async` que se reproducen, sus workers se registran con el
protocolo de workers `1.20` e intercambia entradas y resultados con workers Go,
PHP, Python y Rust. Cada fila siguiente indica su soporte y sus límites, y la
[guía del SDK de TypeScript](/docs/polyglot/typescript/) documenta su API.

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

| Capacidad | Contrato actual y versión mínima oficial | Evidencia |
| --- | --- | --- |
| Workflows | Los workers remotos Go, PHP, Python, Rust y TypeScript permiten escribir workflows deterministas. El código de workflow de PHP, Python y Rust lee su ID de workflow y su ID de ejecución, un reloj seguro para la reproducción y un logger consciente de la reproducción. El código de workflow de Go tiene un reloj y un logger seguros para la reproducción, pero no ID de workflow ni de ejecución. El código de workflow de TypeScript no tiene ninguno de los tres. | [SDK de Go](/docs/polyglot/go/#workflows), [SDK de PHP](/docs/polyglot/php/), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/), [SDK de TypeScript](/docs/polyglot/typescript/) |
| Actividades y servicios | Los cinco SDK en modo servicio permiten escribir actividades. Los workflows y actividades Go, Rust y TypeScript se ejecutan en servicios de workers oficiales. Python y PHP también ofrecen clientes oficiales de control y servicio. | [Opciones de actividad en los SDK](/docs/polyglot/activity-options/), [Actividades en el SDK de Go](/docs/polyglot/go/#activities), [SDK de PHP](/docs/polyglot/php/), [Actividades en el SDK de TypeScript](/docs/polyglot/typescript/#activities), [Ejecución externa](/docs/polyglot/external-execution/) |
| Llamadas de servicio entre espacios de nombres | El SDK de Go 1.15.0 y posteriores, el SDK de PHP y el SDK de Python crean operaciones de servicio duraderas registradas con espera de finalización o solo admisión y resultados registrados. El espacio de destino en PHP en modo servicio usa actualmente la opción de array `namespace`. Las llamadas de autoría Rust no están disponibles hasta [sdk-rust #86](https://github.com/durable-workflow/sdk-rust/issues/86). El SDK de TypeScript no permite escribir llamadas de servicio. | [Catálogo compartido y soporte de SDK](/docs/polyglot/service-operations/), [Operaciones de servicio en el SDK de Go](/docs/polyglot/go/#service-operations) |
| Señales | Las interfaces de workflow de Go, PHP, Python, Rust y TypeScript ofrecen modificaciones duraderas y asíncronas en sus versiones mínimas actuales. Los clientes Go envían señales, con claves de solicitud y reintentos preparados, y usan signal-with-start; los workflows Go esperan señales y envían señales a otros workflows. Los clientes TypeScript envían señales y usan signal-with-start; los workflows TypeScript esperan y manejan señales, pero no envían señales a otros workflows. | [Señales](/docs/features/signals/), [Señales en el SDK de Go](/docs/polyglot/go/#signals), [Señales en el SDK de TypeScript](/docs/polyglot/typescript/#signals), [Señales de workflow](/docs/polyglot/workflow-signals/), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Flujos de mensajes | Server autogestionado mantiene, para cada instancia de workflow, flujos de mensajes entrantes ordenados y deduplicados, con un cursor propiedad de Server que continue-as-new traslada a la siguiente ejecución. Los workflows de PHP (`WorkflowContext::messageStream()`), Python (`ctx.message_stream()`) y Rust (`ctx.message_stream()`) reciben los mensajes por lotes, y sus clientes los añaden. Los SDK de Go y TypeScript no ofrecen flujos de mensajes. | [Flujos de mensajes](/docs/features/message-streams/) |
| Consultas | Se admiten consultas de solo lectura mediante reproducción. Go, PHP, Python, Rust y TypeScript ofrecen manejadores y clientes de consultas. Las tareas de consulta reproducidas de Rust requieren el protocolo de workers `1.8` o posterior, y las consultas de Go requieren Native Server 3.30.0 o posterior. | [Consultas](/docs/features/queries/), [Consultas en el SDK de Go](/docs/polyglot/go/#queries), [Consultas en el SDK de TypeScript](/docs/polyglot/typescript/#queries), [SDK de PHP](/docs/polyglot/php/), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Actualizaciones | Go, PHP, Python, Rust y TypeScript ofrecen interfaces de cliente y manejadores de worker para actualizaciones. `worker.RegisterUpdateValidator` de Go, los validadores declarados de Python y `updateValidators` de TypeScript utilizan validación síncrona previa a la aceptación cuando el descubrimiento de Server anuncia ese contrato exacto: la aceptación sigue a la aprobación, mientras que el rechazo, la pérdida del worker, el tiempo de espera agotado y una finalización sin autoridad válida fallan explícitamente. El SDK de PHP 3.32.0 y posteriores (`#[UpdateValidator]`) y el SDK de Rust 4.25.0 y posteriores (`Worker::register_update_validator`) también permiten escribir validadores. Los manejadores de actualización de TypeScript deben resolverse sin esperar una llamada duradera. | [Actualizaciones](/docs/features/updates/), [Actualizaciones en el SDK de Go](/docs/polyglot/go/#updates), [Actualizaciones en el SDK de TypeScript](/docs/polyglot/typescript/#updates), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/#workflow-updates) |
| Temporizadores | Los temporizadores duraderos respaldados por el runtime del servicio se reproducen en Go, PHP, Python, Rust y TypeScript. Los temporizadores de Go y de TypeScript usan segundos enteros. Los cinco abren esperas de condición duraderas con un tiempo de espera opcional. | [Temporizadores](/docs/features/timers/), [Esperas de condición](/docs/features/condition-waits/), [Workflows en el SDK de Go](/docs/polyglot/go/#workflows), [Duraciones en el SDK de PHP](/docs/polyglot/php/#durations), [SDK de Rust](/docs/polyglot/rust/), [Temporizadores en el SDK de TypeScript](/docs/polyglot/typescript/#timers) |
| Reintentos | La política duradera de reintentos de actividades se registra con el comando. Go, PHP, Python, Rust y TypeScript ofrecen opciones de reintento de actividades en sus versiones mínimas actuales. | [Opciones de actividad en los SDK](/docs/polyglot/activity-options/), [Actividades en el SDK de Go](/docs/polyglot/go/#activities), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Tiempos de espera | Los runtimes en modo servicio de Server autogestionado aplican las familias de tiempos de espera de actividades y workflows. Los cinco SDK establecen tiempos de espera de actividades. PHP, Python, Rust y TypeScript también establecen tiempos de espera de ejecución del workflow y de la ejecución al iniciar; las opciones de inicio de Go no incluyen ninguno de los dos, aunque una acción de programación de Go puede establecerlos. Los workers de PHP, Python y Rust admiten la limpieza por tiempo de espera activada por un plazo, pero ningún cliente de SDK establece `timeout_cleanup_seconds`. | [Tiempos de espera](/docs/features/timeouts/), [Opciones de actividad en los SDK](/docs/polyglot/activity-options/), [Actividades en el SDK de Go](/docs/polyglot/go/#activities), [SDK de Rust](/docs/polyglot/rust/) |
| Continuar como nueva ejecución | Go, PHP, Python, Rust y TypeScript continúan una ejecución como nueva con un historial nuevo. PHP, Python, Rust y TypeScript pueden cambiar el tipo de workflow y la cola de tareas; Go continúa el mismo tipo en la misma cola. PHP, Python y Rust pueden mover la cadena a la compilación promovida. Solo Rust expone al código de workflow el presupuesto de historial de Server. | [Continuar como nueva ejecución](/docs/features/continue-as-new/), [Despliegue por ID de compilación de workers](/docs/polyglot/worker-build-id-rollout/#move-a-chain-at-its-next-continuation) |
| Workflows hijos | Go, PHP, Python, Rust y TypeScript inician y esperan hijos duraderos. La identidad de tipo entre lenguajes es una cadena estable y las cargas útiles de los hijos usan el sobre compartido. Go inicia un hijo en la cola del padre con un ID asignado por Server y establece sus políticas de cancelación y de cierre del padre. PHP y TypeScript establecen un ID de workflow hijo; Python y Rust lo dejan en manos de Server. PHP, Python y Rust establecen una política de reintentos del hijo; TypeScript establece timeouts, pero ninguna política de reintentos. | [Cancelación en el SDK de Go](/docs/polyglot/go/#cancellation), [Workflows hijos en el SDK de TypeScript](/docs/polyglot/typescript/#child-workflows), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Composición paralela determinista | `all()`/`parallel()` de PHP, list-yield anidado de Python y `WorkflowContext::parallel()`/`join()` de Rust programan grupos de actividades, workflows hijos, temporizadores, grupos mixtos y anidados mediante comandos ordinarios. Los tres publican metadatos compartidos de identidad y ruta del grupo, y restauran los resultados en el orden de las entradas anidadas. `workflow.Parallel` y `workflow.All` de Go 1.11.0 agrupan actividades, workflows hijos y temporizadores, mixtos y anidados, y devuelven los resultados en el orden de entrada. Las esperas de condición solo se agrupan entre sí. Los grupos de actividades o temporizadores admiten actualizaciones y entrega de cancelación; los grupos con un hijo admiten solo actualizaciones; los grupos de esperas de condición no admiten ninguna de las dos. `ctx.all()` y `ctx.allSettled()` de TypeScript agrupan actividades, workflows hijos, temporizadores y esperas de condición en el orden de los miembros; cada miembro hace exactamente una llamada duradera, y el SDK rechaza `Promise.all()` sobre llamadas duraderas. Los workers de PHP, Python y Rust que activan `parallel_group_policies`, y los workers de TypeScript, usan las políticas de fallos `cancel_remaining` y `settle`; los grupos de Go solo usan el comportamiento predeterminado de fallo inmediato. | [SDK de Go](/docs/polyglot/go/#parallel-groups), [SDK de TypeScript](/docs/polyglot/typescript/#parallel-groups), [SDK de Python](/docs/polyglot/python/#fan-out), [SDK de Rust](/docs/polyglot/rust/#deterministic-parallel-groups) |
| <span id="durable-first-completion-selection-capability">Selección duradera de la primera finalización</span> | Native Server admite selecciones de dos miembros de los pares que lista en `selection_member_pairs` y persiste un ganador; el perdedor continúa y conserva un handle para esperarlo o cancelarlo. `workflow.Select` de Go hace competir cualquier par de la lista: una actividad y un temporizador (Native Server 3.49.0 o posterior), un workflow hijo y una señal, o dos señales (Go 1.11.0), un workflow hijo o un grupo de hijos con una condición, o un grupo de hijos con una señal (Go 1.12.0), y un workflow hijo o un grupo de hijos con un temporizador, o un temporizador con una condición (Go 1.17.0, Native Server 3.67.0 o posterior). `CancelLosers` cancela una actividad o un temporizador perdedor, y solo una selección de actividad y temporizador admite entrega de cancelación. `select()`/`select_keyed()` de Rust pueden construir todos los pares de la lista; `select()` de PHP y Python construyen los pares sin un miembro de espera de señal. PHP, Python y Rust dejan la comprobación del par en manos de Server, que rechaza las demás formas. `ctx.race()` y `ctx.any()` de TypeScript seleccionan entre dos miembros de una sola llamada de los pares de la lista, y `cancelLosers()` cancela una actividad o un temporizador perdedor. | [SDK de Go](/docs/polyglot/go/#selection), [SDK de TypeScript](/docs/polyglot/typescript/#parallel-groups), [SDK de PHP](/docs/polyglot/php/#first-completion-selection), [SDK de Python](/docs/polyglot/python/#first-completion-selection), [SDK de Rust](/docs/polyglot/rust/#durable-first-completion-selection) |
| Compensación de sagas | `workflow.Saga` de Go, `WorkflowContext::saga()` de PHP, `WorkflowContext.saga()` de Python y `WorkflowContext::saga()` de Rust registran compensaciones duraderas después del éxito de la operación hacia delante y las deshacen de una en una en orden inverso. Los cuatro se detienen en el primer fallo de compensación y conservan tanto el fallo inicial como el de compensación; Go también ofrece una política opcional de continuación tras errores. Ningún helper ejecuta compensaciones en paralelo. TypeScript no tiene helper de saga. | [Sagas](/docs/features/sagas/), [SDK de Go](/docs/polyglot/go/#saga-compensation), [SDK de Python](/docs/polyglot/python/#saga-compensation), [SDK de Rust](/docs/polyglot/rust/#saga-compensation) |
| Cancelación | Go, PHP, Python, Rust y TypeScript en modo servicio admiten solicitudes cooperativas de cancelación con una identidad raíz, un plazo inmutable y limpieza acotada en workers que las habilitan explícitamente. La cancelación terminal inmediata sigue disponible con seguridad sobre la ejecución seleccionada y resultados con tipos definidos en los clientes de PHP, Python, Rust y TypeScript y en el CLI; el cliente de Go solicita la cancelación y termina, pero no tiene cancelación inmediata. Los workers Go necesitan Native Server 3.42.0 o posterior, y los grupos de esperas de condición de Go no reciben la cancelación. Los workers TypeScript declaran la cancelación cooperativa sin habilitación, y sus ámbitos de cancelación necesitan la capacidad `cancellation_scopes` de Server. | [Cancelación en modo servicio](/docs/polyglot/cancellation/), [SDK de Go](/docs/polyglot/go/#cancellation), [SDK de TypeScript](/docs/polyglot/typescript/#cancellation), [SDK de Rust](/docs/polyglot/rust/) |
| Terminación | La terminación cierra una ejecución de inmediato con un resultado terminal propio; está disponible en los runtimes de Server autogestionado, el CLI y las interfaces de control de Go, PHP, Python, Rust y TypeScript. | [API de Server](/docs/polyglot/server-api-reference/), [Referencia del CLI](/docs/polyglot/cli-reference/), [SDK de Go](/docs/polyglot/go/#cancellation) |
| Side effects | Go, PHP, Python, Rust y TypeScript registran un valor no determinista en el historial y devuelven el valor registrado durante la reproducción. Una callback puede volver a ejecutarse si su tarea de workflow falla antes de que Server la registre. Go también registra enteros aleatorios y UUID, y Rust, UUID. | [Efectos secundarios](/docs/features/side-effects/), [Workflows en el SDK de Go](/docs/polyglot/go/#workflows), [SDK de TypeScript](/docs/polyglot/typescript/#versioning), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Workflow Streams | Go (desde 1.11.0), PHP, Python y Rust ofrecen operaciones tipadas para listar, describir, suscribirse o reanudar por posición, añadir, cerrar y marcar errores en flujos de salida asociados a una ejecución y gestionados por Server. Los cuatro permiten emitir de forma segura para la reproducción a partir de una identidad de comando duradera; las emisiones de Go requieren Native Server 3.62.0 o posterior. Python resuelve cargas útiles externas con su controlador de almacenamiento configurado. Go, PHP y Rust conservan referencias opacas. El SDK de TypeScript no ofrece Workflow Streams. | [Workflow Streams](/docs/polyglot/workflow-streams/), [Matriz exacta de SDK](/workflow-stream-capabilities.json), [Escenarios de runtime](/platform-conformance/workflow-stream-runtime-scenarios.json) |
| Marcadores de versión | Go, PHP, Python, Rust y TypeScript ofrecen marcadores duraderos de versión para evolucionar el código de forma compatible. Go usa `workflow.Patched` y `workflow.DeprecatePatch` y no tiene una llamada de versión por rango. PHP, Python y Rust ofrecen `patched`, `getVersion` y `deprecatePatch`. TypeScript usa `ctx.patched()` y `ctx.getVersion()` y no tiene `deprecatePatch`. Los workers de Go, PHP, Python y Rust declaran parches escalonados; los de TypeScript no. Los clientes de Go y PHP, el CLI y la API de Server leen el uso de versiones. | [Versionado](/docs/features/versioning/), [Parches escalonados](/docs/polyglot/staged-patches/), [Despliegue por ID de compilación de workers](/docs/polyglot/worker-build-id-rollout/), [Workflows en el SDK de Go](/docs/polyglot/go/#workflows), [SDK de TypeScript](/docs/polyglot/typescript/#versioning), [SDK de Python](/docs/polyglot/python/), [SDK de Rust](/docs/polyglot/rust/) |
| Reproducción determinista | Los workers de workflow de Go, PHP, Python, Rust y TypeScript reconstruyen decisiones a partir del historial duradero e informan del no determinismo con tipos definidos, sin volver a ejecutar trabajo externo. Go también reproduce sin conexión historiales exportados con el comparador de comandos del worker, y TypeScript con `replay()` de `@durable-workflow/sdk/testing`. | [Protocolo de workers](/docs/polyglot/worker-protocol/), [Conformidad de la plataforma](/docs/platform-conformance/), [Reproducción en el SDK de Go](/docs/polyglot/go/#replay), [Reproducción en el SDK de TypeScript](/docs/polyglot/typescript/#replay), [SDK de Rust](/docs/polyglot/rust/) |
| Programaciones | Los runtimes de Server autogestionado gestionan las programaciones duraderas. Go (desde 1.10.0), PHP, Python, TypeScript y el CLI ofrecen operaciones de programación. TypeScript no lee el historial de auditoría de las programaciones. Rust no ofrece una API de gestión de programaciones. Native Server rechaza los atributos de búsqueda en las programaciones. El código de workflow de Go, PHP, Python y Rust lee el origen de la programación; el de TypeScript no. | [Programaciones](/docs/features/schedules/), [Referencia del CLI](/docs/polyglot/cli-reference/), [SDK de Go](/docs/polyglot/go/#schedules), [SDK de Python](/docs/polyglot/python/#schedules) |
| Namespaces | Los runtimes en modo servicio están limitados por namespace. Los clientes PHP/Python y el CLI gestionan namespaces cuando el runtime elegido expone esa operación. Los workers y clientes Go, Rust y TypeScript se dirigen a un namespace, pero no ofrecen administración de namespaces en la versión mínima actual. | [Namespaces, autenticación y workers](/docs/polyglot/namespace-auth-workers/), [API de Server](/docs/polyglot/server-api-reference/) |
| Atributos de búsqueda | Los runtimes de Server autogestionado indexan atributos de búsqueda tipados. PHP y Python los registran, los establecen al iniciar y desde el código del workflow, y filtran por ellos los listados de workflows. Rust los establece desde el código del workflow, pero no al iniciar, y filtra listados. El SDK de Go filtra los listados de workflows con una consulta de visibilidad, pero no establece atributos de búsqueda. TypeScript los establece al iniciar y desde el código del workflow con `ctx.upsertSearchAttributes()`, pero no lista workflows. El CLI y las API de operador permiten registrarlos y filtrar por ellos. | [Atributos de búsqueda](/docs/features/search-attributes/), [Lenguaje de consultas de visibilidad](/docs/polyglot/visibility-query-language/), [SDK de Python](/docs/polyglot/python/#search-attributes) |
| Memo | Los runtimes de Server autogestionado guardan en cada ejecución un memo no indexado, que se fusiona con los upserts y que heredan continue-as-new y los workflows hijos. PHP, Python y TypeScript lo establecen al iniciar y desde el código del workflow. Rust lo establece desde el código del workflow, pero no al iniciar. El SDK de Go establece un memo solo en las ejecuciones que inicia una programación, y no lee memos. | [Memo](/docs/features/memo/) |
| Compatibilidad de workers | Los SDK registran runtime, versión del SDK, ID de compilación, tipos admitidos, versión del protocolo y capacidad. El servidor publica las versiones aceptadas y los hechos de enrutamiento. El SDK de Go registra su runtime, la versión del SDK, un ID de compilación opcional, los tipos admitidos, las huellas de las definiciones de workflow, la versión del protocolo y la capacidad de slots. El SDK de TypeScript registra el runtime `typescript`, la versión del SDK, un ID de compilación opcional, los tipos admitidos con sus señales, consultas y actualizaciones declaradas, y la versión del protocolo. | [Compatibilidad](/docs/compatibility/), [Compatibilidad y enrutamiento de workers](/docs/polyglot/worker-compatibility-routing/) |
| Actividades locales | Disponibles en el SDK de Go 1.10.0 y en el SDK de Rust 3.1.0, con habilitación explícita del worker, y en los SDK de servicio PHP y Python. El SDK de Go 1.13.0 también las ejecuta en ámbitos de cancelación y grupos paralelos. El SDK de TypeScript las ejecuta sin habilitación, fuera de los ámbitos de cancelación y de los combinadores. | [Matriz de compatibilidad en modo servicio](/docs/polyglot/portable-worker-affinity/) |
| Sesiones de workers | Disponibles en el SDK de Go 1.14.0 y en el SDK de Rust 3.2.0, con habilitación explícita del worker, y en los SDK de servicio PHP y Python. El SDK de TypeScript declara las sesiones de workers como no admitidas. | [Matriz de compatibilidad en modo servicio](/docs/polyglot/portable-worker-affinity/), [SDK de Python](/docs/polyglot/python/#worker-sessions) |
| Ejecución sticky | Disponible en el SDK de servicio PHP. Go (desde 1.13.0), Python y Rust también ofrecen cachés de historial opcionales y acotadas que deben habilitarse explícitamente en el worker. TypeScript mantiene las ejecuciones activas en una caché acotada local del proceso, pero declara la ejecución sticky como no admitida, así que cada tarea lleva el historial completo. Todos los workers deben seguir reproduciendo correctamente desde cero. | [Matriz de compatibilidad en modo servicio](/docs/polyglot/portable-worker-affinity/) |
| Interoperabilidad de códecs | Go, PHP, Python, Rust y TypeScript usan el sobre público `codec` + `blob` y un único esquema recursivo fijo Avro Value. Las ramas con nombre preservan enteros frente a doubles, texto frente a bytes, booleanos frente a enteros y listas frente a mapas. El códec de Go está escrito a mano y se verifica con los vectores de referencia compartidos. El códec de TypeScript no tiene dependencias y supera los fixtures compartidos de conformidad de cargas útiles. | [Protocolo Avro Value](/docs/polyglot/avro-value-protocol/), [Protocolo de workers](/docs/polyglot/worker-protocol/), [Paquetes del SDK de Go](/docs/polyglot/go/#packages), [SDK de Rust](/docs/polyglot/rust/) |
| Diagnósticos | Server, el CLI, los clientes SDK y Waterline exponen el historial de ejecuciones, el estado de tareas y workers y los fallos con tipos definidos. El cliente Go lista workflows y las ejecuciones de un workflow, describe una ejecución y lee su resultado, pero no lee páginas del historial. El cliente TypeScript describe una ejecución y lee su resultado y su historial, pero no lista workflows. | [Monitorización](/docs/monitoring/), [Referencia del CLI](/docs/polyglot/cli-reference/), [API de operador de Waterline](/docs/waterline-operator-api/) |
| Herramientas de agentes | El ciclo Descubrir -> Cambiar -> Ejecutar -> Diagnosticar -> Reparar está disponible mediante manifiestos públicos, esquemas, operaciones HTTP, JSON del CLI, clientes SDK, historial y diagnósticos con tipos definidos y modificaciones seguras. El cliente Go cubre las operaciones de ejecución, listado, descripción, mensajes, cancelación y terminación, no el descubrimiento ni la reparación. | [Contrato de herramientas para agentes](/docs/agent-tooling-contract/), [Ciclo operativo de agentes](/docs/agent-operating-loop/) |

## Límite de interoperabilidad de cargas útiles {#payload-interoperability-boundary}

Las llamadas a workflows y actividades entre lenguajes no pasan objetos PHP
serializados, pickles de Python ni tipos de implementación Rust. Pasan nombres
de tipo de cadena registrados y un sobre público de cargas útiles. Con `avro`,
los SDK de PHP, Python y Rust utilizan la implementación oficial de su lenguaje,
el SDK de Go usa su propio códec verificado con los vectores de referencia
compartidos, el SDK de TypeScript usa su propio códec sin dependencias,
verificado con los fixtures compartidos de cargas útiles, y los cinco usan el
mismo esquema fijo Value. Los mapas, listas,
cadenas, bytes, enteros, doubles,
booleanos y nulos decodificados conservan su tipo primitivo. Las clases
específicas de un lenguaje solo se reconstruyen dentro de su propio SDK.

Este contrato se aplica a entradas y resultados de workflow, workflows hijos,
entradas y resultados de actividad, señales, consultas, actualizaciones y
ejecución externa. Los despliegues deben verificar los códecs anunciados por
`GET /api/cluster/info` antes de admitir un worker.

## Alcance de publicación y madurez {#release-and-maturity-boundary}

Los contratos de plataforma de este índice constituyen la interfaz estable del
producto. Usa el [evaluador para agentes de IA](/docs/ai-agent-workflow-engine/)
para decidir de forma concisa si se ajusta a tus necesidades.
