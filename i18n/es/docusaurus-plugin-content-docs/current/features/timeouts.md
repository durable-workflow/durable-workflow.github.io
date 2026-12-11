---
sidebar_position: 19
title: Tiempos de espera
description: Límites de tiempo de workflows y actividades, sus resultados y la limpieza antes del cierre.
---

# Tiempos de espera {#timeouts}

:::caution Biblioteca Laravel integrada

Esta página documenta la biblioteca Laravel integrada (`durable-workflow/workflow`), que está congelada: recibe correcciones de seguridad, pero no funciones nuevas. Los proyectos nuevos usan el modo servicio; consulta [Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/).

:::

Los tiempos de espera del workflow permiten limitar cuánto tiempo puede ejecutarse. Hay dos alcances:

- **Tiempo de espera de la ejecución completa**: limita el tiempo real total de todas las ejecuciones de una instancia de workflow, incluidas las transiciones continue-as-new. El plazo se calcula una vez al inicio y se conserva sin cambios.
- **Tiempo de espera de cada ejecución**: limita una ejecución individual. El plazo se calcula de nuevo al comenzar cada ejecución, también tras continue-as-new.

Ambos son opcionales y pueden combinarse.

## Configuración {#configuration}

Los tiempos de espera se configuran mediante `StartOptions` al iniciar un workflow:

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(MyWorkflow::class, 'order-123');

$workflow->start(
    $orderId,
    StartOptions::rejectDuplicate()
        ->withExecutionTimeout(7200)   // 2 hours across all runs
        ->withRunTimeout(3600),        // 1 hour per run
);
```

### Tiempo de espera de la ejecución completa {#execution-timeout}

El tiempo de espera de la ejecución completa abarca toda la instancia del workflow. Si utiliza continue-as-new, el plazo no cambia entre las ejecuciones de la cadena.

```php
StartOptions::rejectDuplicate()->withExecutionTimeout(86400); // 24 hours
```

El valor se almacena en el modelo `WorkflowInstance` y el plazo calculado queda fijado en cada `WorkflowRun`.

### Tiempo de espera de cada ejecución {#run-timeout}

El tiempo de espera de cada ejecución se aplica a una sola ejecución. Tras continue-as-new, la nueva ejecución recibe un plazo calculado a partir del momento actual más el tiempo de espera configurado.

```php
StartOptions::rejectDuplicate()->withRunTimeout(1800); // 30 minutes per run
```

### Validación {#validation}

Los valores deben ser de al menos 1 segundo. Pasar cero o un valor negativo lanza `LogicException`:

```php
// Throws LogicException: "Workflow v2 execution timeout must be at least 1 second."
StartOptions::rejectDuplicate()->withExecutionTimeout(0);
```

### Plano de control {#control-plane}

También puede establecer los tiempos de espera al iniciar un workflow mediante el plano de control:

```php
$controlPlane->start('my-app.order-workflow', 'order-123', [
    'execution_timeout_seconds' => 7200,
    'run_timeout_seconds' => 3600,
]);
```

La respuesta `describe` incluye los tiempos de espera y sus plazos:

```php
$description = $controlPlane->describe('order-123');

