---
sidebar_position: 20
---

# Programaciones {#schedules}

:::caution Biblioteca Laravel integrada

Esta página documenta la biblioteca Laravel integrada (`durable-workflow/workflow`), que está congelada: recibe correcciones de seguridad, pero no funciones nuevas. Los proyectos nuevos usan el modo servicio; consulta [Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/).

:::

Las programaciones inician ejecuciones recurrentes mediante expresiones cron. Cada una es una entidad duradera con nombre que el motor evalúa en cada tick para decidir si debe activar otra ejecución.

## Crear una programación {#creating-a-schedule}

Usa `ScheduleManager::create()` para definirla:

```php
use Workflow\V2\Enums\ScheduleOverlapPolicy;
use Workflow\V2\Support\ScheduleManager;

$schedule = ScheduleManager::create(
    scheduleId: 'daily-invoice-sync',
    workflowClass: InvoiceSyncWorkflow::class,
    cronExpression: '0 2 * * *',
    arguments: ['nightly'],
    timezone: 'America/New_York',
    overlapPolicy: ScheduleOverlapPolicy::Skip,
    labels: ['team' => 'billing'],
    memo: ['origin' => 'scheduled'],
    searchAttributes: ['tenant_id' => '42'],
    notes: 'Runs every night at 2 AM ET.',
    executionTimeoutSeconds: 120,
    runTimeoutSeconds: 60,
);
```

