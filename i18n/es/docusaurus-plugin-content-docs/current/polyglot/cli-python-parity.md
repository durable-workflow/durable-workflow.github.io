---
title: Capacidades de clientes y workers
description: Compara las capacidades de cliente y worker de la CLI y de los SDK de Go, PHP, Python, Rust y TypeScript.
---

# Capacidades de clientes y workers {#client-and-worker-capabilities}

Elige una interfaz según lo que necesite hacer el proceso. La CLI `dw` y los
SDK oficiales de Go, PHP, Python, Rust y TypeScript comparten los contratos v2 del plano de
control y de workers, pero sus funciones de operador, cliente y worker difieren.

Esta guía de todos los clientes conserva la ruta original
`/docs/polyglot/cli-python-parity/` para mantener los enlaces existentes.

## Comparación de capacidades {#capability-comparison}

| Capacidad | CLI `dw` | SDK de Go | SDK de PHP | SDK de Python | SDK de Rust | SDK de TypeScript |
| --- | --- | --- | --- | --- | --- | --- |
| Ciclo de vida del workflow | **Compatible:** comandos de operador para iniciar, listar, inspeccionar, esperar, cancelar, terminar y archivar. [Comandos](./cli-reference.md#workflow-commands) | **Parcial:** iniciar (tipado o por nombre), seleccionar una ejecución por ID de workflow, describir, esperar resultados, cancelar y terminar mediante `client` y `Handle`. Lista workflows y ejecuciones con iteradores de páginas. No archiva ejecuciones. [Cliente](./go.md#client) | **Compatible:** iniciar, describir, listar, esperar resultados, cancelar, terminar y archivar mediante `Client` y `WorkflowHandle`. [Evidencia del ciclo de vida](./php.md#lifecycle-updates-schedules-and-visibility) | **Compatible:** iniciar, listar/describir, esperar resultados, cancelar, terminar y archivar mediante el cliente asíncrono. [Operaciones de workflow](./python.md#workflow-operations) | **Parcial:** iniciar, describir, esperar resultados, cancelar y terminar mediante `Client` y `WorkflowHandle`. No archiva ejecuciones. [Operaciones terminales](./rust.md#cancel-terminate-and-handle-terminal-outcomes) | **Parcial:** iniciar, seleccionar una ejecución por ID de workflow, describir, esperar resultados, cancelar, solicitar la cancelación, terminar y leer el historial mediante `Client` y `WorkflowHandle`, y listar workflows. No archiva ejecuciones. [Cliente](./typescript.md#client) |
| Señales | **Compatible:** enviar por ID de workflow o ejecución seleccionada. [Comandos](./cli-reference.md#workflow-commands) | **Compatible:** envíos tipados desde el cliente, claves de solicitud con reintentos preparados guardados, signal-with-start, esperas y manejadores de señales en el workflow, y señales a otros workflows desde el código del workflow. [Señales](./go.md#signals) | **Compatible:** métodos de envío del cliente y del handle, signal-with-start, historial de señales del worker y señales a otros workflows desde el código del workflow. [API de PHP](./php.md#lifecycle-updates-schedules-and-visibility) | **Compatible:** envíos desde el cliente asíncrono, signal-with-start, manejadores de señales en el workflow y señales a otros workflows desde el código del workflow. [Mensajes](./python.md#signals-queries-and-updates) | **Compatible:** envío mediante cliente y handle, signal-with-start, procesamiento de señales en workers y señales a otros workflows desde el código del workflow. [API de Rust](https://rust.durable-workflow.com/) | **Compatible:** envíos desde el handle con claves de solicitud, signal-with-start, esperas y manejadores de señales en el workflow, y señales a otros workflows desde el código del workflow. [Señales](./typescript.md#signals) |
| Consultas | **Compatible:** ejecutar una consulta con nombre de solo lectura con salida estructurada. [Comandos](./cli-reference.md#workflow-commands) | **Compatible:** consultas tipadas del cliente y manejadores de consulta del worker mediante reproducción en Native Server 3.30.0 o posterior. [Consultas](./go.md#queries) | **Compatible:** consultas mediante cliente y handle, más manejadores de consulta registrados en workers. [API de PHP](./php.md#lifecycle-updates-schedules-and-visibility) | **Compatible:** consultas del cliente asíncrono y manejadores de consulta del worker mediante reproducción. [Mensajes](./python.md#signals-queries-and-updates) | **Compatible:** consultas del cliente y manejadores de consulta del worker mediante reproducción cuando el descubrimiento anuncia tareas de consulta. [API de Rust](https://rust.durable-workflow.com/) | **Compatible:** consultas desde el handle y manejadores de consultas del worker con reproducción. [Consultas](./typescript.md#queries) |
| Actualizaciones | **Compatible:** enviar y esperar resultados aceptados o completados. [Comandos](./cli-reference.md#workflow-commands) | **Compatible:** `client.StartUpdate`, actualizaciones preparadas, `worker.RegisterUpdate` y validadores de solo lectura mediante `worker.RegisterUpdateValidator`. [Actualizaciones](./go.md#updates) | **Compatible:** `updateWorkflow`, `registerUpdate` y, desde 3.32.0, validadores mediante `#[UpdateValidator]` o `Worker::registerUpdateValidator()`. [Validadores de actualizaciones](./php.md#update-validators) | **Compatible:** clientes, manejadores de workflow y validadores síncronos declarados cuando el descubrimiento anuncia el contrato previo a la aceptación. Los workers con validadores rechazan runtimes incompatibles. [Mensajes](./python.md#signals-queries-and-updates) | **Compatible:** interfaces de cliente, handle, cargas útiles Avro y manejadores de actualización registrados en workers y, desde 4.25.0, validadores mediante `Worker::register_update_validator`. [Actualizaciones](./rust.md#workflow-updates) | **Compatible:** actualizaciones desde el handle con claves de solicitud, manejadores de actualización del worker que se resuelven sin esperar llamadas duraderas, y validadores declarados cuando el descubrimiento anuncia la validación síncrona de actualizaciones. [Actualizaciones](./typescript.md#updates) |
| Programaciones | **Compatible:** ciclo de vida completo de programaciones, ejecución retroactiva e historial de auditoría. [Comandos](./cli-reference.md#schedule-commands) | **Compatible:** ciclo de vida completo de programaciones, backfill e historial de auditoría mediante `Client` y `ScheduleHandle` desde 1.10.0. [Programaciones](./go.md#schedules) | **Compatible:** ciclo de vida completo y listado de programaciones mediante `Client`. [API de PHP](./php.md#lifecycle-updates-schedules-and-visibility) | **Compatible:** ciclo de vida asíncrono completo de programaciones y paginación del historial de auditoría. [Programaciones](./python.md#schedules) | **Compatible:** ciclo de vida completo de programaciones, recuperación de ocurrencias pasadas e historial de auditoría mediante `Client::create_schedule` y `ScheduleHandle` desde 6.8.0. [SDK de Rust](./rust.md) | **Parcial:** crear, listar, describir, actualizar, pausar, reanudar, disparar, backfill y eliminar mediante `Client` y `ScheduleHandle`; no lee el historial de auditoría de las programaciones. [Cliente](./typescript.md#client) |
| Visibilidad | **Compatible:** búsqueda de workflows/ejecuciones, workers, colas de tareas, historial y JSON de diagnóstico. [Comandos](./cli-reference.md#workflow-commands) | **Parcial:** el cliente Go lista workflows y las ejecuciones de un workflow con iteradores de páginas y describe una ejecución seleccionada. Desde 1.21.0 también lee el historial de ejecuciones y el descubrimiento de Server, y administra namespaces. No lee workers ni colas de tareas; para ello, utiliza la CLI u otro SDK. [Listar workflows](./go.md#list-workflows), [historial de ejecuciones](./go.md#run-history), [namespaces](./go.md#namespaces) | **Compatible:** listas de workflows filtradas e iteradores diferidos de listas e historial de una ejecución exacta, namespaces, workers y colas de tareas. [Paginación](./php.md#workflow-list-and-history-pages) | **Compatible:** interfaces de cliente para workflows, programaciones, espacios de nombres, workers, colas, historial y atributos de búsqueda, incluidos iteradores diferidos de listas de workflows y del historial de una ejecución explícita. [Paginación](./python.md#workflow-list-and-history-pages) | **Parcial:** listas de workflows filtradas, iteradores diferidos de listas e historial de una ejecución exacta y, desde 6.9.0, administración de namespaces. No lee workers ni colas de tareas. [Namespaces](./rust.md#namespaces), [API de Rust](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.iter_workflow_history) | **Parcial:** lista workflows con una consulta de visibilidad, describe una ejecución y lee su historial, lee sesiones de worker y, desde 0.4.0, administra namespaces, pero no lee workers ni colas de tareas. [Listar workflows](./typescript.md#list-workflows) |
| Ejecución de workers | **Diferencia deliberada:** los comandos de protocolo de workers de bajo nivel sirven para diagnóstico y conformidad; `dw` no es un runtime de workers de aplicación. [Comandos de workers](./cli-reference.md#worker-protocol-commands) | **Compatible:** manejadores deterministas de workflows, actividades, actividades locales, consultas, actualizaciones y validación de actualizaciones mediante `worker`. [Worker de Go](./go.md#worker) | **Compatible:** manejadores remotos de workflows, actividades, actividades locales, consultas, actualizaciones y validación de actualizaciones mediante `durable-workflow/sdk`. [Worker de PHP](./php.md#run-a-remote-php-worker) | **Compatible:** manejadores deterministas de workflows, actividades, actividades locales, consultas, actualizaciones y validación de actualizaciones. [Worker de Python](./python.md#worker) | **Compatible:** manejadores nativos de workflows, actividades, actividades locales, consultas, actualizaciones y validación de actualizaciones. [API de workers de Rust](https://rust.durable-workflow.com/) | **Compatible:** manejadores de workflows con reproducción, actividades, actividades locales, consultas, actualizaciones y validación de actualizaciones en Node.js, Bun o Deno. [Worker de TypeScript](./typescript.md#worker) |

**Compatible** significa que la interfaz de la versión actual indicada ofrece
la capacidad. **Parcial** significa que ofrece parte de la capacidad e indica lo
que falta. **Diferencia deliberada** identifica un límite de alcance deliberado.
**No compatible** es una carencia actual explícita, no una promesa implícita.
El descubrimiento del protocolo del runtime sigue siendo la autoridad cuando
una capacidad depende de un protocolo de workers negociado.

## Evidencia por interfaz de producto {#evidence-by-product-surface}

### CLI {#cli}

La [introducción a la CLI](./cli.mdx) define la instalación, los perfiles, la
salida estructurada y los códigos de salida. La [referencia de comandos](./cli-reference.md)
contiene la interfaz completa del operador: ciclo de vida, mensajes,
programaciones, visibilidad y comandos de protocolo de workers de bajo nivel,
que deliberadamente no constituyen un bucle de worker de SDK.

### SDK de Go {#go-sdk}

El paquete `client` del SDK de Go inicia workflows tipados o por nombre,
selecciona una ejecución por ID de workflow, lista workflows y las ejecuciones
de un workflow, describe una ejecución, espera su resultado y envía señales,
signal-with-start, consultas, actualizaciones, cancelaciones y terminaciones.
Las señales y actualizaciones preparadas pueden guardarse y reintentarse desde
otro proceso. El paquete `worker` ejecuta manejadores de workflows, actividades,
consultas, actualizaciones y validación de actualizaciones. El cliente gestiona
las programaciones y, desde 1.21.0, lee el historial de ejecuciones y el
descubrimiento de Server y administra espacios de nombres. Consulta la
[guía del SDK de Go](./go.md) y la
[referencia de la API de Go](https://pkg.go.dev/go.durable-workflow.com/sdk).

### SDK de PHP {#php-sdk}

El SDK fijado de PHP ofrece API de cliente y de workers remotos independientes
del framework. Su interfaz pública actual incluye el ciclo de vida del workflow,
handles de resultados, señales, consultas, actualizaciones, programaciones,
filtrado/historial de workflows, visibilidad de espacios de nombres, workers y
colas de tareas, además de manejadores registrados de workflows, actividades,
consultas, actualizaciones y validación de actualizaciones. Consulta la [guía del SDK de PHP](./php.md) y la
[referencia generada de la API de PHP](https://php.durable-workflow.com/api/).

### SDK de Python {#python-sdk}

El SDK de Python combina un cliente asíncrono del plano de control con workers
deterministas de workflows y actividades. Su guía documenta las
[operaciones del cliente](./python.md#client-api-reference), los
[manejadores de mensajes](./python.md#signals-queries-and-updates), la
[ejecución de workers](./python.md#worker) y la
[gestión de programaciones](./python.md#schedules). La
[referencia generada de la API de Python](https://python.durable-workflow.com/)
contiene las firmas y los tipos de resultado exactos.

### SDK de Rust {#rust-sdk}

El SDK de Rust publicado ofrece operaciones del plano de control y del ciclo de vida de ejecuciones seleccionadas, señales, consultas con reproducción, actualizaciones y workers nativos de workflows y actividades. `Client::iter_workflows` y `Client::iter_workflow_history` leen listas e historial de una ejecución exacta de forma diferida. Las API de actualización incluyen `Client::update_workflow`, `WorkflowHandle::update`, `Worker::register_update` y sus variantes con valores Avro; `Worker::register_update_validator` declara validadores. Desde 6.8.0, `Client::create_schedule` y `ScheduleHandle` gestionan las programaciones. Desde 6.9.0, `Client::create_namespace` y sus métodos complementarios administran los espacios de nombres. Consulta la [guía del SDK de Rust](./rust.md) y la [referencia de la API de Rust](https://rust.durable-workflow.com/) generada.

### SDK de TypeScript {#typescript-sdk}

El `Client` del SDK de TypeScript inicia workflows, los lista, les envía señales
con o sin signal-with-start, añade mensajes a sus flujos de mensajes, los
consulta y actualiza, describe una ejecución, lee su resultado e historial,
cancela o solicita la cancelación, termina, hace redrive y repair de ejecuciones
y gestiona programaciones y namespaces. Su `Worker` ejecuta workflows como
funciones `async` que se reproducen, con actividades, actividades locales,
sesiones de worker, consultas, actualizaciones y validadores de actualizaciones.
El cliente también funciona en Cloudflare Workers y en navegadores. El historial
de auditoría de las programaciones no forma parte de él.
Consulta la [guía del SDK de TypeScript](./typescript.md) y la
[referencia de la API de TypeScript](https://typescript.durable-workflow.com/) generada.

## Evidencia del contrato compartido {#shared-contract-evidence}

Los seis productos utilizan el mismo plano de control HTTP+JSON versionado y
el mismo sobre público de cargas útiles. La evidencia se divide según lo que demuestra:

- el [índice de capacidades](/docs/capabilities/) registra las versiones mínimas
  exactas de los artefactos y el alcance actual;
- la [suite de conformidad de la plataforma](/docs/platform-conformance/)
  registra escenarios de runtime entre clientes y workers;
- los repositorios de CLI y Python conservan fixtures compartidos de solicitudes
  para operaciones cuyos cuerpos semánticos se comparan hoy byte a byte;
- las referencias públicas de las API de Go, PHP, Rust y TypeScript y sus pruebas de
  publicación acreditan los métodos adicionales admitidos que se enumeran arriba.

Que exista un fixture compartido en dos repositorios no implica que los demás
SDK carezcan de la operación. A su vez, compartir un endpoint no implica que
todos los productos expongan la misma función de operador o worker.

## Añadir o ampliar una interfaz de cliente {#adding-or-extending-a-client-surface}

Al añadir una operación a la CLI o a un SDK:

1. Mantén independientes del lenguaje las rutas, los métodos, los campos
   semánticos, los sobres de cargas útiles y los resultados de error.
2. Añade evidencia de solicitudes y de runtime para cada cliente o worker participante.
3. Documenta las diferencias deliberadas de sintaxis o de funciones.
4. Indica explícitamente los productos no compatibles.
5. Trata la serialización, las rutas de archivo, los nombres de clase o las
   estructuras de error específicas de un lenguaje como defectos del contrato público.