$description['execution_timeout_seconds']; // 7200
$description['run']['run_timeout_seconds']; // 3600
$description['run']['execution_deadline_at']; // ISO 8601 timestamp
$description['run']['run_deadline_at'];       // ISO 8601 timestamp
```

### Waterline {#waterline}

Cuando hay tiempos de espera configurados, la vista de detalle de la ejecución en Waterline muestra sus duraciones y plazos calculados.

### Historial {#history}

Los datos del evento de historial `WorkflowStarted` incluyen los tiempos de espera y los plazos cuando están configurados:

```json
{
    "execution_timeout_seconds": 7200,
    "run_timeout_seconds": 3600,
    "execution_deadline_at": "2026-04-12T14:00:00+00:00",
    "run_deadline_at": "2026-04-12T13:00:00+00:00"
}
```

### Continue-as-new {#continue-as-new}

Cuando un workflow usa continue-as-new:

- El **plazo de la ejecución completa** se conserva sin cambios desde la ejecución anterior.
- El **tiempo de espera de cada ejecución** se conserva, pero el **plazo de esa ejecución** se calcula de nuevo desde el momento actual.

Por tanto, el tiempo de espera de la ejecución completa siempre se mide desde el inicio original, mientras que cada ejecución nueva recibe su propia ventana.

## Aplicación de los límites {#enforcement}

Los tiempos de espera del workflow se aplican en dos puntos:

1. **Al iniciar una tarea de workflow**: cada tarea comprueba `deadlineExpired()` antes de ejecutar el workflow. Si el plazo ha vencido, la ejecución se cierra inmediatamente por tiempo de espera.
2. **Mediante TaskWatchdog**: el watchdog busca ejecuciones no terminales con el plazo completo o individual vencido y sin una tarea de workflow abierta. Crea y despacha una tarea de plazo vencido, que aplica el cierre en la siguiente ejecución de la tarea.

Cuando vence un tiempo de espera, el motor:

- Cancela todas las tareas abiertas de actividad, temporizador y workflow, salvo la actual
- Cancela todas las ejecuciones de actividad abiertas y registra eventos `ActivityCancelled`
- Cancela todos los temporizadores pendientes y registra eventos `TimerCancelled`
- Registra un `WorkflowFailure` con `failure_category = timeout` y `WorkflowTimeoutException`
- Registra el evento terminal `WorkflowTimedOut` con `timeout_kind` igual a `execution_timeout` o `run_timeout`
- Aplica la política de cierre del padre a los workflows hijos abiertos
- Notifica a los workflows padres si esta era una ejecución hija

La fila de error almacena `Workflow\V2\Exceptions\WorkflowTimeoutException` como clase de excepción, junto con `timeout_kind` y la marca de tiempo del plazo para su inspección programática.

### Resultado del tiempo de espera y limpieza {#timeout-outcome-and-cleanup}

Con la política predeterminada de timeout estricto: Un plazo de workflow cierra la ejecución con estado `failed` y `closed_reason = timed_out`. El evento terminal es `WorkflowTimedOut`. El runtime registra `WorkflowTimeoutException` como datos del error. **No** lanza esa excepción dentro del cuerpo del workflow ni reanuda su código para limpiar. Los bloques `catch` y `finally` y las compensaciones de saga registradas no se ejecutan cuando el motor aplica este plazo.

Cancelar la ejecución duradera de una actividad no revierte un efecto externo ni demuestra que su callback se haya detenido. Use operaciones idempotentes y conciliación propia de la aplicación para los efectos que ya podrían haberse confirmado.

Si necesita limpiar tras un plazo de la aplicación, use un temporizador duradero más corto o una espera con tiempo límite que permita ejecutar [compensación antes del cierre](./sagas.md#deadline-driven-compensation). Reserve tiempo para reintentos de actividad, planificación de workers y limpieza antes de cualquiera de los plazos del motor. El tiempo de espera del motor sigue siendo el límite final. Un worker retrasado puede alcanzarlo antes de terminar la compensación.

Las órdenes inmediatas `cancel()` y `terminate()` también cierran la ejecución sin dar tiempo al código de limpieza. La operación cooperativa independiente `requestCancellation()` puede entregar una limpieza acotada a un worker compatible mientras la ejecución siga activa. Un tiempo de espera de workflow no se convierte automáticamente en una solicitud de cancelación cooperativa, y un escudo de cancelación no amplía el plazo completo o individual. Consulte [Cancelar y terminar](./cancel-and-terminate.md) y [Cancelación cooperativa](../polyglot/cancellation.md).

## Limpieza experimental activada por el plazo {#timeout-cleanup}

**Experimental.** Los workers de cola embebidos admiten esta opción desde Workflow 2.29.0; los inicios embebidos en modo poll la rechazan. El modo servicio la admite desde Server nativo 3.30.0 con workers compatibles, como se describe más abajo. La opción es una superficie `experimental` según los [niveles de estabilidad](../compatibility.md#stability-levels) y aún no tiene promesa de compatibilidad hacia atrás. Las ejecuciones que no la activan conservan el timeout estricto predeterminado descrito arriba.

Antes de activar la opción en modo embebido, instale Workflow 2.29.0 o posterior, ejecute las migraciones de la aplicación y despliegue workers de cola embebidos compatibles. La nueva migración añade `workflow_runs.timeout_cleanup_work_deadline_at`; no activa la opción para ejecuciones existentes. No la active antes de completar la migración.

```bash
php artisan migrate
```

Reserve una parte finita del timeout estricto existente al iniciar una ejecución:

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;

WorkflowStub::make(MyWorkflow::class, 'order-123')->start(
    $orderId,
    StartOptions::rejectDuplicate()
        ->withExecutionTimeout(70)
        ->withTimeoutCleanup(10),
);
```

