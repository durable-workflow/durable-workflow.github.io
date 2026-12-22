---
title: Cancelación cooperativa
description: Solicita una limpieza con límite de tiempo en un workflow, sus hijos y sus actividades.
---

# Cancelación cooperativa {#cooperative-cancellation}

Server 2.5.0 incorpora la cancelación cooperativa mediante el protocolo 1.20.
Requiere workers que habiliten la cooperación explícitamente. Comprueba el
descubrimiento del runtime y las capacidades del SDK antes de utilizarla.

## Solicitar la limpieza {#request-cleanup}

Utiliza `requestCancellation()` en el SDK de PHP, `request_cancellation()` en
Python o Rust, o la ruta `request-cancellation` de Server. La ejecución permanece
activa mientras el código del workflow atiende la solicitud y realiza la
limpieza. Una limpieza satisfactoria termina la ejecución como `Cancelled`.

```http
POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation
X-Durable-Workflow-Control-Plane-Version: 2
Authorization: Bearer <operator-token>
X-Namespace: <namespace>
Content-Type: application/json

{"reason":"Order withdrawn","cleanup_timeout_seconds":30}
```

La ejecución seleccionada debe seguir siendo la actual. La primera solicitud
aceptada devuelve HTTP 202. Un duplicado devuelve HTTP 200 con la identidad y
el plazo de la solicitud original. Cambiar el tiempo de espera en un duplicado
no amplía el presupuesto de limpieza.

El contexto inmutable de cancelación expone los ID de la solicitud y de la raíz,
el motivo, el solicitante, el origen, la hora original, el plazo y el linaje
ordenado. El código del workflow lo recibe en el límite de entrega registrado.
Las llamadas completadas anteriormente se reproducen de la forma habitual.
Los métodos deterministas `deadline()` y `remaining()` permiten que la limpieza
tome las mismas decisiones después de un reinicio.

El método existente `cancel()` cierra la ejecución inmediatamente y no reanuda
la limpieza del workflow. `terminate()` también la cierra inmediatamente, con
el resultado `Terminated`.

## Qué puede usar la limpieza {#cleanup-steps}

Hasta Server 3.74.0 inclusive, la limpieza de una ejecución cancelada solo puede
usar algunos pasos:

| Paso | En la limpieza de una ejecución cancelada |
| --- | --- |
| Actividad, actividad local, temporizador, efecto secundario | Funciona |
| Esperar un workflow hijo iniciado antes de la solicitud y que no se cancela con la ejecución | Funciona |
| Workflow hijo nuevo | Rechazado |
| Grupo paralelo o selección, por ejemplo una actividad en carrera con un temporizador | Rechazado |
| Espera de una condición o de una señal | Rechazado |
| Ámbito de cancelación nuevo, aunque esté protegido | Rechazado |
| Memo, atributos de búsqueda, marcador de versión | Rechazado |

**Un paso rechazado hace perder el resto de la limpieza.** El Server rechaza
todos los intentos de la tarea de workflow, así que no se ejecuta ningún paso
posterior. Cuando se agota el tiempo de limpieza, cierra la ejecución como
`cancelled` con el resultado de limpieza `deadline_expired`.

Para evitarlo:

- **Ejecuta los pasos uno tras otro.** Si tu SDK puede iniciar una actividad sin
  esperarla, inicia varias y después espera a que termine cada una. Se ejecutan a la vez sin
  necesidad de un grupo.
- **Pon un tiempo de espera a la actividad** en lugar de hacerla competir con un
  temporizador.