`scheduleId` es un identificador único elegido por el usuario. Una ejecución iniciada para una ocurrencia de la programación recibe un ID determinista de instancia derivado del namespace, del ID de la programación y del momento de la ocurrencia. Consulta [IDs de ejecución](#run-ids).

### Parámetros {#parameters}

| Parámetro | Tipo | Predeterminado | Descripción |
|---|---|---|---|
| `scheduleId` | `string` | obligatorio | Identificador único de la programación |
| `workflowClass` | `string` | obligatorio | Clase de workflow que se iniciará |
| `cronExpression` | `string` | obligatorio | Expresión cron estándar de 5 campos |
| `arguments` | `array` | `[]` | Argumentos para `handle()` |
| `timezone` | `string` | `'UTC'` | Zona horaria para evaluar cron |
| `overlapPolicy` | `ScheduleOverlapPolicy` | `Skip` | Qué hacer si la ejecución anterior sigue activa |
| `labels` | `array` | `[]` | Etiquetas de visibilidad para cada ejecución activada |
| `memo` | `array` | `[]` | Campos memo para cada ejecución activada |
| `searchAttributes` | `array` | `[]` | Atributos de búsqueda para cada ejecución activada |
| `jitterSeconds` | `int` | `0` | Demora aleatoria máxima en segundos añadida a cada activación para mitigar picos simultáneos |
| `maxRuns` | `int\|null` | `null` | Máximo de ejecuciones antes de eliminar automáticamente la programación |
| `connection` | `string\|null` | `null` | Conexión de cola de las ejecuciones, que sustituye la predeterminada de la clase |
| `queue` | `string\|null` | `null` | Cola de las ejecuciones, que sustituye la predeterminada de la clase |
| `notes` | `string\|null` | `null` | Notas libres del operador |
| `namespace` | `string\|null` | `null` | Espacio de nombres, por defecto `workflows.v2.namespace` configurado o `'default'` |
| `executionTimeoutSeconds` | `int\|null` | `null` | Plazo de cada ejecución lógica del workflow, incluidos reintentos y continuación como nueva ejecución |
| `runTimeoutSeconds` | `int\|null` | `null` | Plazo de cada ejecución individual, reiniciado al continuar como nueva |

### Zonas horarias y cambios de hora {#time-zones-and-daylight-saving-time}

Las expresiones cron seleccionan horas locales en la `timezone` de la
programación. Los cambios de hora siguen estas reglas:

- Si el campo de horas selecciona menos de las 24 horas, una hora local
  repetida se ejecuta una sola vez, en su primera aparición. En Nueva York,
  `30 1 * * *` se ejecuta a la 01:30 EDT el día del cambio al horario de invierno.
- Una hora local que se omite al adelantar el reloj se ejecuta una vez,
  desplazada por la duración del salto. En Nueva York, `30 2 * * *` se ejecuta
  a las 03:30 ese día.
- Un campo de horas que selecciona las 24 horas, como `*`, `*/1` o `0-23`,
  mantiene los intervalos de tiempo real durante la hora repetida. Por ejemplo,
  `*/15 * * * *` sigue ejecutándose cada 15 minutos reales durante ambas
  apariciones de la hora repetida en Nueva York.

Use `timezone: 'UTC'` para evitar los cambios de hora locales. Use una
especificación de intervalo cuando importe más una duración fija entre
ejecuciones que la hora local.

### Tiempos de espera del workflow {#workflow-timeouts}

El plazo global cubre una ejecución lógica entre reintentos y continuaciones. El plazo por ejecución limita cada generación y se reinicia al continuar como nueva. Ninguna ejecución puede superar el presupuesto global restante. Cada ocurrencia programada inicia un presupuesto nuevo, medido desde el inicio real del workflow, no desde la hora programada.

Ambas opciones aceptan enteros positivos de segundos o `null`. Si se omiten o son `null`, no fijan el límite correspondiente. Las activaciones manuales, ticks automáticos, inicios almacenados en búfer y recuperaciones históricas aplican los límites guardados mediante el iniciador PHP predeterminado.

En `createFromSpec()`, coloca los límites en la acción:

```php
$schedule = ScheduleManager::createFromSpec(
    scheduleId: 'hourly-invoice-sync',
    spec: ['intervals' => [['every' => 'PT1H']]],
    action: [
        'workflow_class' => InvoiceSyncWorkflow::class,
        'input' => ['hourly'],
        'execution_timeout_seconds' => 120,
        'run_timeout_seconds' => 60,
    ],
);
```

La creación y actualización de acciones validan los plazos PHP con las mismas reglas de `StartOptions` que los inicios directos. No hace falta un iniciador personalizado.

Cambia los límites de futuros inicios actualizando la acción:

```php
$schedule = ScheduleManager::update($schedule, action: [
    ...$schedule->action,
    'execution_timeout_seconds' => 240,
    'run_timeout_seconds' => 90,
]);
```

Se sustituye la acción completa: conserva su clase y entrada como se muestra. Las ejecuciones ya iniciadas mantienen sus plazos originales. Asigna `null` para eliminar un límite en los siguientes inicios.

## Programación avanzada {#advanced-scheduling}

Estas secciones cubren lo necesario cuando cron básico no basta: intervalos fijos, combinación de cron e intervalos y políticas de solapamiento. Puedes omitirlas si no las necesitas.

### Programaciones por intervalo {#interval-based-schedules}

Además de cron, se admiten intervalos con duraciones ISO 8601. Usa `ScheduleManager::createFromSpec()` para controlar toda la especificación:

```php
use Workflow\V2\Support\ScheduleManager;

$schedule = ScheduleManager::createFromSpec(
    scheduleId: 'health-check-30m',
    spec: [
        'intervals' => [
            ['every' => 'PT30M'],
        ],
    ],
    action: [
        'workflow_type' => 'health-check',
        'workflow_class' => HealthCheckWorkflow::class,
        'input' => ['region' => 'us-east-1'],
    ],
);
```

### Campos de especificación de intervalos {#interval-spec-fields}

| Campo | Tipo | Descripción |
|---|---|---|
| `every` | `string` | Duración ISO 8601, por ejemplo `PT30M` (30 minutos), `PT1H` (1 hora), `P1D` (1 día) |
| `offset` | `string\|null` | Desplazamiento de fase en duración ISO 8601; mueve el punto de alineación del intervalo |

El desplazamiento controla en qué punto del ciclo se activa. Un intervalo horario con 5 minutos de desplazamiento se activa a `:05`, `:05+1h`, etc.:

```php
$schedule = ScheduleManager::createFromSpec(
    scheduleId: 'offset-hourly',
    spec: [
        'intervals' => [
            ['every' => 'PT1H', 'offset' => 'PT5M'],
        ],
    ],
    action: [
        'workflow_type' => 'sync-workflow',
        'workflow_class' => SyncWorkflow::class,
        'input' => [],
    ],
);
```

### Combinar cron e intervalos {#mixed-cron-and-interval-specs}

Una programación puede combinar ambos. El motor evalúa todas las especificaciones y usa la próxima hora más temprana:

```php
$schedule = ScheduleManager::createFromSpec(
    scheduleId: 'mixed-schedule',
    spec: [
        'cron_expressions' => ['0 12 * * *'],  // noon daily
        'intervals' => [['every' => 'PT6H']],  // every 6 hours
        'timezone' => 'America/Chicago',
    ],
    action: [
        'workflow_type' => 'report-workflow',
        'workflow_class' => ReportWorkflow::class,
        'input' => [],
    ],
);
```

`createFromSpec` acepta los mismos parámetros de ciclo de vida que `create()` (`overlapPolicy`, `jitterSeconds`, `maxRuns`, `connection`, `queue`, `namespace`, etc.) como argumentos con nombre separados.

## Políticas de solapamiento {#overlap-policies}

Si la ejecución anterior sigue activa al dispararse la programación, la política decide qué hacer:

| Política | Comportamiento |
|---|---|
| `Skip` | No iniciar otra ejecución (predeterminada) |
| `BufferOne` | Guardar una activación pendiente y omitir las siguientes hasta vaciar el búfer. En el próximo `tick()` tras completarse la activa, se dispara automáticamente la pendiente. |
| `BufferAll` | Guardar todas las activaciones pendientes sin límite; se vacían secuencialmente al terminar las ejecuciones anteriores. |
| `AllowAll` | Iniciar otra ejecución con independencia del estado de la anterior |
| `CancelOther` | Cancelar la anterior e iniciar la nueva |
| `TerminateOther` | Terminar la anterior e iniciar la nueva |

## Gestionar programaciones {#managing-schedules}

### Pausar y reanudar {#pause-and-resume}

```php
ScheduleManager::pause($schedule);

// The schedule will not trigger while paused.

ScheduleManager::resume($schedule);
// next_fire_at is recalculated from now.
```

### Actualizar {#update}

```php
ScheduleManager::update(
    $schedule,
    cronExpression: '30 3 * * *',
    timezone: 'America/Chicago',
    overlapPolicy: ScheduleOverlapPolicy::AllowAll,
    notes: 'Moved to 3:30 AM CT.',
);
```

Solo un cambio en la especificación (expresiones cron, intervalos o zona horaria) o en el jitter recalcula `next_fire_at`. Las demás actualizaciones lo conservan, así que no pueden saltarse una activación pendiente. El evento `ScheduleUpdated` lista en `changed_fields` solo los campos cuyo valor guardado cambió.

Una actualización que no cambia nada no registra ningún evento y conserva `next_fire_at`, incluido su jitter. En un programa recién cargado, `wasChanged()` del modelo devuelto es `false`.

Cambiar la acción (tipo de workflow, argumentos, enrutamiento de cola o timeouts) descarta las activaciones en búfer bajo `BufferOne` o `BufferAll`, porque se capturaron para la acción anterior. Cada activación descartada se registra como un evento `ScheduleTriggerSkipped` con el motivo `action_changed` y su `occurrence_time`.

### Eliminar {#delete}

```php
ScheduleManager::delete($schedule);
```

La eliminación es lógica: la fila permanece con estado `deleted` y marca `deleted_at`. Ya no puede pausarse, reanudarse, actualizarse ni activarse. Su id sigue ocupado. Consulta [Aplicar desde la configuración](#apply-from-configuration).

### Aplicar desde la configuración {#apply-from-configuration}

Las herramientas de despliegue pueden aplicar las mismas definiciones de programas en cada despliegue. Crea cada programa y actualízalo cuando su id ya esté ocupado:

```php
use Workflow\V2\Exceptions\ScheduleAlreadyExistsException;
use Workflow\V2\Support\ScheduleManager;

try {
    ScheduleManager::create(
        scheduleId: 'daily-invoice-sync',
        workflowClass: InvoiceSyncWorkflow::class,
        cronExpression: '0 2 * * *',
        timezone: 'America/New_York',
    );
} catch (ScheduleAlreadyExistsException $e) {
    if ($e->existingStatus === 'deleted') {
        throw $e; // The id belonged to a deleted schedule. Pick a new id.
    }

    ScheduleManager::update(
        ScheduleManager::findByScheduleId($e->scheduleId, $e->namespace),
        cronExpression: '0 2 * * *',
        timezone: 'America/New_York',
    );
}
```

Volver a aplicar una definición sin cambios no registra nada, así que es seguro ejecutarlo en cada despliegue.

Los ids de programa no se pueden reutilizar. Un programa eliminado, incluido uno eliminado al agotar `max_runs`, conserva su id. Crear un programa con ese id lanza `ScheduleAlreadyExistsException` con `existingStatus` `deleted`. Usa un id nuevo.

El Server nativo aplica la misma regla de ids: crear un programa con un id ocupado devuelve `409 schedule_already_exists`. Desde el Server nativo 3.6.0, volver a aplicar un programa sin cambios tampoco hace nada: no registra ningún evento `ScheduleUpdated` y conserva `next_fire_at`. El resultado de la respuesta sigue siendo `updated`. Las versiones del Server nativo anteriores a 3.6.0 registran `ScheduleUpdated` y recalculan `next_fire_at` en cada actualización, incluso sin cambios.

### Describir {#describe}

```php
$description = ScheduleManager::describe($schedule);

$description->scheduleId;      // 'daily-invoice-sync'
$description->namespace;       // 'default'
$description->status;          // ScheduleStatus::Active
$description->spec;            // ['cron_expressions' => ['0 2 * * *'], 'timezone' => 'America/New_York']
$description->overlapPolicy;   // ScheduleOverlapPolicy::Skip
$description->firesCount;      // 47
$description->nextFireAt;      // DateTimeInterface|null
$description->lastFiredAt;     // DateTimeInterface|null
$description->latestInstanceId; // 'schedule:daily-invoice-sync:...'
$description->jitterSeconds;   // 0
$description->note;            // 'Runs every night at 2 AM ET.'
$description->toArray();       // full array representation
```

### Buscar por ID de programación {#find-by-schedule-id}

```php
$schedule = ScheduleManager::findByScheduleId('daily-invoice-sync');
```

## Activar programaciones {#triggering-schedules}

### Activación manual {#manual-trigger}

```php
$instanceId = ScheduleManager::trigger($schedule);
```

Evalúa inmediatamente el solapamiento y, si se permite, inicia una ejecución. Devuelve su ID de instancia o `null` si se omitió.

### Tick: evaluar todas las programaciones vencidas {#tick-evaluate-all-due-schedules}

```php
$results = ScheduleManager::tick();

// Returns rows with schedule_id, instance_id, outcome, occurrence_time,
// last_fired_at, and next_fire_at when those fields apply.
```

`tick()` activa las programaciones vencidas, es decir, las programaciones activas cuyo `next_fire_at` ya ha pasado. Cada llamada inicia como máximo `$limit` de ellas (`tick(int $limit = 100)`), de la más antigua a la más reciente y repartidas en round-robin entre espacios de nombres. Las programaciones vencidas que superen el límite siguen vencidas para la siguiente llamada. `occurrence_time` es la hora vencida observada por el planificador. Tras cada activación, `next_fire_at` avanza desde el reloj actual a la siguiente ocurrencia cron o de intervalo.

### Política de activaciones perdidas {#missed-fire-policy}

La evaluación en vivo usa la semántica **activar una vez y después continuar**. Si el planificador está caído durante una o más horas nominales, el primer tick recuperado inicia un workflow para el `next_fire_at` atrasado, lo registra como `occurrence_time` y avanza desde el reloj actual. Las demás ocurrencias nominales transcurridas durante la caída se omiten.

La misma regla se aplica cuando el planificador está en marcha pero no da abasto. Una programación que sigue esperando una pasada cuando llega su siguiente hora nominal se activa una vez y omite las ocurrencias intermedias. Consulta [Tamaño de pasada y ráfagas](#pass-size-and-bursts).

Usa `backfill()` si deben ejecutarse todas las perdidas. Enumera explícitamente el intervalo solicitado y registra cada ocurrencia por separado.

### Comando Artisan {#artisan-command}

Ejecuta un tick desde la línea de comandos:

```bash
php artisan workflow:v2:schedule-tick
php artisan workflow:v2:schedule-tick --json
php artisan workflow:v2:schedule-tick --limit=500
```

Para evaluar continuamente, llama al comando desde el planificador de tareas de Laravel:

```php
// app/Console/Kernel.php
$schedule->command('workflow:v2:schedule-tick')->everyMinute();
```

### Tamaño de pasada y ráfagas {#pass-size-and-bursts}

Cada pasada de `workflow:v2:schedule-tick` inicia como máximo `limit` programaciones
vencidas y, por separado, vacía como máximo `limit` acciones en búfer. `limit` se
toma de la opción `--limit` o, en su defecto, de `workflows.v2.schedules.tick_limit`
(`DW_V2_SCHEDULE_TICK_LIMIT`), y por defecto vale 100. Un valor que no sea un
entero positivo hace que el comando falle sin evaluar ninguna programación; nunca
se sustituye por otro tamaño. El ajuste y la opción requieren Workflow 2.16.0 o
posterior.

Ambos lotes se reparten en round-robin entre espacios de nombres, empezando por
los elementos más antiguos, de modo que un espacio de nombres con mucha actividad no puede
retrasar a otro. Las programaciones vencidas que superen `limit` siguen vencidas y
las recoge la siguiente pasada. Cuando `N` programaciones vencen a la vez, no hay
ninguna más antigua vencida y todos los inicios tienen éxito, todas se activan en
`ceil(N / limit)` pasadas. Con la receta de cada minuto, la última se inicia hasta
`ceil(N / limit) - 1` minutos después de la primera. Configura `limit` igual o por
encima de la mayor ráfaga que esperes.

El límite se alarga cuando:

- falla un inicio: la ocurrencia sigue vencida y se reintenta en pasadas
  posteriores, por lo que una programación que falla continuamente sigue ocupando
  un hueco mientras sea la más antigua;
- se seleccionan primero programaciones que vencieron antes, o más programaciones
  que vencen antes de que se despeje la ráfaga;
- los ticks se ejecutan con retraso o se omiten.

Con una sobrecarga sostenida, una programación que espera más allá de su siguiente
hora nominal se activa una vez y omite las ocurrencias intermedias, como se
describe en [Política de activaciones perdidas](#missed-fire-policy). Usa
`backfill()` si esas ocurrencias deben ejecutarse.

Configura alertas sobre las métricas de operador `schedules.missed`,
`schedules.oldest_overdue_at` y `schedules.max_overdue_ms`, y sobre los
incrementos de `schedules.failures_total`.

:::note Actualizar una aplicación que publicó su configuración antes de 2.16.0

Laravel fusiona la configuración de un paquete con un archivo de configuración
publicado clave de primer nivel a clave de primer nivel. Una aplicación que publicó
`config/workflows.php` antes de 2.16.0 conserva su propio array `v2`, por lo que
`DW_V2_SCHEDULE_TICK_LIMIT` no se lee: el comando usa 100 y sigue aceptando
`--limit`. Para usar el ajuste, vuelve a publicar el archivo de configuración o
añade esta entrada al array `v2` de tu archivo publicado:

```php
'schedules' => [
    'tick_limit' => env('DW_V2_SCHEDULE_TICK_LIMIT', 100),
],
```

:::

### Server nativo {#native-server}

Server nativo 3.x evalúa las programaciones por sí mismo, así que no hay ningún
comando que ejecutar ni programar. Cada proceso de Server ejecuta un bucle de
mantenimiento: espera 250 ms, después vacía hasta 100 acciones en búfer e inicia
hasta 100 programaciones vencidas, ordenadas por `next_fire_at`, y vuelve a
esperar. El tamaño del lote es fijo; no hay ningún ajuste para él. Las pasadas de
programación se serializan entre los nodos de Server, por lo que añadir nodos no
aumenta el rendimiento. Una ráfaga de `N` programaciones vencidas se activa en
`ceil(N / 100)` pasadas, en orden de vencimiento.

Un inicio que Server rechaza se registra como fallo, y la programación pasa a su
siguiente ocurrencia, así que una programación que falla no conserva su hueco. Una
programación cuya especificación no puede evaluarse sigue vencida y se reintenta en
cada pasada. El comando `schedule:evaluate --limit` del Server PHP congelado no se
aplica a Server nativo.

## Máximo de ejecuciones {#max-runs}

Con `maxRuns`, se sigue `remaining_actions`. Tras la última activación permitida, se elimina lógicamente la programación de forma automática.

```php
$schedule = ScheduleManager::create(
    scheduleId: 'one-shot-retry',
    workflowClass: RetryWorkflow::class,
    cronExpression: '*/5 * * * *',
    maxRuns: 3,
);

// After 3 triggers, the schedule status becomes 'deleted'.
```

## Recuperación de ocurrencias pasadas {#backfill}

La recuperación histórica activa workflows para ocurrencias cron perdidas, por ejemplo tras una pausa, caída de despliegue o creación tardía:

```php
$results = ScheduleManager::backfill(
    $schedule,
    from: new DateTimeImmutable('2026-04-10 00:00:00'),
    to: new DateTimeImmutable('2026-04-14 00:00:00'),
);

// Returns: [['schedule_id' => '...', 'instance_id' => '...|null', 'cron_time' => '...'], ...]
```

Se activan secuencialmente. Se aplica la política de solapamiento con una excepción: **`BufferOne` y `BufferAll` se tratan como `AllowAll` durante la recuperación**. El búfer regula flujo en tiempo real y no tiene sentido al recuperar; deben iniciarse todas las ocurrencias, sin almacenarlas en un búfer que nunca se vaciará. También puedes sustituir explícitamente la política:

```php
$results = ScheduleManager::backfill(
    $schedule,
    from: new DateTimeImmutable('2026-04-10 00:00:00'),
    to: new DateTimeImmutable('2026-04-14 00:00:00'),
    overlapPolicyOverride: ScheduleOverlapPolicy::AllowAll,
);
```

Se respeta `maxRuns`: si se agotan las acciones a mitad de recuperación, se detiene y se elimina la programación automáticamente.

## IDs de ejecución {#run-ids}

Una ejecución iniciada para una ocurrencia de la programación, ya sea una activación programada, una recuperación o una acción en búfer, recibe un ID determinista de instancia de workflow:

```text
schedule.ns:{namespace hash}:{schedule ID length}:{schedule ID}:backfill:{occurrence}
```

- `{namespace hash}` son los primeros 32 caracteres hexadecimales del SHA-256 del namespace de la programación.
- `{schedule ID length}` es la longitud del ID de la programación en bytes.
- `{occurrence}` es el momento de la ocurrencia en segundos Unix. El sufijo dice `backfill` en todas las ocurrencias, no solo en las recuperaciones.
- Si el ID completo superara los 191 caracteres, o si el ID de la programación contiene un carácter fuera de `[A-Za-z0-9._:-]`, la parte `{schedule ID length}:{schedule ID}` se sustituye por `h:{SHA-256 del ID de la programación}` (64 caracteres hexadecimales).

Por ejemplo, la programación `nightly` del namespace `default` que se activa el 2026-11-18 a las 09:00 UTC inicia `schedule.ns:37a8eec1ce19687d132fe29051dca629:7:nightly:backfill:1794992400`.

El namespace forma parte del ID, así que programaciones con el mismo ID en namespaces distintos inician instancias separadas. Una ocurrencia cuya ejecución ya se inició no se vuelve a iniciar: la activación repetida se omite y se registra como `already_fired_occurrence`.

Dónde se aplica el formato:

- **Workflow embebido 2.15.15 y posteriores.** Un `trigger()` manual no tiene ocurrencia, así que su ID termina con el momento de la activación en milisegundos Unix en lugar de `backfill:{occurrence}`. Las ejecuciones iniciadas por versiones anteriores conservan sus IDs `schedule:{scheduleId}:{suffix}`.
- **Server nativo 3.13.0 y posteriores.** Las activaciones manuales no tienen ocurrencia y conservan los IDs generados por el servidor. Las ejecuciones iniciadas por versiones anteriores del Server conservan sus IDs generados.

## Leer la ocurrencia en el código del workflow {#reading-the-occurrence-in-workflow-code}

Una programación pasa los mismos argumentos a todas las ejecuciones, incluidas las de recuperación. Para saber qué ocurrencia representa una ejecución, llama a `$this->scheduleOrigin()` en el workflow. Devuelve un `Workflow\V2\Support\ScheduleOrigin`, o `null` para una ejecución que no inició ninguna programación. Está disponible a partir de Workflow embebido 2.30.0.

- `scheduleId` es el identificador de la programación.
- `occurrenceTime` es el momento que evaluó el planificador, como `DateTimeImmutable`. En un tick es la hora de activación con el jitter aplicado. En una recuperación es la ocurrencia pasada enumerada. Es `null` en un `trigger()` manual, que no tiene ocurrencia.
- `triggerNumber` indica qué activación de la programación fue esta, empezando por 1.

El valor procede del propio evento de historial `ScheduleTriggered` de la ejecución, que se confirma junto con el inicio de la ejecución. Está disponible desde la primera tarea de workflow y es el mismo en cada replay. No es la hora de inicio de la ejecución ni `Workflow::now()`, así que no se desplaza por el jitter, los retrasos del planificador ni los inicios almacenados en búfer.

Un informe diario que procesa el día anterior a su ocurrencia:

```php
use Workflow\V2\Workflow;

final class DailyReportWorkflow extends Workflow
{
    public function handle(): mixed
    {
        $windowEnd = $this->scheduleOrigin()?->occurrenceTime
            ?? throw new LogicException('Start this workflow from a schedule.');
        $windowStart = $windowEnd->modify('-1 day');

        return Workflow::activity(
            BuildReport::class,
            $windowStart->format(DATE_ATOM),
            $windowEnd->format(DATE_ATOM),
        );
    }
}
```

Con un cron `0 0 * * *` y jitter, un tick que se activa a las 00:00:12 UTC del 2026-11-18 cubre de 2026-11-17T00:00:12 a 2026-11-18T00:00:12. Una recuperación que abarca las ocurrencias de medianoche del 1, 2 y 3 de noviembre inicia tres ejecuciones cuyas ventanas terminan en esas medianoches, aunque las tres se inicien ahora.

Qué ejecuciones conservan el origen:

- **Continuar como nueva ejecución.** La sucesora pertenece a la misma ejecución programada. Registra el `ScheduleTriggered` de su predecesora justo después de iniciarse y lee el mismo origen. El Server nativo lo hace desde 3.5.0.
- **Reintentos y redrive.** Los reintentos de actividad ocurren dentro de la ejecución, así que ven el mismo origen. Una ejecución iniciada por una programación nunca se reintenta como una ejecución nueva, y el redrive de una ejecución fallida iniciada por una programación se rechaza con `unsupported_history`. Ninguna ejecución reintentada puede perder el origen.
- **Activaciones posteriores.** Cada activación, ya sea un tick o una recuperación, inicia su propia ejecución con su propio origen.

Las ejecuciones iniciadas antes de que existiera esta API ya tienen el evento, así que también leen su origen. Los historiales sin el evento leen `null`.

Los workers en modo de servicio leen el mismo valor desde su contexto de workflow. Úsalos con Server nativo 3.13.0 o posterior, que registra el evento `ScheduleTriggered` que leen.

- SDK de PHP 3.13.0 y posteriores: `WorkflowContext::scheduleOrigin()`.
- SDK de Python 2.19.0 y posteriores: `ctx.schedule_origin`.
- SDK de Rust 4.19.0 y posteriores: `ctx.schedule_origin()`.

## Enrutamiento por colas {#queue-routing}

Con `connection` o `queue` en la programación, los workflows usan esos valores en lugar de los predeterminados de la clase:

```php
$schedule = ScheduleManager::create(
    scheduleId: 'priority-sync',
    workflowClass: InvoiceSyncWorkflow::class,
    cronExpression: '0 * * * *',
    connection: 'redis',
    queue: 'high-priority',
);

// Every triggered run dispatches to redis/high-priority,
// regardless of InvoiceSyncWorkflow's default routing.
```

Precedencia: campos de programación → valores de clase de workflow → configuración global de colas.

## Variación aleatoria {#jitter}

Si varias programaciones comparten cron, se disparan a la vez y crean un pico de carga. `jitterSeconds` distribuye activaciones por una ventana aleatoria para suavizarlo.

```php
$schedule = ScheduleManager::create(
    scheduleId: 'hourly-report',
    workflowClass: ReportWorkflow::class,
    cronExpression: '0 * * * *',
    jitterSeconds: 300, // fire within 0–300 seconds after the top of the hour
);
```

Cada `next_fire_at` calculado se desplaza un valor aleatorio entre 0 y `jitterSeconds`, ambos incluidos. Se vuelve a sortear tras cada activación, reanudación o actualización que recalcule la siguiente hora.

Solo afecta a la hora de evaluación por tick guardada en la base de datos. La recuperación histórica siempre enumera horas cron canónicas sin variación para conservar los límites exactos.

Con `jitterSeconds = 0` (predeterminado) se desactiva y las horas coinciden exactamente con cron.

## Tipos de eventos de historial {#history-event-types}

El ciclo de vida se registra en dos flujos separados:

- **Linaje de la ejecución de workflow.** Al activar un workflow, se añade `ScheduleTriggered` a su historial (`workflow_history_events`) como vínculo verificable con la programación que lo inició.
- **Flujo de auditoría de la programación.** Cada transición queda en `workflow_schedule_history_events` con `sequence` creciente por programación. Este flujo determina «qué pasó con la programación»; el historial de ejecución determina «por qué se inició».

Ambos usan `HistoryEventType` y el registro de claves `HistoryEventPayloadContract`, manteniendo sincronizados nombres y formas de cargas.

### Evento de linaje en la ejecución iniciada {#run-lineage-event-on-the-started-workflow-run}

`ScheduleTriggered` se añade al historial de la ejecución activada con estas claves:

- `schedule_id`: identificador visible al usuario.
- `schedule_ulid`: clave primaria ULID interna.
- `cron_expression`, `timezone`, `overlap_policy`: expresión cron principal, zona IANA y política activas al dispararse.
- `trigger_number`: número de activación desde 1.
- `occurrence_time`: hora que evaluó el planificador. Los ticks registran el `next_fire_at` vencido y la recuperación la ocurrencia enumerada. Con variación aleatoria, el valor del tick incluye la hora desplazada guardada.

### Flujo de auditoría propio de la programación {#schedule-audit-stream-on-the-schedule-itself}

Cada transición se registra en su flujo propio. Las secuencias empiezan en `1` para `ScheduleCreated` y aumentan monótonamente por programación.

| Evento | Cuándo se registra | Claves de carga útil |
| --- | --- | --- |
| `ScheduleCreated` | Al crearla | `spec`, `action`, `overlap_policy`, `next_fire_at`, `command_context` |
| `SchedulePaused` | Al pausarla | `reason`, `paused_at`, `command_context` |
| `ScheduleResumed` | Al reanudarla | `next_fire_at`, `command_context` |
| `ScheduleUpdated` | Al cambiar cron, zona, especificación, acción o política | `changed_fields`, `spec`, `action`, `overlap_policy`, `next_fire_at`, `command_context` |
| `ScheduleTriggered` | Al iniciar una ejecución desde ella | `workflow_instance_id`, `workflow_run_id`, `outcome`, `effective_overlap_policy`, `trigger_number`, `occurrence_time`, `command_context` |
| `ScheduleTriggerSkipped` | Al omitir por solapamiento, estado no activable o acciones agotadas | `reason`, `skipped_trigger_count`, `last_skipped_at`, `occurrence_time`, `command_context` |
| `ScheduleDeleted` | Al eliminar lógicamente, explícitamente o por agotar `max_runs` (`reason: max_runs_exhausted`) | `reason`, `deleted_at`, `command_context` |

`command_context` contiene principal, id de solicitud, origen y motivo registrados por `ScheduleManager` cuando se pasa un `CommandContext`. Es opcional; sin contexto se omite la clave en lugar de guardar un valor vacío.

### Estabilidad del contrato de cargas útiles {#payload-contract-stability}

Las claves de ambas tablas se declaran en `Workflow\V2\Support\HistoryEventPayloadContract`, se comprueban en cada escritura y están fijadas mediante pruebas del paquete. Añadir una clave es un cambio de formato de transmisión y sigue las reglas de eventos del [contrato de compatibilidad de versiones](../compatibility.md).

### Retención {#retention}

En Laravel embebido, Workflow 2.29.0 y versiones posteriores conservan de forma predeterminada hasta
1.000 instantáneas de auditoría por programación. El primer evento, normalmente `ScheduleCreated`, y
los más recientes conservan sus números de secuencia originales. Para cambiar el límite, asigna un
entero de al menos 2 a `DW_V2_SCHEDULE_AUDIT_HISTORY_LIMIT` o
`workflows.v2.schedules.audit_history_limit`.

Cada nuevo evento de auditoría elimina hasta 100 instantáneas antiguas. Para reducir manualmente el
historial de una programación existente, repite este comando hasta que `retained_events` sea menor o
igual a `configured_limit`.

```sh
php artisan workflow:v2:schedule-audit-prune --namespace=orders --schedule=daily-invoices
```

Al borrar una programación mediante la API, se registra `ScheduleDeleted` y se conservan el
historial retenido y los registros de disparo. Cuando elimines físicamente la fila de la
programación, limpia sus registros huérfanos en ese espacio de nombres exacto.

```sh
php artisan workflow:v2:schedule-audit-prune --namespace=orders --limit=500
```

El límite de limpieza se aplica al total de eventos de auditoría y registros de disparo. Repite el
comando hasta que `audit_events_deleted` y `occurrences_deleted` sean cero. Usa `--null-namespace`
en lugar de `--namespace` para filas antiguas cuyo espacio de nombres sea `NULL` de SQL.

Antes de activar el límite, ejecuta la migración de ocurrencias de programación y detén los
planificadores antiguos y los procesos que escriben programaciones. En una actualización escalonada,
asigna el valor `null` de PHP a `workflows.v2.schedules.audit_history_limit` hasta detener esos
procesos. Los registros de disparo se conservan al eliminar instantáneas y siguen evitando inicios
duplicados. [Instrucciones de
actualización](https://github.com/durable-workflow/workflow/releases/tag/2.29.0)

### Visibilidad {#visibility}

El flujo se expone en todas las superficies de operador:

- **En el proceso (Eloquent).** `WorkflowSchedule::historyEvents()` (resuelto mediante `ConfiguredV2Models::query('schedule_history_event_model', ...)`) devuelve el flujo desde la aplicación anfitriona.
- **HTTP de Waterline.** `GET /waterline/api/v2/schedules/{scheduleId}/history` acepta `limit` (1–500, predeterminado 100) y cursor `after_sequence`. Se limita al espacio de nombres de Waterline para que cada cliente solo vea sus filas.
- **Interfaz de Waterline.** La acción **Historial** del registro abre un diálogo con secuencia, fecha, tipo de evento, IDs enlazados de instancia y ejecución y carga formateada. **Cargar más** avanza el cursor en lotes de 100.
- **HTTP del servidor independiente.** `GET /api/schedules/{scheduleId}/history` devuelve el mismo flujo, paginación y reglas de `X-Namespace`. Sigue disponible después del borrado lógico para reconstruir lo ocurrido.
- **CLI.** `dw schedule:history <schedule-id>` imprime una tabla (`Seq`, `Event`, `Recorded At`, `Workflow Refs`) con el aviso **Hay más eventos disponibles** si `has_more` es `true`. `--limit` y `--after-sequence` se pasan al servidor, `--all` recorre el resto y `--output=json` / `--output=jsonl` emiten salida estructurada. `jsonl` omite el sobre de cursor y cada línea es un evento completo.
- **SDK Python.** `Client.get_schedule_history(schedule_id, *, limit=None, after_sequence=None)` devuelve una `ScheduleHistoryPage`. `Client.iter_schedule_history(schedule_id, *, limit=None, after_sequence=None)` es un `AsyncIterator[ScheduleHistoryEvent]` que recorre el flujo con los mismos argumentos. `ScheduleHandle` ofrece `.history(...)` y `.iter_history(...)`. El servidor limita `limit` a 1–500 (predeterminado 100); `after_sequence` es un cursor no negativo obtenido de `next_cursor` en la página anterior.

Todas leen `workflow_schedule_history_events`; se aplica la [Estabilidad del contrato de cargas útiles](#payload-contract-stability) con independencia de la superficie.

### Migración de programaciones anteriores a la auditoría {#migration-behavior-for-pre-audit-schedules}

El flujo se introdujo con `workflow_schedule_history_events`. Las programaciones anteriores a esa migración no reciben un `ScheduleCreated` retroactivo. `ScheduleManager` solo registra transiciones cuando ocurren; la migración no sintetiza eventos para las existentes.

Para el operador:

- El flujo preexistente está vacío hasta su siguiente transición. Pausar, reanudar, actualizar, activar, omitir o eliminar añade eventos normalmente desde entonces.
- Las secuencias empiezan igualmente en `1` y aumentan por programación. Si el primer evento es `SchedulePaused`, tendrá `sequence = 1`; es normal que no lo preceda `ScheduleCreated`.
- `ScheduleTriggered` y `ScheduleTriggerSkipped` se escriben cada vez que un tick la evalúa, por lo que una programación cron acumula auditoría sin intervención tras la migración.
- No hay que habilitarla: siempre está activa, pero no tiene filas hasta el primer evento posterior a la migración.

## Seguimiento de omisiones {#skip-tracking}

Si se omite una activación por solapamiento, estado o acciones agotadas, se registra:

- `last_skip_reason`: motivo más reciente, como `overlap_policy_skip`, `status_not_triggerable` o `remaining_actions_exhausted`.
- `last_skipped_at`: cuándo se omitió.
- `skipped_trigger_count`: total acumulado.

Se incluyen en `ScheduleManager::describe()` y en la API de detalle de Waterline.

## Ámbito por espacio de nombres {#namespace-scoping}

Las programaciones pertenecen a un espacio. `namespace` en `create()` o `createFromSpec()` lo fija; si se omite, hereda `workflows.v2.namespace`, con `'default'` como alternativa.

Los IDs son únicos dentro de un espacio; puede existir el mismo `scheduleId` en varios sin conflicto.

El iniciador PHP estándar pasa el espacio guardado a instancia, ejecución y tareas duraderas. Cambiar después el predeterminado de la aplicación no mueve las ejecuciones de una programación existente. Usa Workflow 2.4.2 o posterior para esta propagación.

```php
$schedule = ScheduleManager::create(
    scheduleId: 'daily-sync',
    workflowClass: SyncWorkflow::class,
    cronExpression: '0 2 * * *',
    namespace: 'billing',
);

// Find by schedule ID within a namespace:
$found = ScheduleManager::findByScheduleId('daily-sync', namespace: 'billing');
```

Con `waterline.namespace`, las listas y detalles de programaciones de Waterline se limitan automáticamente al espacio del operador en despliegues multicliente.

## Base de datos {#database}

`workflow_schedules` se crea con la migración `2026_04_14_000157`. La clase de modelo se configura mediante `workflows.v2.schedule_model`.

Si ejecutas migraciones del paquete junto a las de aplicación, la 157 detecta una tabla `workflow_schedules` previa: si ya coincide con el esquema del paquete la conserva; si una migración provisional anterior la creó con otro esquema, la sustituye.
