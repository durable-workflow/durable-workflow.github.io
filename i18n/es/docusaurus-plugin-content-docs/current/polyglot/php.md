---
sidebar_position: 9
title: SDK de PHP
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK de PHP de Durable Workflow
  - worker remoto PHP
  - cliente PHP del servidor independiente
---

# SDK de PHP {#php-sdk}

Este SDK oficial es independiente
del framework: ofrece cliente del plano de control, autenticación, transporte,
códec público de cargas útiles, manejador de reproducción y ciclo de vida
gestionado de workers remotos sin necesitar Laravel.

## Probar la Sample App {#try-the-sample-app}

La aplicación [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) de la Sample App es una
aplicación Laravel estándar que ejecuta su workflow con el SDK de PHP en modo
servicio. Clona la Sample App o
[ábrela en GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
y ejecuta:

<!-- docs-example id="sdk.php.sample-app-php-laravel" -->
```bash
scripts/dev php-laravel
```

El comando inicia un Server y Waterline locales y, después, la aplicación y su
worker. El README de la aplicación indica qué archivos leer primero, y
`scripts/dev test php-laravel` ejecuta contra ella el escenario compartido de
aprobación de pedidos.

El inicio rápido y la referencia de API mantenidos por el paquete siguen siendo
la ruta directa para añadir el SDK a un proyecto existente sin Sample App.

Para incorporación paso a paso, integración de frameworks, pruebas, despliegue
y resolución de problemas, utiliza el [portal para desarrolladores PHP](https://php.durable-workflow.com/).
Para firmas exactas de constructores, tipos de retorno y clases de excepción,
utiliza su [referencia de API generada](https://php.durable-workflow.com/api/)
independiente. El [contrato legible por máquinas](https://php.durable-workflow.com/quickstart-contract.json)
identifica paquete, formas de runtime, credenciales por rol, archivos de código
incluidos, resultado esperado y prueba básica con artefactos publicados como una
única ruta probada.

¿Vas a trasladar una aplicación desde la biblioteca Laravel integrada
(`durable-workflow/workflow`) o desde Workflow v1? Sigue
[Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/).

## Requisitos {#requirements}

- PHP 8.1 o posterior para el SDK independiente del framework
- Para el puente Laravel de modo servicio en el SDK PHP 3.51.0 y posteriores: PHP
  8.2 o posterior y Laravel 12.77.0 o posterior en 12.x, o Laravel 13.46.0 o
  posterior en 13.x con PHP 8.3 o posterior
- Un [Server autohospedado](/docs/polyglot/server/) accesible

## Instalar {#install}

Instala el SDK de PHP publicado actual. El requisito exacto siguiente se genera
desde la autoridad de artefactos publicados actualizada desde el registro, y
Composer guarda el paquete resuelto en `composer.lock`:

<!-- docs-example id="php.sdk.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

El SDK utiliza el paquete Composer oficial `apache/avro` para el sobre público
de cargas útiles. Sus dependencias de producción excluyen Laravel, Illuminate,
`durable-workflow/workflow` y `durable-workflow/server`.

Desde 3.61.0, el decodificador binario de Avro aplica los límites que comparten
todos los SDK de Durable Workflow. Una carga útil decodifica como máximo
1.048.576 valores, contando una vez cada valor y cada clave de mapa; si los
supera, se rechaza con `avro_value_limit_exceeded`. Un bloque de array o de mapa
que declara más elementos que los bytes que quedan en la carga útil se rechaza
con `avro_block_count_exceeds_input` antes de reservar memoria, y el
anidamiento sigue limitado a 1.024 niveles. Cada rechazo es una
`CodecException` cuyo mensaje empieza por su código.
`new AvroPayloadCodec(maxValues: ..., maxDepth: ...)`, pasado como
`Client(codec: ...)`, fija los límites. `maxDepth` solo puede reducir el límite
de anidamiento, por ejemplo a 64, y un límite más bajo también rechaza cargas
útiles ya registradas en historiales de workflow.

## Iniciar e inspeccionar un workflow {#start-and-inspect-a-workflow}

El inicio rápido del SDK crea un proyecto Composer limpio, define un workflow
y una actividad con atributos, inicia el worker, inicia un workflow único y
espera el resultado. Los mismos archivos incluidos `bootstrap.php`, `worker.php`
y `client.php` se instalan desde el paquete y se ejecutan en la prueba protegida
de artefactos publicados; esta página no mantiene una segunda copia del código.

Elige únicamente el valor de conexión al runtime:

| Runtime | Valor pasado a `Client` | Comportamiento de las rutas de solicitud del SDK |
| --- | --- | --- |
| Server autohospedado | Origen sin ruta, como `http://localhost:8080` | Añade un segmento `/api`; quien llama no añade `/api`. |

Abre la [ruta PHP probada](https://php.durable-workflow.com/) para los comandos
exactos y el código visible. Las operaciones de cliente leen
`DURABLE_WORKFLOW_CLIENT_TOKEN`; el sondeo del worker lee
`DURABLE_WORKFLOW_WORKER_TOKEN`. La guía mantiene estas credenciales en procesos
separados sin imprimirlas ni guardarlas en Git.

`Worker::register()` descubre manejadores `#[Workflow]` y `#[Activity]` en el
mismo archivo. La guía también documenta la alternativa directa
`registerWorkflow()`/`registerActivity()` para código basado en funciones.
El arranque evita que el usuario tenga que elegir la ruta del autoloader cuando
estos archivos se ejecutan en un proyecto independiente, checkout del SDK,
paquete instalado o entorno/contenedor que los sitúe junto al directorio
Composer `vendor/`.

`WorkflowHandle` sigue la ejecución actual después de continuar como nuevo.
Utiliza sus métodos de ejecución seleccionada si una operación debe quedar
restringida a una ejecución concreta.

## Ciclo de vida, actualizaciones, programaciones y visibilidad {#lifecycle-updates-schedules-and-visibility}

El cliente público actual ofrece más que resultados de una ejecución seleccionada:

- `WorkflowHandle` ofrece `describe`, `result`, `signal`, `query`, `cancel`
  y `terminate`, con variantes de ejecución seleccionada para mayor seguridad.
- `Client` ofrece `listWorkflows` con filtrado y paginación del servidor,
  `workflowHistory`, `updateWorkflow`, `cancelWorkflow` y
  `terminateWorkflow`.
- `requestCancellation()` solicita limpieza acotada a workers cooperativos.
  Los métodos existentes `cancel()` y `cancelWorkflow()` cierran la ejecución
  inmediatamente. Consulta [cancelación cooperativa](/docs/polyglot/cancellation)
  para el contrato de autoría y recuperación. El código del workflow cancela
  una parte de sí mismo con un
  [ámbito de cancelación](/docs/polyglot/cancellation#cancellation-scopes).
- Los métodos de programación permiten crear, describir, listar, actualizar,
  pausar, reanudar, disparar, ejecutar retroactivamente y eliminar.
- La visibilidad operativa incluye `listNamespaces`, `listWorkers` y
  `listTaskQueues`, con los métodos de descripción correspondientes.

Los workers remotos registran manejadores de workflow, actividad, consulta y
actualización mediante `registerWorkflow`, `registerActivity`, `registerQuery`
y `registerUpdate`. Consulta la [referencia generada del SDK de PHP](https://php.durable-workflow.com/api/)
para los parámetros y tipos de retorno completos.

## Validadores de actualización {#update-validators}

PHP SDK 3.32.0 y posteriores permiten que un workflow rechace una actualización antes de aceptarla. Pon `#[UpdateValidator]` en un método de la clase del workflow, junto a su handler `#[Update]`. La forma de bajo nivel es `Worker::registerUpdateValidator($workflowType, $updateName, $callable)`, llamada después de `registerUpdate()`.

```php
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Worker\QueryContext;

final class OrderWorkflow
{
    #[Update('approve')]
    public function approve(QueryContext $context, int $amount): int
    {
        return $amount;
    }

    #[UpdateValidator('approve')]
    public function validateApprove(QueryContext $context, int $amount): void
    {
        if ($amount <= 0) {
            throw new \DomainException('The amount must be positive.');
        }
    }
}
```

El validador recibe un `QueryContext` con el historial confirmado de la ejecución, seguido de los argumentos de la actualización. El worker anuncia el validador al Server y consulta juntas las tareas de workflow y de validación de actualizaciones. El registro se rechaza con `update_validation_tasks_unavailable` cuando el Server no anuncia la validación síncrona de actualizaciones. Para cada tarea de validación, el worker ejecuta solo el validador:

- Si retorna con normalidad, aprueba la actualización y el Server la acepta.
- Si lanza una excepción o devuelve `false`, la rechaza con `update_validator_rejected`, el mensaje y la clase de la excepción, y los errores de campo de un método `errors()` de la excepción. La actualización nunca se acepta y su handler nunca se ejecuta. El Server registra el rechazo solo como un evento de auditoría `UpdateRejected`.
- Intentar programar trabajo durable se rechaza con `UpdateValidatorCommandRefused`, lo que rechaza la actualización.

En el cliente, `updateWorkflow()` lanza `UpdateFailed`. `rejectedByValidator()` identifica un rechazo del validador y `validationErrors()` devuelve sus errores de campo. `validationFailed()` es verdadero cuando el Server no pudo obtener una decisión a tiempo; no se aceptó nada, así que reintenta con el mismo ID de solicitud.

Los validadores nunca se ejecutan durante la reproducción. Cada validación solo ve el historial confirmado antes de su propia tarea, así que dos validaciones simultáneas pueden superar ambas una comprobación que solo una debería superar. Un worker con validadores no usa sondeos de workflow arrastrados. Los interceptores del worker envuelven las tareas de validación de actualizaciones mediante `executeUpdateValidation()`; ven la decisión del validador, pero no pueden cambiarla.

## Logging de workflow consciente de la reproducción {#workflow-logging}

El worker reproduce un workflow a partir de su historial en cada tarea de workflow, así que una llamada de log ordinaria en el código del workflow se repite una vez por cada paso completado. PHP SDK 3.32.0 y posteriores ofrecen `$context->logger()`. Devuelve un logger PSR-3 que escribe a través del logger que pasas al `Worker` (el argumento con nombre `logger`), y solo cuando el código se ejecuta más allá del historial confirmado de la ejecución:

```php
use DurableWorkflow\Worker\WorkflowContext;

function approve(WorkflowContext $context, string $orderId): string
{
    $context->logger()->info('Approval started', ['order_id' => $orderId]);
    $decision = $context->activity('review', [$orderId]);
    $context->logger()->info('Review finished', ['decision' => $decision]);

    return $decision;
}
```

Cada línea incluye `namespace`, `workflow_type`, `workflow_id` y `workflow_run_id`. `$context->replayState()` devuelve `WorkflowReplayState::Replaying`, `Executing` o `Unavailable`, e `isReplaying()` es su forma booleana. Úsalos solo para diagnóstico; nunca elijas comandos de workflow a partir de ellos.

Las líneas se escriben solo después de que el Worker envía la tarea de workflow que ejecutó el código y el Server la acepta. Una reproducción sustituida, una reproducción especulativa que el Server declina y una finalización rechazada no escriben nada. El código que espera en un handle pendiente de un hijo o de una operación sin registrar un paso registra una sola vez, en la tarea que supera la espera. Una llamada a `logger()` dentro de un closure de side effect no escribe nada.

Si el worker muere entre la aceptación del Server y la escritura, esas líneas se pierden. Es un logger de proceso, no un outbox para efectos de negocio. Mantén los handlers de log rápidos y no bloqueantes: un handler que espera a la red bloquea el worker y puede costarle el lease de la tarea. Los fallos del logger se capturan y nunca cambian los comandos del workflow.

## Contexto de reintentos y ejecución propietaria de una actividad {#activity-retry-context}

Desde Native Server 3.35.0, las actividades remotas recién programadas sin plazo de inicio a fin, de programación a fin ni de heartbeat tienen un plazo predeterminado de una hora por intento. Consulta la [configuración del namespace y las reglas de plazos](./activity-options.md#default-remote-activity-deadline). Sin una política de reintentos, una actividad tiene [un solo intento](./activity-options.md#default-attempts).

El SDK de PHP **3.6.1 o posterior** expone `$context->retryInfo`, `$context->workflowId` y `$context->runId` en las actividades en modo servicio. Compruebe `$context->retryInfo->isLastConfiguredAttempt() === true` para detectar el último intento configurado de una política limitada. `attemptNumber` conserva el número de intento recibido originalmente.

La instantánea distingue tres estados: `policyProvided === false` indica que la reclamación omitió la política; un valor raíz `null` recibido representa una política heredada desconocida; un objeto con `max_attempts: null` explícito significa intentos ilimitados. Que `maxAttempts()` devuelva `null` no basta para afirmar que los reintentos son ilimitados. El SDK no inventa un límite predeterminado. La cancelación, los fallos no reintentables, el cierre del workflow y los plazos vencidos pueden terminar la ejecución antes de agotar el límite.

Los ID del workflow y de la ejecución identifican la ejecución propietaria original. Las identidades heredadas ausentes permanecen en `null`. Las actividades locales conservan los ID conocidos del padre sin heredar una política de reintentos remota. Para enviar una señal al workflow propietario, exija ambos ID, dirija la señal a `runId` y reutilice un ID de solicitud estable del evento de negocio entre reintentos.

Procese las señales de forma idempotente para el evento de negocio. Un ID de solicitud estable por sí solo no garantiza la admisión única de la señal.

Consulte los [ejemplos completos del último intento y de señales a la ejecución propia](https://php.durable-workflow.com/build/workflows-activities/) en la guía del SDK de PHP.

## Identidad lógica de ejecución de actividad {#activity-identity}

PHP SDK **3.10.0 o posterior** expone `ActivityContext::activityExecutionId`, de solo lectura y nullable, recibido con el claim de actividad. Identifica la actividad lógica entre reintentos. `workflowId` y `runId` identifican la instancia y ejecución del workflow propietario; `activityAttemptId` identifica un intento. No sustituya una identidad lógica ausente por un ID de tarea, intento o sesión.

El SDK conserva exactamente la cadena no vacía recibida. Valores omitidos, null, vacíos o no textuales producen `null`. Use una clave de negocio propia de la aplicación cuando no esté disponible. El [ejemplo de clave de servicio del SDK](https://php.durable-workflow.com/build/workflows-activities/#inspect-retry-budget-and-the-owning-workflow) muestra esa alternativa; la [referencia de la propiedad](https://php.durable-workflow.com/api/classes/DurableWorkflow-Worker-ActivityContext.html#property_activityExecutionId) define la API pública. Delimite las claves por aplicación y efecto, use claves distintas para efectos distintos y reconcilie resultados inciertos con el destino. La identidad es metadato público, no autoridad del claim ni garantía de efectos externos exactamente una vez.

Los callbacks remotos ordinarios y supervisados cooperativamente leen el campo real del claim. Los callbacks de sesión solo lo exponen cuando su claim lo incluye. Los callbacks locales inline y sin Server que carecen de admisión del Server tienen identidad de ejecución `null`, aunque conozcan los IDs del workflow/run padre. El código histórico prepared-local transmite su ID de admisión validado; ese comportamiento de código no acredita soporte prepared-local nativo. Son límites de código/flujo de datos, no observaciones instaladas de reintentos para todos los modos.

## Heartbeats de actividad {#activity-heartbeats}

Para actividades remotas, llame a `ActivityContext::heartbeat($details)` durante trabajo de actividad acotado, con suficiente antelación al tiempo de espera de heartbeat. La primera ventana empieza al reclamar la actividad en el entorno de ejecución, no cuando PHP recibe la tarea. La latencia de las peticiones, las pausas y los reintentos de transporte consumen esa ventana. Siga las [recomendaciones de cadencia](../features/heartbeats.md#heartbeat-cadence-and-receipts).

El método devuelve `void`. En la ruta directa del manejador, una respuesta de detención lanza `ActivityCancelled`. Los fallos HTTP y de transporte de `Client::heartbeatActivityTask()` aparecen como `ServerException`. Un worker con supervisión cooperativa puede detener o abandonar su callback cuando falla un heartbeat o una comprobación de titularidad, en vez de entregar una respuesta normal al código de actividad. No suponga que la limpieza siempre se ejecutará, no suprima un error de pérdida de autoridad ni envíe éxito después de perderla.

### Reanudar tras un heartbeat confirmado {#resume-activity-checkpoint}

Cuando el worker y el servidor admiten la versión 1 de reanudación por heartbeat, un heartbeat con datos de la aplicación puede guardar un punto de control para la ejecución lógica de la actividad. Al empezar un reintento, usa `$context->lastHeartbeatCheckpoint()` para leer la instantánea fija y su hora de confirmación original. Un intento compatible sin datos guardados devuelve `null`. Un contexto incompatible indica `ActivityHeartbeatResumeUnavailable`.

Si se pierde la confirmación, reanuda desde el estado que guardó el servidor. La política de reintentos y los plazos siguen vigentes. Usa claves de idempotencia estables y verifica el recibo del proveedor antes de repetir una operación externa. La operación externa se confirma por separado. [Reintentos de actividades e idempotencia](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [Ejemplo de punto de control del SDK](https://github.com/durable-workflow/sdk-php/blob/3.33.0/docs/sdk-reference.md#resume-an-activity-from-its-last-acknowledged-heartbeat).

Si una operación externa exige titularidad exclusiva, haz que el proveedor rechace los tokens de cercado obsoletos.

## Ejecutar un worker PHP remoto {#run-a-remote-php-worker}

Los manejadores de workflow son funciones ordinarias que ejecutan código
secuencial en una Fiber gestionada. Llama directamente a operaciones como
`WorkflowContext::activity()`; el SDK suspende la Fiber en decisiones duraderas
y devuelve resultados registrados durante la reproducción sin repetir la
actividad externa. No declares workflows como Generator ni uses yield con
comandos `WorkflowContext`: se rechazan los resultados Generator. El worker
gestionado registra tipos de workflow y actividad, sondea el protocolo público,
envía latidos, completa o falla tareas y gestiona el apagado ordenado cuando
`pcntl` está disponible.

### Selección de la primera finalización {#first-completion-selection}

Utiliza `WorkflowContext::select()` para iniciar dos miembros independientes,
como una actividad, un workflow hijo, un temporizador, una espera de condición
o un grupo de workflows hijos, y continuar desde el primer ganador confirmado
de forma duradera. Native Server solo admite los pares que lista en
`selection_member_pairs` y rechaza las demás formas; consulta
[pares de selección](../features/concurrency.md#selection-pairs).
El `SelectionResult` devuelto contiene claves e identidades estables de los
miembros y un handle por miembro:

```php
$selected = $ctx->select([
    'resolver' => fn () => $ctx->activity('resolve-request', [$requestId]),
    'deadline' => fn () => $ctx->sleep(2),
]);

if ($selected->key === 'deadline') {
    $selected->handles['resolver']->cancel();
}
```

La selección no cancela los miembros que no ganan. Llama a `await()` en un
handle para consumir su resultado eventual o a `cancel()` para registrar una
cancelación explícita. Un worker recién iniciado o la reproducción de historial
completo consume el ganador registrado aunque las entradas duplicadas o tardías
y los eventos terminales lleguen en otro orden. `cancel()` devuelve void y no
informa del resultado terminal. Solo el evento `SelectionOperationCancelled`
demuestra que ganó la cancelación; la reproducción avanza más allá de una
solicitud sin marca y, si la operación terminó primero, `await()` sigue devolviendo
ese resultado.

### Duraciones {#durations}

Desde PHP SDK 3.9.0, los temporizadores y tiempos de espera de los workflows
admiten cadenas de duración e intervalos. `sleep()`,
`deferTimer()`, el `timeout` de `waitCondition()` y `deferCondition()`, las
opciones de tiempo de espera de actividades, las opciones
`execution_timeout_seconds` y `run_timeout_seconds` de los workflows hijos y la
opción `wait_timeout_seconds` de las operaciones de servicio aceptan segundos
como int o float, una cadena como `'30 minutes'`, o un `DateInterval` o
`CarbonInterval`:

```php
use Carbon\CarbonInterval;

$verified = $ctx->waitCondition(
    static fn (): bool => $ctx->signals('verify') !== [],
    key: 'email-verified',
    timeout: '30 minutes',
);

$ctx->sleep(CarbonInterval::hours(2));

$receipt = $ctx->activity('payments.capture', [$orderId], [
    'start_to_close_timeout' => '30 seconds',
    'schedule_to_close_timeout' => '10 minutes',
]);
```

Cada valor se convierte una sola vez a segundos enteros, redondeando hacia
arriba, de modo que `'30 minutes'`, `1800` y `CarbonInterval::minutes(30)`
registran el mismo historial. Las cadenas se convierten exactamente como hacen
`timer()` y `await()` en la biblioteca Laravel integrada, de modo que las
duraciones se mantienen sin cambios al pasar al modo servicio. El SDK rechaza las cadenas ISO 8601 como
`'PT30M'` (pasa `new DateInterval('PT30M')` en su lugar), los valores negativos,
las fracciones de un mes o de una unidad de calendario mayor, las partes con más
de 15 dígitos enteros y el texto que no se puede interpretar. Una cadena numérica como
`'30'` conserva su significado anterior: los temporizadores y los tiempos de
espera por condición la redondean hacia arriba a segundos enteros, y las
opciones de actividades y workflows hijos la pasan sin cambios. Una duración
cero es válida para temporizadores, esperas por condición y
`wait_timeout_seconds`; los tiempos de espera de actividades y workflows hijos
requieren al menos un segundo. Las versiones anteriores del SDK solo aceptan
segundos. PHP SDK 3.9.0 añade `nesbot/carbon` como dependencia obligatoria
para interpretar las duraciones. PHP SDK 3.52.0 y posteriores requieren Carbon
3.15.2 o posterior (`^3.15.2`) y dejan de admitir Carbon 2, que no tiene
corrección para
[GHSA-5m4p-gmwq-gpww](https://github.com/advisories/GHSA-5m4p-gmwq-gpww) ni
[GHSA-2v85-79j8-g549](https://github.com/advisories/GHSA-2v85-79j8-g549). Si
otras dependencias de tu aplicación fijan Carbon en 2.x, migra a Carbon 3 antes
de actualizar el SDK. Las cadenas de duración muy grandes con partes de
milisegundos o microsegundos pueden convertirse en segundos enteros distintos en
Carbon 3 que en Carbon 2. Antes de que workers con Carbon 3 hagan el replay de
historiales registrados con Carbon 2, revisa esas duraciones o cámbialas a
segundos enteros. La
[referencia de duraciones del PHP SDK](https://php.durable-workflow.com/build/workflows-activities/#durations)
enumera todas las unidades.

## Hora del workflow segura para replay {#replay-safe-workflow-time}

`WorkflowContext::replayNow()` devuelve la hora de negocio UTC segura para
replay como `DateTimeImmutable`. En la entrada normal es el inicio del run (para un sucesor de redrive, el inicio del run original) tomado del `replay_clock` de la tarea (Server 3.6.0 y posteriores). Después de
cada paso duradero consumido compatible (actividades, temporizadores, workflows
hijos, grupos validados) es la hora registrada de ese paso. Una espera de
condición marcada para el reloj de resolución v1 devuelve su instante de
resolución registrado cuando una señal la satisface (PHP SDK 3.39.0 y
posteriores, con Server nativo 3.34.0 o Workflow 2.48.0). Cualquier otra espera
de condición satisfecha conserva el valor anterior, y una espera de condición
que agota su tiempo devuelve la hora registrada de su temporizador de timeout
(PHP SDK 3.37.0 y posteriores). Consulta
[Esperas de condiciones](./python.md#condition-wait-clock). Las lecturas repetidas entre pasos duraderos devuelven el mismo valor, y
cada replay devuelve los mismos valores. Después de `select()`, el reloj devuelve la hora registrada de la decisión de selección (PHP SDK 3.36.0 y posteriores), aunque un miembro perdedor termine más tarde. Ordena los eventos emitidos por offset del stream, secuencia del outbox o un contador local al workflow, no por esta marca temporal.

Cuando el SDK no puede demostrar la hora, lanza
`DurableWorkflow\Exception\ReplayClockUnavailable`. Eso incluye efectos
secundarios, marcadores de versión y actividades locales, que siguen sin estar
disponibles hasta que Core defina una hora persistida para ellos. Una lectura
del reloj justo después de uno de esos pasos no es portable entre runners ni en
flotas mixtas; consulta
[Las lecturas del reloj tras pasos en línea no son portables](./python.md#inline-step-clock-reads).
Los handlers
de consultas y actualizaciones leen instantáneas del historial y nunca
reconstruyen el cuerpo del workflow. Consulta la
[semántica del reloj entre SDK](./python.md#advancing-replay-clock) para ver la
lista completa, el estado de publicación y la nota de actualización.

## Limpieza por timeout y el presupuesto de historial {#timeout-cleanup-and-history-budget}

PHP SDK 3.63.0 y posteriores fijan al iniciar la
[limpieza activada por plazo](../features/timeouts.md#timeout-cleanup).
`Client::startWorkflow()`, `signalWithStart()` y `prepareSignalWithStart()`
aceptan `timeoutCleanupSeconds`, que solo se envía cuando se fija. Un workflow
hijo acepta la opción `timeout_cleanup_seconds`, en segundos o en cualquier
forma de duración. El SDK rechaza un margen fuera de 1 a 86.400 segundos, o que
no sea más corto que cada timeout fijado, antes de enviar la solicitud. Cuando
ningún worker activo de la cola anuncia la limpieza por timeout, el inicio
lanza `DurableWorkflow\Exception\TimeoutCleanupNotSupported`. Es el
`422 timeout_cleanup_not_supported` del Server, con la cola en `$taskQueue`.
Un worker de PHP anuncia la limpieza por timeout cuando se ejecuta con
`enableCooperativeCancellation: true`.

```php
$client->startWorkflow('orders.process', $orderId, 'orders',
    executionTimeoutSeconds: 3600,
    timeoutCleanupSeconds: 120,
);
```

`WorkflowContext::historyBudget()` devuelve el
[presupuesto de historial](../features/continue-as-new.md#history-budget) del
Server para la tarea de workflow actual: `eventCount`, `sizeBytes`, `fanOut`,
`pressure`, `pressureDimensions` y `continueAsNewRecommended`. La primera
ejecución registra la lectura en el historial como un efecto secundario, y cada
replay devuelve el valor registrado. Por eso, un bucle que continúa como nueva
ejecución según la recomendación continúa en la misma iteración en cada replay.
Cada llamada registra un evento.

## Compatibilidad de entrada y recuperación {#entry-compatibility-and-recovery}

**Soporte publicado.** El SDK PHP 2.5.4 incorporó la protección de entrada descrita a continuación, con enrutamiento y recuperación en Server 2.9.9. Son las versiones mínimas para estas funciones; instale las versiones estables actuales para recibir correcciones de seguridad.

El worker gestionado comprueba la entrada posicional registrada del manejador antes de entrar en su Fiber. La ausencia de argumentos obligatorios o un tipo PHP declarado incompatible provoca `DurableWorkflow\Exception\WorkflowEntryArgumentsMismatch` y el motivo de tarea `workflow_entry_arguments_mismatch`. Los valores predeterminados opcionales solo rellenan entradas omitidas; nunca reemplazan un valor registrado incompatible. Un `TypeError` lanzado después de entrar correctamente sigue siendo un fallo de aplicación.

El worker anuncia `workflow_entry_arguments_validation` automáticamente. Con el soporte correspondiente de Server, la tarea rechazada queda bloqueada para replay y el original permanece no terminal. Un runtime anterior puede reintentar la tarea fallida, por lo que actualizar solo el SDK no establece el contrato completo de recuperación.

Inspeccione el original con `Client::describeWorkflow($workflowId, $runId)` y el endpoint de depuración de la ejecución seleccionada. Restaure código compatible antes de llamar a `Client::repairWorkflow($workflowId, $runId)` y compruebe que esa misma ejecución continúa sin cambiar la entrada, el historial, la identidad de enrutamiento ni los plazos. No capture este fallo dentro del cuerpo del workflow ni repare repetidamente código incompatible. Consulte el [procedimiento de recuperación de servicio](../failures-and-recovery.md#service-entry-recovery) y el [enrutamiento de definiciones](./worker-compatibility-routing.md#definition-fingerprint-evolution).

## Puentes para Laravel y Symfony {#laravel-and-symfony-bridges}

El mismo paquete incluye puentes oficiales de
[modo servicio para Laravel](https://github.com/durable-workflow/sdk-php#laravel-service-mode)
y [modo servicio para Symfony](https://github.com/durable-workflow/sdk-php#symfony-service-mode).

Desde el SDK PHP 3.51.0, el puente Laravel lee las
[variables de entorno compartidas por todos los SDK](./sdk-environment.md) para la
URL del Server, las credenciales, el namespace y la cola de tareas.

Para trasladar una aplicación Laravel existente desde Workflow v1 o desde la
biblioteca integrada a este puente, incluidos drenaje y reversión, sigue
[Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/).

### Registrar los handlers del puente de Laravel {#laravel-bridge-handlers}

El worker de Laravel en modo servicio solo atiende las clases listadas en `handlers` de
`config/durable-workflow.php`. Resuelve cada clase listada desde el contenedor y registra sus
métodos `#[Workflow]` y `#[Activity]`. No busca clases con atributos en la aplicación, así que
una clase que no esté en la lista nunca se atiende, y el worker no avisa de ello. Añade cada
nueva clase de workflow o de actividad a la lista en el mismo cambio:

```php
// config/durable-workflow.php
'handlers' => [
    App\Workflows\OrderWorkflow::class,
    App\Activities\OrderActivities::class,
],
```

Cuando `php artisan durable-workflow:worker` se ha registrado en el Server, muestra los tipos
de workflow y de actividad que atiende:

```text
Registered and polling: runtime=localhost:8080 namespace=default queue=php-workers workflows=[orders.process] activities=[orders.charge, orders.refund] credential_role=worker.
```

Comprueba que cada tipo que necesita el despliegue aparezca en `workflows=[...]` o
`activities=[...]`, incluidas las actividades que llaman los workflows de Rust o Python. El
worker también registra los mismos valores en el log como `worker.registered_and_polling`, con
`workflow_types` y `activity_types` en el contexto, para que una comprobación de despliegue
pueda leerlos del log. Con una lista `handlers` vacía, el worker no arranca.
[Opciones de actividad entre SDKs](./activity-options.md) relaciona las opciones que los
workflows de PHP, Python y Rust pasan a la misma actividad.

## Interceptores de worker {#worker-interceptors}

Los interceptores de worker están disponibles a partir del SDK de PHP 3.32.0. Pasa `interceptors` ordenados a `Worker::create()` (o al constructor
de `Worker`) para añadir una sola vez registros de auditoría, etiquetas de
métricas, contexto de tenant o trazas alrededor de cada tarea, en lugar de
hacerlo en cada manejador. Cada interceptor implementa
`DurableWorkflow\Worker\Interceptor\WorkerInterceptor`; extiende
`PassthroughWorkerInterceptor` para implementar solo los hooks que necesites. La
forma de los hooks coincide con la de los interceptores de los SDK de
[Python](./python.md#worker-interceptors) y
[Rust](./rust.md#worker-interceptors).

Este interceptor de auditoría registra el resultado de cada tarea de workflow y
cada intento de actividad:

```php
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Interceptor\ActivityInterceptorContext;
use DurableWorkflow\Worker\Interceptor\PassthroughWorkerInterceptor;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskInterceptorContext;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskOutcome;
use Psr\Log\LoggerInterface;

final class AuditInterceptor extends PassthroughWorkerInterceptor
{
    public function __construct(private readonly LoggerInterface $audit)
    {
    }

    public function executeWorkflowTask(WorkflowTaskInterceptorContext $context, callable $next): WorkflowTaskOutcome
    {
        $outcome = $next($context);
        $this->audit->info('workflow task', [
            'workflow_id' => $context->workflowId,
            'workflow_type' => $context->workflowType,
            'attempt' => $context->workflowTaskAttempt,
            'replayed_history' => $context->replaying,
            'commands' => $outcome->commandTypes(),
        ]);

        return $outcome;
    }

    public function executeActivity(ActivityInterceptorContext $context, callable $next): mixed
    {
        $this->audit->info('activity started', [
            'activity_type' => $context->activityType,
            'attempt' => $context->attemptNumber,
            'workflow_id' => $context->workflowId,
        ]);
        try {
            return $next($context);
        } finally {
            $this->audit->info('activity finished', ['activity_type' => $context->activityType]);
        }
    }
}

$worker = Worker::create($client, 'orders', container: $container,
    interceptors: [AuditInterceptor::class]);
```

| Hook | Contexto | Devuelve `$next` |
| --- | --- | --- |
| `executeWorkflowTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `workflowId`, `runId`, `workflowTaskAttempt`, `historyLength`, `replaying` (también `replayState()`), `updateId`, `observabilitySupported` | `WorkflowTaskOutcome` con una copia de los comandos |
| `executeActivity($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `activityType`, `arguments`, `attemptNumber`, `taskId`, `activityAttemptId`, `workflowId`, `runId`, `local`, `activityContext`, `observabilitySupported` | el resultado de la actividad |
| `executeQueryTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `queryName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | el resultado de la consulta |
| `executeUpdateValidation($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `updateName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | `UpdateValidationOutcome` con `approved`, `reason`, `message`, `failureType`, `validationErrors` |

Los interceptores se ejecutan en el orden en que los enumeras. El primer
interceptor es el envoltorio más externo: se ejecuta el primero antes de la
tarea y el último después de ella. Cada hook llama a `$next($context)` para
continuar la cadena. Cuando las trazas están configuradas, los spans integrados
del worker siguen siendo los más externos, de modo que los interceptores se
ejecutan dentro del span activo de la tarea.

Los interceptores de tareas de workflow no pueden romper el determinismo:

- `executeWorkflowTask` envuelve el código del workflow que produce los comandos
  de una tarea de workflow, una vez por intento de tarea. `replaying` es `true`
  cuando tareas de workflow anteriores ya registraron comandos, por lo que el
  código del workflow volvió a ejecutar primero ese prefijo confirmado. El
  resultado contiene solo los comandos que añade esta tarea; los comandos
  reproducidos nunca se vuelven a enviar.
- `replayState()` informa lo mismo como el `WorkflowReplayState` que usa
  `WorkflowContext::replayState()`: `Replaying` o `Executing`.
- Un intento reintentado (`workflowTaskAttempt > 1`) puede repetir un resultado
  cuya tarea falló, así que haz que las escrituras de auditoría externas sean
  idempotentes.
- Las tareas de actualización (con `updateId` definido) ejecutan el manejador de
  la actualización sobre el estado confirmado sin volver a ejecutar el cuerpo del
  workflow; en ellas, `replaying` solo indica que existen comandos anteriores.
- El worker envía exactamente los comandos que produjo el código del workflow. El
  resultado es una copia; devolver un resultado distinto, o pasar un contexto
  distinto a `$next`, no cambia nada.
- Un fallo del código del workflow llega al worker sin cambios, aunque un
  interceptor lo capture y devuelva normalmente.
- Una excepción lanzada por un interceptor hace fallar la tarea de workflow. No
  se registra nada y el Server reintenta la tarea. Omitir `$next`, o llamarlo más
  de una vez, hace fallar la tarea con `WorkflowTaskInterceptorViolation`.

Los interceptores de validación de actualizaciones (`executeUpdateValidation()`)
envuelven la ejecución del validador de una actualización antes de que el Server
la acepte. Ven la decisión como un `UpdateValidationOutcome` de solo lectura y
no pueden cambiar la decisión, los argumentos de la actualización ni el
historial que lee el validador: el validador siempre se ejecuta en modo de solo
lectura en su propia Fiber con la copia de la tarea que tiene el worker, y el
worker responde con la decisión del propio validador. Una excepción del
interceptor, u omitir `$next` o llamarlo más de una vez
(`UpdateValidationInterceptorViolation`), responde a la tarea con
`update_validation_worker_failed`, de modo que la actualización no se acepta y
quien llama puede reintentarla.

Los interceptores de actividades y consultas pueden cambiar los argumentos con
`$context->withArguments(...)` y pueden cambiar el valor devuelto, porque los
resultados de actividad se registran una sola vez y las consultas no registran
nada. Las excepciones de actividad atraviesan todos los interceptores salvo que
alguno las maneje. Los interceptores de actividades envuelven actividades
remotas y locales; `local` permite distinguirlas. Con la cancelación
cooperativa, los callbacks de actividades remotas, locales cooperativas y
locales preparadas, junto con sus interceptores, se ejecutan en el proceso hijo
de la actividad, por lo que los cambios en memoria realizados allí no llegan al
proceso del worker.

### Configuración del contenedor y del framework {#worker-interceptor-configuration}

Pasa instancias o nombres de clase de interceptores. Los nombres de clase se
resuelven desde el contenedor PSR-11 pasado al worker, del mismo modo que los
manejadores con atributos. Sin contenedor, un nombre de clase no debe tener
argumentos de constructor obligatorios.

En el modo servicio de Laravel y Symfony, enumera las clases de interceptores en
`worker.interceptors`. Se resuelven desde el contenedor del framework en ese
orden:

```php
// config/durable-workflow.php
'worker' => [
    'interceptors' => [App\Durable\AuditInterceptor::class],
],
```

```yaml
# config/packages/durable_workflow.yaml
durable_workflow:
  worker:
    interceptors:
      - App\Durable\AuditInterceptor
```

La [referencia del SDK de PHP](https://github.com/durable-workflow/sdk-php/blob/main/docs/sdk-reference.md#worker-interceptors)
contiene el contrato completo de los interceptores.

## Resultados de consulta con valores binarios {#query-binary-results}

PHP SDK 3.18.2 corrige la finalización de consultas para resultados Avro válidos con bytes `AvroBinaryValue` anidados. `result_envelope` sigue siendo la representación autoritativa. El SDK omite únicamente la proyección simple opcional `result` cuando no se puede codificar en JSON; los resultados habituales compatibles con JSON conservan esa proyección.

Los [controles instalados de PHP 3.18.2 publicado / Server nativo 3.9.1](https://github.com/durable-workflow/sdk-php/pull/415#issuecomment-6858062312) (PHP 8.3.36, linux/amd64, SQLite) verifican un recorrido real del Worker con bytes binarios anidados, JSON habitual, cero con signo y `null`, además de completar el workflow y dar de baja el Worker de forma ordenada. Es una corrección compatible de consultas; no añade una capacidad ni establece soporte completo de claves de solicitud o limpieza por timeout. Consulte la [guía PHP de consultas](https://php.durable-workflow.com/build/messages/#register-a-read-only-query).

## Leer una actualización aceptada más tarde {#read-an-update-outcome}

El PHP SDK %%artifact.publishedPhpSdkVersion%% seleccionado permite leer una actualización retenida por su ID estable sin admitirla de nuevo. `Client::updateOutcome($workflowId, $updateId)` usa por defecto `waitFor: 'completed'`: el trabajo pendiente lanza `UpdateStillPending`; un resultado completado puede ser legítimamente `null`. `updateOutcomeReceipt()` usa por defecto `waitFor: 'accepted'` y devuelve el recibo del Server para inspeccionar `update_status` y `wait_timed_out` por separado del resultado completado.

Estas lecturas GET requieren la capacidad `update_outcome_reads` (Server nativo 3.6.0 y posteriores). Sin ella, el SDK lanza `LogicException` y no reenvía la actualización. Una excepción pendiente del `updateWorkflow()` inicial conserva el ID de solicitud del llamador. Una lectura GET pendiente conserva `updateId`, pero la clave de solicitud original puede faltar: `$pending->requestId` es entonces `''`, que significa desconocida. Siga leyendo con ese ID de actualización; nunca envíe una clave vacía, inferida o con hash interno como ID de solicitud original.

La [guía PHP publicada](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update) muestra el manejador y el recorrido del cliente. Los [controles con PHP 3.18.1 instalado / Server nativo 3.9.1](https://github.com/durable-workflow/sdk-php/pull/411#issuecomment-6855609359) verifican lecturas de pendiente a completado con null sin una segunda admisión, además del [manejo del tamaño de finalización](./server-config-reference.md#workflow-task-completion-size). Esta evidencia no establece aceptación completa de claves bajo el #216 compartido ni soporte nativo de limpieza por timeout.

### Fallos de entrada y reproducción de actualizaciones {#update-input-and-replay-failures}

A partir del SDK de PHP 3.44.0, un worker que no puede decodificar o vincular los argumentos de una actualización asignada informa de `update_argument_decode_failed` con texto fijo antes de llamar al manejador. La actualización falla y la ejecución continúa. Durante la reproducción, los argumentos ilegibles de una actualización confirmada hacen fallar la tarea del workflow con `payload_type_mismatch` y la secuencia del evento en el historial. Un worker compatible puede reanudar la misma ejecución. PHP lee las actualizaciones registradas con `updates()` sin volver a ejecutar sus manejadores.

Sin protección de payloads, Native Server rechaza al enviar la actualización los argumentos que no coinciden con el contrato del manejador de la ejecución y devuelve `invalid_update_arguments`. Ningún worker recibe esa actualización. Con protección de payloads, el worker comprueba los argumentos.

En Native Server 3.35.0, el recibo de la actualización fallida incluye un mensaje y un ID de fallo. El tipo de excepción solo aparece en el evento de historial `UpdateCompleted` sin protección. Con protección de payloads, Native registra `ProtectedUpdateFailed` y devuelve el mensaje genérico «Protected update execution failed.». [Server #1508](https://github.com/durable-workflow/server/issues/1508) sigue el trabajo para conservar el código fijo en los fallos protegidos.

## Actualizar a PHP SDK 3.12 a 3.14 {#upgrade-to-3-12-through-3-14}

PHP `^8.1`, los mínimos del puente Laravel, el protocolo de workers `1.20` y el plano de control `2` no cambian respecto a 3.11. Revise estos cambios de comportamiento antes de desplegar:

- **Actualizaciones que superan su espera.** Desde 3.13, cuando una espera `waitFor: 'completed'` termina antes de que la actualización acabe, `Client::updateWorkflow()` y `WorkflowHandle::update()` lanzan `UpdateStillPending`. Las versiones anteriores devolvían el recibo del Server como si fuera el resultado de la actualización. Para seguir esperando, vuelva a llamar a la actualización con `$pending->requestId`. Eso no aplica la actualización dos veces.
- **Registro de worker obsoleto.** Desde 3.13, `Worker::run()` vuelve a registrarse tras `stale_worker_registration` en lugar de detenerse. Las tareas que tenía el worker aislado se descartan sin completarse. El Server vuelve a ofrecer las tareas de workflow y da otro intento a una actividad si su [política de reintentos](./activity-options.md#default-attempts) lo permite. Cada recuperación registra `worker.reregistered` e incrementa `durable_workflow_worker_reregistrations`. Pase `stopOnStaleRegistration: true` para conservar el comportamiento anterior.
- **Backoff de actividades locales.** Desde 3.13, una actividad local con más reintentos que entradas en `backoff_seconds` repite el último retraso en lugar de reintentar de inmediato, como las actividades programadas por el Server.
- **Esperas de condición en grupos en el Server native.** El Server native todavía no acepta una espera de condición o de señal dentro de `all()` o `parallel()`. Desde 3.13.1, el worker hace fallar esa tarea de workflow con `grouped_condition_wait_unsupported` y sigue en ejecución, en lugar de terminar. Espere la condición fuera del grupo.

Novedades de estas versiones:

- **Sufijos de historial sticky (3.14).** Los workers anuncian `sticky_history_suffix`. En Server 3.5.0 o posterior, un worker que ya tiene el historial de una ejecución recibe solo los eventos posteriores a la secuencia que guardó en caché. Un sufijo que no continúa exactamente el historial en caché se descarta y se obtiene el historial completo. Los Servers anteriores siguen enviando el historial completo.
- **Origen del schedule (3.13).** `WorkflowContext::scheduleOrigin()` devuelve el id del schedule, la hora de ocurrencia y el número de disparo que iniciaron la ejecución, o `null` en un inicio normal. El valor es el mismo en el replay. Desde Server 3.5.0, una ejecución que continúa como nueva conserva su origen de schedule.
- **Continuaciones de actividad (3.12).** Pase `enableActivityContinuation: true` al constructor de `Worker` para enviar los siguientes comandos del workflow junto con un resultado de actividad correcto cuando el Server anuncia `activity_workflow_continuation` (Server native 3.4.0 o posterior). El valor predeterminado es `false`. Activarlo cuesta actualmente rendimiento: en nuestro benchmark bajo carga, los workflows fueron un 24–49% más lentos con la opción activada y usaron el doble de transacciones de base de datos ([medición](https://github.com/durable-workflow/server/issues/1078)). Use 3.12.1 o posterior si lo activa, y vacíe o desactive esos workers antes de bajar de versión el Server o añadir nodos de Server anteriores. Desde PHP SDK 3.38.0, si se omite la opción se usa la versión 2 de las continuaciones de actividad cuando el Server la negocia y, si no, se mantiene la finalización ordinaria. Pase `false` para desactivarla ([guía de workers](https://github.com/durable-workflow/sdk-php/blob/main/docs/portal/build/workers.md#activity-continuations)).

Consulte el [registro de cambios de 3.14.0](https://github.com/durable-workflow/sdk-php/blob/3.14.0/CHANGELOG.md) para ver la lista completa.

## Actualizar al SDK PHP 3.10 y 3.11 {#upgrade-to-3-10-and-3-11}

Lee la [guía de actualización del SDK PHP](https://github.com/durable-workflow/sdk-php/blob/3.11.0/docs/portal/operate/upgrading.md)
antes de desplegar. Actualiza a la vez todos los workers que puedan recibir
trabajo de una cola de tareas, incluidos los grupos en espera y de autoescalado.

- **Puente Laravel.** Desde 3.10, el puente Laravel de modo servicio sigue a
  Workflow 2.21: PHP `^8.2` y Laravel con parches `^12.69.0|^13.30.0`. Laravel
  10 y 11 dejan de ser compatibles. El proveedor rechaza versiones del
  framework y de PHP no compatibles o desconocidas antes de registrar nada. El
  SDK básico mantiene PHP `^8.1` y la compatibilidad con Symfony 6.4/7/8.
- **Huellas de condición.** Desde 3.10, las nuevas esperas de condición
  registran huellas de predicado v2 (`dwphp2:sha256:`). Los workers anteriores
  las rechazan, por lo que revertir los workers a una versión anterior a 3.10
  cuando ya existen esperas v2 puede hacer fallar el replay. Detén o drena los
  workers anteriores antes de que arranquen los de reemplazo, despliega el
  código PHP de forma atómica y reinicia todos los workers de larga duración,
  incluidos los que usan OPcache. Los workers que reproducen esperas v2
  necesitan el tokenizer de PHP. Las esperas v1 existentes siguen exigiendo una
  coincidencia exacta de la línea de código fuente.
- **Credenciales estáticas.** Desde 3.10, las credenciales estáticas se validan
  tal como se proporcionan. El UTF-8 mal formado, los espacios en blanco Unicode
  en cualquiera de los extremos y los caracteres de control incrustados ahora
  fallan en lugar de recortarse o ignorarse. Revisa los valores compartidos, de
  cliente, de worker y de traspaso entre procesos del framework antes de
  actualizar.
- **Plazos por ocurrencia.** En 3.11, una nueva espera de condición de nivel
  superior conserva su primer plazo tras los despertares falsos cuando el
  Server anuncia `condition_wait_occurrence_deadline` (Server nativo 3.3.0 o
  posterior). Sin esa capacidad, los workers envían los mismos comandos que
  antes. Las esperas de condición agrupadas todavía no la activan. Con un
  Server anterior, actualiza a 3.11 todos los workers de la cola antes de
  actualizar el Server. Con un Server que ya anuncia la capacidad, drena o
  detén todos los workers anteriores antes de que cualquier worker 3.11 consuma
  la cola. Una vez que exista una espera anclada, no reviertas los workers de
  esa cola a una versión anterior a 3.11.

El SDK PHP 3.10 también añade `WorkflowContext::startChildWorkflow()`, que
devuelve un `ChildWorkflowHandle` una vez confirmado el inicio del hijo y
necesita un runtime que anuncie `child_workflow_start_turn`. Otras novedades son
`ActivityContext::activityExecutionId`, declaraciones tipadas opcionales para
`upsertSearchAttributes()`, iteradores diferidos de listas e historial de
workflows y la opción de Worker `enableCompletionPipelining`, que de forma
predeterminada es `false`. Los sondeos transportados en la finalización solo se
usan cuando el runtime los anuncia. Consulta el
[registro de cambios de 3.11.0](https://github.com/durable-workflow/sdk-php/blob/3.11.0/CHANGELOG.md)
para ver la lista completa.

## Límites de protocolo y versiones {#protocol-and-release-boundary}

El SDK declara el intervalo de servidores admitidos, la versión de protocolo
de workers, la versión del plano de control y los códecs en los metadatos
Composer. El servidor también publica sus protocolos y códecs aceptados en
`GET /api/cluster/info`. Comprueba el descubrimiento del runtime al desplegar
en lugar de inferir compatibilidad de una versión de parche del servidor.

El SDK de PHP tiene versiones independientes del paquete Laravel. Mantén la
versión publicada exacta en los ejemplos ejecutables y revisa las notas de
publicación al actualizar. La compatibilidad depende del contrato declarado
del SDK, no de que coincidan los números de versión de paquetes.

## Referencias relacionadas {#related-references}

- [Server independiente](/docs/polyglot/server/)
- [Modos de despliegue](/docs/polyglot/deployment-modes/)
- [Protocolo de workers](/docs/polyglot/worker-protocol/)
- [Índice de capacidades](/docs/capabilities/)
- [Portal para desarrolladores PHP](https://php.durable-workflow.com/)
- [Referencia de API de PHP](https://php.durable-workflow.com/api/)
- [Contrato ejecutable de inicio rápido de PHP](https://php.durable-workflow.com/quickstart-contract.json)
- [Código del SDK de PHP](https://github.com/durable-workflow/sdk-php)

## Ejecuciones abiertas en una rama de versión {#workflow-version-usage}

El SDK de PHP 3.19.0 y posteriores ofrecen `Client::workflowVersionUsage($workflowType, $changeId, $minVersion, $state, $limit, $cursor)`. Devuelve una página tipada de ejecuciones abiertas: recuentos de ejecuciones legacy, current y unknown, el estado, la versión registrada y el motivo de unknown de cada ejecución, y un `nextCursor` opaco. Requiere un servidor que anuncie `capabilities.workflow_version_usage` (Server 3.12.0 o posterior). Los servidores antiguos lanzan `ServerCapabilityUnavailable` antes de enviar cualquier solicitud de uso. Úsalo para la [comprobación de uso de versiones](/docs/features/versioning/#check-version-usage) antes de retirar una rama de versión.

## Páginas de lista e historial de workflows {#workflow-list-and-history-pages}

Estas llamadas publicadas devuelven **una página**, no una lectura completa automática: `Client::listWorkflows(...)` / `Client::workflowHistory(...)`. Continúe con el token opaco devuelto manteniendo namespace, filtros y workflow/ejecución seleccionados; termine con token nulo/vacío y gestione los errores de página. Una página parcial no es un bundle de reproducción. Use la API de exportación de historial del SDK para reproducción sin servidor. El [cliente publicado PHP 3.2.0](https://github.com/durable-workflow/sdk-php/blob/3.2.0/src/Client.php) define los parámetros de página.

El SDK PHP 3.10.0 y posteriores también ofrecen `Client::iterateWorkflows()` y `Client::iterateWorkflowHistory()`. Leen de forma diferida un listado completo de workflows o el historial de una ejecución exacta, una página cada vez, conservando el cursor opaco, el namespace y los filtros. Los errores de páginas posteriores se propagan, y las continuaciones mal formadas o los ciclos de tokens se rechazan en lugar de truncar el resultado o entrar en bucle. Consulte el [cliente publicado PHP 3.11.0](https://github.com/durable-workflow/sdk-php/blob/3.11.0/src/Client.php).

Una observación instalada normalmente desde el registro con PHP SDK **3.18.2** y Server nativo **3.8.0** devolvió 5 workflows filtrados en 3 páginas de lista de dos elementos y los 3 eventos de la ejecución original en 2 páginas de dos elementos. Comprobó la creación diferida y la primera entrega, la exclusión de un tipo ajeno y la baja del Worker. Consulta la [prueba instalada](https://github.com/durable-workflow/sdk-php/pull/425#issuecomment-6941089985) y la [guía del cliente PHP](https://php.durable-workflow.com/getting-started/client-setup/). Esta evidencia corresponde solo a su tupla indicada; no califica otra implementación ni otro runtime.

## Informes de error acotados {#bounded-failure-reports}

El SDK de PHP **3.5.0** incorporó informes de error salientes acotados. Los valores predeterminados son **62 KiB UTF-8 para el mensaje**, **128 KiB para la pila**, **64 KiB para los detalles y diagnósticos opcionales serializados en conjunto** y **1 MiB para el cuerpo completo codificado en JSON**. Los marcadores, el escape JSON, la identidad de la concesión y los demás comandos del lote cuentan para ese límite del cuerpo. Tiene prioridad cualquier límite de transporte configurado o declarado por el transporte que sea menor. Se conservan el tipo, la clase y el código del error, la política de reintentos y la identidad de la concesión.

`withFailureReportLimit()` devuelve un nuevo cliente con un presupuesto menor para la solicitud completa, de 1 a 1.048.576 bytes. Usa la instancia devuelta. También se aplica un límite inferior declarado por el transporte.

```php
<?php

use DurableWorkflow\Client;

$client = (new Client(
    baseUri: 'https://workflow.example.com',
    controlToken: 'operator-token',
    workerToken: 'worker-token',
))->withFailureReportLimit(512 * 1024);
```

Un marcador visible de truncamiento y los recuentos originales de bytes identifican los campos recortados. Los detalles Avro se conservan íntegros o se omiten por completo. Si una envoltura obligatoria no puede representarse, se lanza `DurableWorkflow\Exception\FailureReportRefused` antes del envío HTTP. Los errores locales se normalizan antes de que el código del workflow los observe, por lo que la primera ejecución y la reproducción en frío ven el mensaje persistido. Un mensaje local ya observado permanece inmutable durante el ajuste final del lote.

## Causas de fallos de actividad {#activity-failure-causes}

PHP SDK **3.53.0** y posteriores pueden informar por qué falló una actividad con una cadena de causas portables. Encadena excepciones `FailureCause` bajo la `ActivityFailure` mediante `previous`, primero la causa inmediata:

```php
use DurableWorkflow\Exception\ActivityFailure;
use DurableWorkflow\Exception\FailureCause;

throw new ActivityFailure('ledger.limit_exceeded', 'The ledger limit was exceeded', 7,
    previous: new FailureCause('ledger.storage_busy', 'Storage busy.',
        new FailureCause('ledger.connection_reset', 'Connection reset.')));
```

El código de workflow las lee con `ActivityFailed::causes()`, que devuelve objetos `ActivityFailureCause` con `failureType` y `message`:

```php
use DurableWorkflow\Exception\ActivityFailed;

$reasons = [];
try {
    $context->activity('ledger.post', [$entry]);
} catch (ActivityFailed $failure) {
    foreach ($failure->causes() as $cause) {
        $reasons[] = $cause->failureType.': '.$cause->message;
    }
}
```

El Worker envía causas solo cuando el Server anuncia la capacidad `activity_failure_cause_chain`, que requiere el Server nativo 3.54.0 o posterior con `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Con protección de payloads no envía ninguna. La lista termina en el primer eslabón que no es una `FailureCause` y en la primera causa que no cabe en los límites anunciados. Las cadenas nunca se recortan ni se truncan. Si el Server rechaza la lista, el Worker registra `worker.activity_failure_causes_refused` e informa el mismo fallo una vez más sin causas. Las causas nunca cambian el tipo informado, los detalles ni la decisión de reintento.

Los workers de workflow registran `activity_failure_cause_chain_reader`. Actualízalos antes de activar el ajuste del Server. Una ejecución que guarda causas solo se exporta como sobre portable: `Client::exportPortableWorkflowHistory($workflowId, $runId)` lo solicita y lo verifica, y `Replayer::replayPortableHistory()` lo reproduce. Consulta el orden de despliegue en [Cadenas de causas de fallos de actividad](../failures-and-recovery.md#activity-failure-cause-chains).