Encadene `withTimeoutCleanup()` después de `withExecutionTimeout()` o `withRunTimeout()`; llamarlo antes lanza una excepción porque aún no hay un timeout estricto. `timeoutCleanupSeconds:` es la alternativa del constructor. La reserva debe ser de 1–86400 segundos, requiere un timeout de ejecución o de run y debe ser menor que cada timeout estricto configurado. `null` conserva la política predeterminada.

En el ejemplo, el trabajo ordinario dispone de 60 segundos y la limpieza puede usar los últimos 10 dentro del límite original de 70 segundos. La reserva nunca añade tiempo después de ese límite. Si se aplican ambos plazos estrictos, el anterior limita la limpieza. La detección tardía, los reintentos, el reemplazo de workers y la renovación del lease no reinician plazos. Continue-as-new y redrive conservan la reserva admitida y los relojes de ejecución originales; cada run deriva sus propios relojes.

Cuando un worker detecta el plazo de trabajo, la ejecución entra en limpieza una sola vez y registra `WorkflowTimeoutCleanupStarted`. Si ningún worker lo detecta antes del plazo estricto, ese evento nunca se escribe y el resultado `expired` no tiene `started_at`. En su siguiente espera duradera no resuelta, el código compatible recibe `WorkflowTimeoutCleanupRequested`, subtipo de `WorkflowCancellationRequestedException` con `cause: timeout`. Maneje esa interrupción para ejecutar compensaciones de saga registradas o limpieza protegida; `compensate()` usa su escudo de cancelación. El escudo no amplía el límite estricto. Véase [Sagas](./sagas.md#deadline-driven-compensation).

La limpieza tiene un `timeout_cleanup.outcome` independiente:

| Resultado | Significado |
|---|---|
| `completed` | El código del workflow retornó, o relanzó la interrupción de timeout, antes del plazo de limpieza. No prueba que el código de limpieza se ejecutara. Un valor retornado no se convierte en resultado de negocio. |
| `failed` | La limpieza lanzó otra excepción; `failure_id` enlaza el fallo de limpieza. |
| `expired` | Llegó el límite estricto antes de terminar, incluso si ningún worker pudo ejecutar la limpieza. |
| `preempted` | `cancel()` o `terminate()` inmediato, o un plazo estricto anterior al plazo de limpieza, interrumpió la limpieza; el resultado que se adelantó sigue siendo terminal. |

`completed` no prueba que el código de limpieza se ejecutara, tanto en modo embebido como en modo servicio. La interrupción se entrega en la siguiente espera duradera (actividad, timer, hijo, señal, condición o selección) cuyo resultado aún no estaba en el historial cuando empezó la limpieza, nunca en un efecto secundario ni dentro de `cancellationShield()`. Si la espera en la que está bloqueado el workflow ya se había resuelto, por ejemplo un timer que venció o una actividad que terminó, el código del workflow puede retornar sin recibir la interrupción, y el resultado sigue siendo `completed`. El historial muestra entonces `WorkflowTimeoutCleanupStarted` sin un `CooperativeCancellationDelivered` posterior. Haga idempotente la compensación que siempre debe ejecutarse y ejecútela en todo camino que pueda retornar después del plazo de trabajo, por ejemplo comparando la hora del workflow con el plazo con el que se admitió la ejecución, no solo en el manejador de la interrupción.

La limpieza completada, fallida o expirada mantiene el estado de negocio `failed`, `closed_reason = timed_out` y `WorkflowTimedOut`. Compensar correctamente no convierte el timeout en éxito. Si la limpieza termina antes, la ejecución se cierra de inmediato, pero el mensaje de timeout sigue citando la hora del plazo estricto original.

Lea el resultado de la limpieza en el historial. El payload `timeout_cleanup` del evento terminal `WorkflowTimedOut`, `WorkflowTerminated` o `WorkflowCancelled`, incluido también en la salida de `php artisan workflow:v2:history-export`, es el registro autorizado. Desde Workflow 2.40.0, y en Server nativo 3.30.0 y posteriores, describe informa el estado registrado en `run.timeout_cleanup`, y el detalle del run y la observación acotada del run que lee Waterline lo informan como `timeout_cleanup` de nivel superior. Mientras la limpieza está abierta, muestra `outcome: running` con `cause: timeout`, el tipo de timeout, la hora de detección y los plazos de trabajo y de limpieza. Tras el cierre, muestra el resultado terminal, con `failure_id` para `failed`. El campo se omite cuando no se registró ninguna limpieza. Las vistas de lista aún no muestran el estado de la limpieza, así que abra el detalle del run.

Los workers ausentes o demorados no garantizan un efecto externo de limpieza; use compensaciones idempotentes y reconcilie los efectos inciertos en su aplicación.

En modo embebido, los workers bridge no pueden reclamar una ejecución con la opción activada; la reclamación devuelve `timeout_cleanup_not_supported` sin tomar el lease.

**Modo servicio.** Server nativo 3.30.0 y posteriores acepta `timeout_cleanup_seconds` en inicios de servicio y en comandos `start_child_workflow`, con los mismos límites que la asignación embebida, y anuncia `timeout_cleanup: {supported: true, version: 1}`. Solo admite un inicio con la opción cuando un worker activo de la cola de tareas anuncia la capacidad. En caso contrario responde `422 timeout_cleanup_not_supported`, no escribe nada y nunca recurre a un timeout estricto simple. Los workers con la cancelación cooperativa habilitada anuncian la capacidad desde PHP SDK 3.31.0 (3.32.0 para la regla de marcador más estricta descrita abajo), Python SDK 2.24.0 y Rust SDK 4.25.0. El código del workflow recibe la interrupción de cancelación cooperativa del SDK con `cause: timeout`. Consulte [Cancelación cooperativa](../polyglot/cancellation.md).

Para autores de SDK: un worker de servicio informa una interrupción de limpieza no capturada o relanzada con `fail_workflow.failure.interruption: "timeout_cleanup"`, y solo para la interrupción que entregó para la solicitud de timeout raíz del run (sin solicitud padre ni scope). Cualquier otra cosa, incluida una interrupción construida por la aplicación o envuelta, registra `failed`. Server acepta el marcador solo mientras la solicitud de timeout propiedad del motor está activa y solo desde una reclamación que negoció `timeout_cleanup`. Workflow 2.42.0 enuncia esta regla en el [contrato portable](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/timeout-cleanup.md).

**Colas mixtas.** La admisión solo comprueba que al menos un worker activo de la cola de tareas anuncie `timeout_cleanup`; cualquier worker de la cola puede reclamar el turno de limpieza. Server rechaza el marcador de un worker que no anunció la capacidad, por lo que una interrupción que escapa allí se registra como `failed` o `expired`. Pero ese worker puede no entregar nunca la interrupción: si el código de su workflow retorna, el run registra la limpieza como `completed` aunque no se ejecutó ninguna limpieza. Antes de iniciar ejecuciones con la opción en una cola, actualice todos sus workers a un SDK compatible con la cancelación cooperativa habilitada.

## Lease de una tarea de workflow {#workflow-task-lease}

Una tarea de workflow es un turno de un worker que reproduce el historial confirmado y genera comandos duraderos. No es todo el workflow. Esperar un temporizador duradero, una actividad en cola o una señal duradera no retiene una misma tarea durante toda la espera; una tarea posterior reanuda la ejecución.

| Despliegue | Segundos predeterminados | Ajuste |
| --- | --- | --- |
| Laravel embebido | `300` | `DW_V2_WORKFLOW_TASK_LEASE_SECONDS` |
| Server | `60` | `DW_WORKFLOW_TASK_TIMEOUT` |

El ajuste embebido corresponde a `workflows.v2.workflow_task_lease_seconds`. Server asigna su propio ajuste a esa clave del paquete al arrancar, por lo que debes usar el ajuste de Server en Server. Es configuración del runtime, no una opción de `StartOptions` ni un timeout de actividad por inicio. Consulta [Publicar la configuración](../configuration/publishing-config.md#workflow-task-lease-v2) y la [referencia de configuración de Server](../polyglot/server-config-reference.md#worker-protocol-and-query-transport).

### Heartbeats y ejecución {#workflow-task-heartbeats}

Los workers en modo servicio usan heartbeats de tarea para renovar la reserva de una tarea de workflow en curso. Server valida la tarea, el intento y el propietario de la lease. Una renovación confirmada usa la duración efectiva de la lease, con los límites de limpieza por cancelación que correspondan. No cambia los plazos originales de ejecución/run ni los timeouts de actividades. Los heartbeats de registro mantienen actualizado el registro. Un registro obsoleto puede invalidar una reserva de Server antes de que venza la lease de la tarea. Estos heartbeats no renuevan esa lease. El heartbeat de una actividad en cola informa de su progreso y no sustituye la renovación de una tarea de workflow.

El código síncrono de un workflow embebido no puede renovar periódicamente mientras está bloqueado. Mantén el código determinista y breve; lleva el trabajo largo de E/S o CPU a actividades. La lease no es un límite estricto de ejecución del proceso o la CPU.

Las actividades locales embebidas conservan la tarea de workflow que las aloja. Su `$this->heartbeat()` también puede renovar esa lease mientras el intento de actividad original y la reserva de la tarea de workflow sigan siendo válidos.

### Vencimiento de la lease {#workflow-task-lease-expiry}

Una reserva vencida y sin terminar pasa a ser recuperable. Matching/watchdog o la reparación elimina la reserva vencida y vuelve a despachar el trabajo para que un worker compatible reproduzca el historial confirmado. La recuperación necesita procesos de recuperación activos, una base de datos disponible y un worker elegible. El vencimiento no mata el proceso anterior ni garantiza una nueva entrega inmediata. En Server, una reserva vencida o reemplazada no puede enviar comandos nuevos; una renovación rechazada debe tratarse como pérdida de autoridad.

La reparación no reabre una ejecución cerrada, no concede reintentos de negocio adicionales ni reinicia los plazos originales. En cambio, `startToCloseTimeout` limita un intento de actividad según su política de reintentos registrada. Los timeouts de run y ejecución limitan la vida del workflow; renovar o reproducir una tarea de workflow no los prolonga.

## Tiempos de espera de las actividades {#activity-timeouts}

Para las actividades remotas en Native Server, consulta el [plazo predeterminado por intento y la configuración del namespace](../polyglot/activity-options.md#default-remote-activity-deadline).

Los tiempos de espera de las actividades permiten limitar la duración de cada actividad. Hay cuatro alcances:

- **Schedule-to-start**: limita el tiempo desde la programación hasta la primera reclamación del worker. Se aplica mientras la actividad está `Pending`.
- **Start-to-close**: limita el tiempo desde que un worker reclama la actividad hasta su finalización. Se reinicia en cada intento.
- **Schedule-to-close**: limita el tiempo real total desde la programación hasta el fin, incluidos todos los intentos. Siempre es terminal: reintentar no ayuda si el plazo total ha vencido.
- **Heartbeat**: limita el tiempo entre heartbeats. En actividades largas que llaman a `$this->heartbeat()`, el motor exige un heartbeat dentro del intervalo configurado o considera que la actividad no responde.

Todos son opcionales y pueden combinarse. Configúrelos con `ActivityOptions` al llamar a una actividad:

```php
use function Workflow\V2\activity;
use Workflow\V2\Support\ActivityOptions;

$result = activity(
    LongRunningActivity::class,
    new ActivityOptions(
        scheduleToStartTimeout: 30,     // must be claimed within 30s
        startToCloseTimeout: 300,       // each attempt has 5 minutes
        scheduleToCloseTimeout: 600,    // total 10 minutes across all retries
        heartbeatTimeout: 15,           // heartbeat well before this 15-second window expires
        maxAttempts: 3,
    ),
    $input,
);
```

En modo servicio, PHP SDK 3.9.0 y posteriores aceptan una cadena como `'5 minutes'` o un `DateInterval` o `CarbonInterval` para los tiempos de espera de actividades y para los tiempos de espera de la ejecución completa y de cada ejecución de los workflows hijos, además de segundos. Esos tiempos de espera deben ser de al menos un segundo. Consulte [duraciones del PHP SDK](../polyglot/php.md#durations).

En modo servicio, cerrar un intento de actividad no detiene por la fuerza el código de la aplicación del SDK. Python SDK 2.9.0 comunica el rechazo en el siguiente heartbeat; el código sin heartbeats puede ejecutarse hasta retornar y la plaza física del hilo permanece ocupada hasta su salida. Consulte [rechazos de heartbeat y salida del callback en Python](../polyglot/python.md#heartbeat-refusals-and-callback-exit).

### Tiempo de espera de programación a inicio {#schedule-to-start-timeout}

El plazo se calcula al programar la actividad. Si ningún worker la reclama antes, `TaskWatchdog` aplica el tiempo de espera. Si quedan intentos, se programa una nueva tarea de actividad con la espera registrada y el plazo schedule-to-start se recalcula desde el momento en que el nuevo intento esté disponible. Cada intento recibe una ventana nueva. Si no se configuró `scheduleToStartTimeout`, el plazo se borra al reintentar. Si se agotan los intentos, se registra el evento terminal `ActivityTimedOut` y se despierta el workflow.

### Tiempo de espera de inicio a cierre {#start-to-close-timeout}

El plazo se calcula cuando un worker reclama la tarea de actividad. Cada intento recibe un nuevo plazo start-to-close. Si la actividad no termina a tiempo, el intento actual se cierra. Si quedan intentos, la ejecución vuelve a `Pending` con un plazo schedule-to-start nuevo, si está configurado, para evitar que el reintento venza de inmediato. Si se agotan los intentos, se registra un tiempo de espera terminal.

### Tiempo de espera de programación a cierre {#schedule-to-close-timeout}

El plazo se calcula una vez al programar y nunca se reinicia. Al vencer, la actividad falla de forma terminal de inmediato, aunque queden intentos, porque ya ha pasado todo el tiempo real permitido. Esto limita el coste total de una actividad inestable que, de otro modo, podría reintentarse indefinidamente dentro de los límites por intento.

### Tiempo de espera de heartbeat {#heartbeat-timeout}

Para una actividad encolada, el primer plazo empieza cuando el entorno de ejecución la reclama, antes de entregar la tarea y ejecutar código de usuario. Cada heartbeat aceptado fija el plazo en su marca de tiempo registrada por el entorno más el tiempo de espera configurado. No añade tiempo al plazo anterior ni abre una ventana nueva cuando el cliente recibe la respuesta. Deje margen para la entrega, el trabajo acotado, las pausas de ejecución, la latencia de las peticiones y los reintentos de transporte. Envíe los heartbeats con suficiente antelación al vencimiento. Un intento vencido o reemplazado no recupera autoridad al enviar un heartbeat tardío. Si quedan intentos, se programa uno nuevo con el plazo schedule-to-start restablecido, si está configurado. En caso contrario, se registra un tiempo de espera terminal.

Desplazar el plazo no añade historial. Un heartbeat escribe un evento `ActivityHeartbeatRecorded` solo cuando su progreso cambió, como mucho una vez por intervalo de registro, así que puedes enviar heartbeats tan a menudo como lo necesite este tiempo límite. Consulta [Heartbeats](./heartbeats.md).

```php
use Workflow\V2\Activity;

class LongRunningActivity extends Activity
{
    public function handle($input)
    {
        foreach ($items as $item) {
            $this->heartbeat(['processed' => $count]);
            // ... process item ...
        }
    }
}
```

### Aplicación de los límites {#enforcement-1}

Los tiempos de espera de las actividades se aplican mediante `TaskWatchdog` en cada pasada del bucle del worker. Busca ejecuciones cuyas columnas de plazo hayan vencido y delega en `ActivityTimeoutEnforcer`. Cada aplicación registra:

- Un evento terminal `ActivityTimedOut` con `timeout_kind` igual a `schedule_to_start`, `start_to_close`, `schedule_to_close` o `heartbeat`
- Una fila `WorkflowFailure` con `failure_category = timeout` y `propagation_kind = timeout`
- Una tarea de reanudación para despertar al workflow padre y que pueda observar el error

Waterline muestra en el detalle de la actividad la política de reintentos con todos los tiempos de espera configurados. La cronología indica el tipo de tiempo de espera en el mensaje del evento correspondiente.

### Qué falta por implementar {#what-is-not-yet-covered}

Las siguientes funciones están previstas, pero aún no se han implementado:

- Políticas de reintento a nivel de workflow

### Límites estructurales {#structural-limits}

El motor aplica errores tipados de límites estructurales para el tamaño de cargas, la cantidad de tareas pendientes de fan-out y los límites de metadatos. Consulte [Límites estructurales](../constraints/structural-limits.md) para conocer el contrato, la configuración y la clasificación de errores.