- **Cancela un ámbito en lugar de la ejecución** si la limpieza necesita más.
  Tras cancelar un [ámbito](#cancellation-scopes), todos estos pasos funcionan.
  Haz el trabajo en un ámbito y cancélalo desde un manejador de señales o de
  actualizaciones. La ejecución se cierra entonces como completada, no como
  cancelada, salvo que el workflow la haga fallar.

El memo, los atributos de búsqueda, el marcador de versión y un ámbito nuevo
también se rechazan entre la solicitud y la siguiente espera del workflow. En
ese caso, el workflow nunca recibe la cancelación.

## Elegir las políticas de las operaciones {#choose-operation-policies}

| Política | Workflow hijo | Actividad remota | Actividad local |
| --- | --- | --- | --- |
| TryCancel | Solicitar la limpieza del hijo y continuar la del padre | Solicitar la detención del callback y continuar la limpieza del workflow | Detener el callback supervisado y continuar la limpieza |
| WaitCancellationCompleted | Esperar al resultado terminal registrado del hijo | Esperar al recibo duradero de detención del callback original | Esperar la confirmación duradera de detención del callback original |
| Abandon | Dejar al hijo independiente | Dejar la actividad independiente con su tiempo de espera total finito original | Se rechaza antes de la admisión |

El cierre del padre tiene una política independiente. `RequestCancellation`
envía una solicitud cooperativa con el linaje original de cancelación y un plazo
limitado. `RequestCancel` conserva su comportamiento heredado de cancelación inmediata.

Cada hijo cooperativo hereda la identidad de la solicitud raíz y el presupuesto
de limpieza. Puede recibir un plazo más corto, pero no ampliar ese presupuesto.
Una operación abandonada tiene un ciclo de vida independiente y queda fuera de
la espera conjunta de limpieza.

## Supervisión y recuperación {#supervision-and-recovery}

Los workers cooperativos observan la cancelación de forma independiente de los
latidos de las actividades de la aplicación. PHP utiliza procesos de callback
supervisados. Python supervisa callbacks asíncronos y síncronos. Rust supervisa
los futuros de callbacks asíncronos. El trabajo desacoplado y los servicios
posteriores necesitan sus propios mecanismos de cancelación e idempotencia.

La limpieza puede utilizar una protección contra cancelación para realizar
actividades duraderas y temporizadores; consulta
[qué puede usar la limpieza](#cleanup-steps). La protección conserva
el plazo original. Si un worker muere, su sustituto reproduce el mismo límite
de entrega y las llamadas de limpieza completadas antes de continuar. El
vencimiento o la terminación revocan la autoridad de ejecución restante.

La compensación de sagas en los SDK de PHP y Python se ejecuta bajo un escudo automáticamente.

Un intento antiguo de actividad no puede publicar un resultado después de que
se revoque su autoridad. Los efectos externos ya aceptados siguen necesitando
idempotencia o reconciliación en la aplicación.

## Ámbitos de cancelación {#cancellation-scopes}

Un ámbito de cancelación agrupa actividades, temporizadores y workflows hijos
para que el código del workflow pueda cancelarlos juntos mientras la ejecución
continúa. Los ámbitos necesitan un worker cooperativo y un Server que anuncie
`server_capabilities.cancellation_scopes` en la versión 1: Native Server
3.58.0 y posteriores. Los SDK leen la capacidad cuando el
worker se registra.

| | Go | PHP | Python | Rust |
| --- | --- | --- | --- | --- |
| Abrir un ámbito | `workflow.WithCancellationScope(ctx, opts, body)` | `$context->cancellationScope($body)` | `yield from ctx.cancellation_scope(body)` | `ctx.cancellation_scope(shield_parent, body)` o `ctx.open_cancellation_scope(shield_parent)` |
| Cancelarlo | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` | `$scope->cancel($reason)` | `yield scope.cancel(reason)` | `scope.cancel(Some(reason))?` |
| Protegerlo | `workflow.CancellationScopeOptions{Shielded: true}` | `shieldParent: true` | `shield_parent=True` | `shield_parent: true` |
| La llamada en espera recibe | `*workflow.CancellationError` con `ScopeID` establecido | `WorkflowCancelled` con un `ScopedCancellationContext` | `CancellationScopeCancelled` | `Error::CancellationScopeRequested` |

- Las actividades, los temporizadores y los workflows hijos que se inician en
  el ámbito son sus miembros. Cancelar el ámbito registra un comando
  `request_scope_cancellation` cuando se completa la tarea de workflow. En ese
  momento no se lanza nada. Un tiempo de limpieza opcional va de 1 segundo a
  1 hora, con 30 segundos de forma predeterminada.
- En una tarea de workflow posterior, la llamada del ámbito que el workflow
  está esperando recibe la cancelación. El Server bloquea las actividades y los
  temporizadores del ámbito y pide a cada workflow hijo que se cancele según su
  política de cancelación. Un hijo con `WaitCancellationCompleted` retiene la
  entrega hasta que se cierra. Captura la cancelación del ámbito para continuar
  después del ámbito.
- El historial registra la solicitud y su entrega, de modo que la reproducción
  lanza la cancelación en la misma llamada.
- Los ámbitos se anidan. Cancelar un ámbito llega a sus ámbitos internos no
  protegidos. A un ámbito protegido no llega ni la cancelación de su padre ni
  la cancelación de la ejecución, así que sus miembros se ejecutan hasta
  completarse.
- La cancelación de la ejecución sigue llegando a todos los ámbitos no
  protegidos. Una vez solicitada la cancelación de una ejecución, no se abre
  ningún ámbito nuevo. Los ámbitos pertenecen a una sola ejecución: una
  ejecución continuada empieza sin ninguno.
- En Native 3.67.0 y posteriores, una actividad dentro de un ámbito puede usar
  `Abandon` con Go 1.17.0, PHP 3.62.0, Python 2.54.0 y Rust 6.6.0, cuando el Server incluye
  `abandon` en
  `cancellation_scopes.activity_cancellation_policies`. La cancelación del
  ámbito deja la actividad en ejecución hasta que termina o vence su timeout
  schedule-to-close, y su resultado se registra como de costumbre. Una espera
  posterior sobre ella devuelve ese resultado solo si el historial lo registró
  antes de que se entregara la cancelación del ámbito.
- En Native 3.63.0 y posteriores, las esperas de señal y de condición se unen a
  un ámbito con Go 1.14.0, PHP 3.60.0, Python 2.51.0 y Rust 6.4.0. PHP y Python
  no tienen una espera de señal propia, así que allí solo se unen las esperas de
  condición. Los workflows de PHP esperan señales mediante condiciones sobre
  `signals()`. Go 1.13.0 también ejecuta actividades locales en un ámbito, por
  la ruta preparada de Native. Cada SDK documenta su propia compatibilidad.
- Un manejador de actualizaciones puede cancelar el ámbito en el que espera el
  workflow: en Go con `workflow.CurrentCancellationScope(ctx).Cancel`, en PHP
  3.59.0 y posteriores con `QueryContext::requestScopeCancellation()`, en
  Python 2.53.0 y posteriores con `ctx.request_scope_cancellation()`, y en
  Rust 6.3.0 y posteriores con `QueryContext::request_scope_cancellation`.

Con un Server sin la capacidad, abrir un ámbito falla con
`cancellation_scope_execution_not_supported` y no se registra nada. Go, Python
y Rust devuelven ese error al código del workflow. PHP, en cambio, hace fallar
la tarea de workflow, de modo que la ejecución continúa una vez actualizado el
Server.

Cada SDK documenta sus propios límites. En Go, los miembros de un ámbito se
ejecutan de uno en uno, y `Parallel`, `All` y `Select` se rechazan dentro de un
ámbito. En PHP, el Server decide qué miembros puede emparejar una selección y
los incluye en `selection_member_pairs`. En Native 3.67.0 y posteriores, PHP
3.62.0 también empareja un temporizador con un workflow hijo, un grupo de hijos
o una espera de condición. En Python, una selección dentro de un ámbito empareja una actividad con
un temporizador, o un workflow hijo con una espera de condición. Python 2.54.0
en Native 3.67.0 y posteriores también empareja un temporizador con un workflow
hijo, un grupo de hijos o una espera de condición. Antes de Native 3.63.0, una
espera de condición debe crearse antes de abrir el ámbito, y el handle de un
miembro de la selección no recibe la cancelación. En Rust, como en PHP, el
Server decide qué miembros puede emparejar una selección. Rust 6.6.0 en Native
3.67.0 y posteriores también empareja un temporizador con un workflow hijo, un
grupo de hijos o una espera de condición. Consulta la [guía de Go](/docs/polyglot/go#cancellation-scopes),
los sitios de los SDK de [PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) y
[Rust](https://rust.durable-workflow.com/), y el README de cada SDK.

## Inspeccionar la cascada {#inspect-the-cascade}

Los diagnósticos de ejecución exponen `cancellation_cascade`, con la solicitud
raíz, las ejecuciones participantes, los intentos de actividad, las políticas,
los recibos de detención, los plazos y los resultados de limpieza. La CLI y
Waterline presentan la misma vista.

El ciclo de vida distingue `requested`, `delivered`, `cleaning_up`, `cancelled`,
`deadline_expired` y `terminated`. Una vista incompleta indica qué no se puede
verificar, sin considerar un recibo ausente como prueba de éxito.

Una solicitud dirigida a una asignación activa incompatible de un worker
devuelve un rechazo explícito de capacidad sin registrar una cancelación parcial.
Actualizar un registro no actualiza una asignación ya emitida.

## Alcance de la versión {#release-boundary}

La versión admite solicitudes para ejecuciones completas, políticas de hijos y
actividades, limpieza protegida con plazo limitado, recuperación e inspección
de cascadas.

Los [ámbitos de cancelación](#cancellation-scopes) necesitan Native Server
3.58.0 o posterior y una versión del SDK que los incluya: Go v1.7.0, PHP 3.58.0,
Python 2.50.0 o Rust 6.1.0 y posteriores.

Consulta la [especificación del protocolo de workers](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
para conocer las estructuras exactas de solicitudes, recibos y capacidades. Las
guías de autoría por lenguaje están en la [guía de Go](/docs/polyglot/go) y en
los sitios de los SDK de [PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) y
[Rust](https://rust.durable-workflow.com/).
