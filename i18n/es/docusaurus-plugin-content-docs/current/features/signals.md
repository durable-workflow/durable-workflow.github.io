---
sidebar_position: 1
title: Señales
description: Envía comandos externos tipados a workflows activos y comprende la validación, el enrutamiento y las esperas de señales.
tags:
  - commands
  - signals
  - human-in-the-loop
keywords:
  - señales de workflow
  - comando de señal
  - workflow con intervención humana
---

import SignalSimulator from '@site/src/components/SignalSimulator';

# Señales {#signals}

:::caution Biblioteca Laravel integrada

Esta página documenta la biblioteca Laravel integrada (`durable-workflow/workflow`), que está congelada: recibe correcciones de seguridad, pero no funciones nuevas. Los proyectos nuevos usan el modo servicio; consulta [Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/).

:::

Las señales permiten activar eventos desde fuera del workflow. Sirven para reaccionar a eventos externos, permitir intervenciones humanas o indicar que terminó una tarea externa. Para entradas repetidas y ordenadas con avance duradero del cursor, usa [Flujos de mensajes](./message-streams.md).

## Límite del espacio de nombres {#namespace-boundary}

Una señal ordinaria se dirige a un workflow del espacio de nombres del cliente. El handle de un hijo también conserva su espacio original. Usa una [operación de servicio](./service-operations.md) para una operación publicada en otro espacio. Cambiar un id de workflow o una cola no concede autoridad entre espacios de nombres.

## Aceptación y cierre {#acceptance-and-closure}

`signal_received` confirma la aceptación duradera. No confirma que el código haya procesado la señal. Inspecciona su estado conservado y su historial cuando la operación de negocio necesite confirmación.

Con Core 2.7.0 o un Server compatible, las señales aptas aceptadas durante una tarea remota de workflow tienen un turno de entrega antes del cierre satisfactorio. Las señales recibidas dirigidas a la instancia y declaradas en su contrato de comandos pasan a través de [continuar como nueva ejecución](./continue-as-new.md) con identidad, argumentos y orden originales. Una señal dirigida a una ejecución concreta nunca pasa a otra.

Las ejecuciones sin declaración duradera de señales no la adquieren porque un worker se registre después. Si el runtime no puede establecer la entrega, la señal aceptada se cierra con la disposición explícita de rechazo descrita abajo.

Si una ejecución se cierra sin aplicar una señal, su estado pasa a `rejected` con `run_closed_before_signal_applied`, fecha de cierre y un evento `SignalRejected`. Esto incluye señales almacenadas sin usar al completar normalmente y las que no pueden aplicarse antes de un fallo, cancelación o vencimiento. El recibo previo de aceptación sigue siendo válido. Usa una [actualización](./updates.md) cuando quien llama necesite un resultado de procesamiento conservado además de la aceptación.

Antes de actualizar un escritor a Core 2.7.0, drena y actualiza todos los lectores embebidos o de acceso directo a base de datos, incluido Waterline si comparte la base. Los lectores antiguos no decodifican `SignalRejected`; no los dejes con el nuevo escritor ni restaures un lector antiguo tras almacenar ese evento.

## Esperas de señales con nombre {#named-signal-waits}

El workflow llama directamente a `await('signal-name')`. El siguiente comando aceptado con ese nombre reanuda la ejecución y devuelve un valor determinista al workflow suspendido.

```php
use Workflow\V2\Attributes\Signal;
use Workflow\V2\Attributes\Type;
use Workflow\V2\Workflow;
use function Workflow\V2\await;

#[Type('order-approval')]
#[Signal('approved-by', [
    ['name' => 'approvedBy', 'type' => 'string'],
])]
final class OrderApprovalWorkflow extends Workflow
{
    public function handle(): array
    {
        $approvedBy = await('approved-by');

        return [
            'approved_by' => $approvedBy,
            'workflow_id' => $this->workflowId(),
            'run_id' => $this->runId(),
        ];
    }
}
```

Activa la señal desde PHP usando el id público de instancia:

```php
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::load('order-123');

$result = $workflow->attemptSignalWithArguments('approved-by', [
    'approvedBy' => 'Taylor',
]);

$result->accepted();    // true
$result->outcome();     // "signal_received"
$result->commandId();   // Durable signal-command id
$result->instanceId();  // "order-123"
```

Comportamiento de las señales:

- Declara por adelantado cada nombre externo mediante el atributo de clase repetible `#[Signal('signal-name')]`. Puedes incluir un contrato ordenado de parámetros.
- Los comandos apuntan al id público de instancia, no al id de ejecución, para conservar la ruta pública al continuar como nueva ejecución.
- Con contrato de parámetros, la admisión rechaza cargas no válidas con `rejected_invalid_arguments` y `validation_errors` legibles por máquinas.
- Sin contrato, `await('name')` devuelve `true` sin argumentos, el valor único con uno o el array completo con varios.
- Los nombres desconocidos se rechazan con `rejected_unknown_signal`; las señales para instancias cerradas o sin iniciar se rechazan con `rejected_not_active` o `rejected_not_started`.

## Iniciar y enviar una señal en una sola operación {#signal-with-start}

`signalWithStart()` inicia el workflow o reutiliza su ejecución abierta, y
registra la señal en esa ejecución, en una sola transacción. Un `start()`
separado seguido de `signal()` deja un hueco en el que la ejecución puede
cerrarse y la señal se rechaza:

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;

$result = WorkflowStub::make(OrderApprovalWorkflow::class, 'order-123')
    ->signalWithStart('approved-by', ['approvedBy' => 'Taylor'], StartOptions::returnExistingActive());

$result->startOutcome(); // "started_new" or "returned_existing_active"
```

Cuando la ejecución actual se ha cerrado, el signal-with-start embebido inicia
una nueva ejecución después de ella, y la ejecución cerrada conserva su
resultado. Los clientes en modo servicio usan el signal-with-start del Server,
que requiere el Server nativo 3.15.0 o posterior y rechaza una ejecución
cerrada salvo que quien llama pida una nueva. Consulta [signal-with-start](/docs/polyglot/workflow-signals#signal-with-start)
para las llamadas de los SDK de PHP, Python y Rust.

## Enviar una señal a otro workflow {#signal-another-workflow}

:::note Experimental
El envío duradero de señales externas para workflows embebidos está disponible
desde Workflow 2.35.0. Su API es experimental.
:::

El código de un workflow puede enviar una señal a otro workflow de su espacio
de nombres con `signalExternalWorkflow()`. Este workflow registra la solicitud
una sola vez y espera. Una vez confirmado eso, el runtime admite la señal en el
destino y registra el resultado en el historial de este workflow, reintentando
los conflictos de base de datos en lugar de hacer fallar a cualquiera de los dos
workflows. La reproducción devuelve el resultado registrado sin volver a enviar:

```php
use Workflow\V2\Attributes\Type;
use Workflow\V2\Workflow;
use function Workflow\V2\signalExternalWorkflow;

#[Type('order-approver')]
final class OrderApproverWorkflow extends Workflow
{
    public function handle(string $orderId): array
    {
        $result = signalExternalWorkflow($orderId, 'approved-by', ['Taylor']);

        if (! $result->delivered()) {
            // target_not_found, target_closed or rejected, with a reason
            return ['skipped' => $result->outcome->value, 'reason' => $result->reason];
        }

        return ['delivered_to' => $result->targetRunId];
    }
}
```

- Un destino inexistente, cerrado o que rechaza la señal produce un
  `ExternalSignalResult` devuelto, no una excepción. Los resultados y motivos
  coinciden con los del Server, enumerados en la
  [guía del modo servicio](/docs/polyglot/workflow-signals#signal-another-workflow).
- Pasa un id de ejecución como cuarto argumento para enviar la señal solo a
  esa ejecución. El handle de un hijo tiene `signalDurably()`, por ejemplo
  `$this->lastChild()->signalDurably('approved-by', 'Taylor')`. El `signal()`
  del handle sigue enviando directamente, fuera del historial del padre, y
  puede volver a enviar cuando el padre se reproduce.
- En el destino es una señal ordinaria atribuida a la ejecución remitente, con
  la clave `workflow-signal:<sender run id>:<sequence>`. Las aplicaciones no
  pueden usar ese prefijo de id de solicitud.
- El nombre de la señal sigue las reglas del Server (no vacío, sin caracteres
  de control, como máximo 191 caracteres y 255 bytes). Un nombre rechazado
  lanza `InvalidExternalSignalException` en el código del workflow antes de
  registrar nada.
- Cambiar el destino, la ejecución, el nombre de la señal o los argumentos en
  un paso registrado bloquea la reproducción como una discrepancia en la forma
  del historial.

Las señales permanecen dentro del espacio de nombres. Usa una
[operación de servicio](./service-operations.md) para llegar a otro espacio de
nombres. Usa una actividad cuando necesites signal-with-start desde el código
de un workflow, y dale un id de solicitud estable para que una actividad
reintentada no envíe la señal dos veces.

## Evolucionar una carga de señal compatible {#evolve-a-signal-payload}

Usa un único argumento de mapa declarado para una carga de aplicación que necesite ampliaciones compatibles. Este ejemplo conserva `schema_version: 1` al añadir la `note` opcional e informativa. Un emisor antiguo la omite; un lector más reciente usa `null`. Un lector anterior puede ignorarla sin cambiar la decisión de aprobación. No uses un campo ignorado para un cambio que deba afectar a la autorización o al comportamiento de negocio.

```php
use Workflow\V2\Attributes\Signal;
use Workflow\V2\Attributes\Type;
use Workflow\V2\Workflow;
use function Workflow\V2\await;

#[Type('map-approval')]
#[Signal('reviewed', [
    ['name' => 'payload', 'type' => 'array', 'allows_null' => false],
])]
final class MapApprovalWorkflow extends Workflow
{
    public function handle(): array
    {
        $payload = await('reviewed');
        if (! is_array($payload) || array_is_list($payload)
            || ($payload['schema_version'] ?? null) !== 1) {
            return ['status' => 'rejected_payload', 'reason' => 'unsupported_shape_or_version'];
        }
        if (! in_array($payload['decision'] ?? null, ['approved', 'rejected'], true)) {
            return ['status' => 'rejected_payload', 'reason' => 'invalid_decision'];
        }
        $note = $payload['note'] ?? null;
        if ($note !== null && ! is_string($note)) {
            return ['status' => 'rejected_payload', 'reason' => 'invalid_note'];
        }

        return ['status' => 'processed', 'decision' => $payload['decision'], 'note' => $note];
    }
}
```

Ambos emisores usan el mismo parámetro declarado `payload`:

```php
use Workflow\V2\WorkflowStub;

$oldPayload = ['schema_version' => 1, 'decision' => 'approved'];
$newPayload = [...$oldPayload, 'note' => 'review λ'];

$receipt = WorkflowStub::load('review-123')->attemptSignalWithArguments(
    'reviewed',
    ['payload' => $newPayload], // An old sender passes $oldPayload here.
);
```

La declaración comprueba el argumento externo. Un escalar en lugar de `payload` se rechaza durante la admisión. El tipo `array` no valida campos anidados ni distingue una lista de PHP de un mapa con claves de cadena. El workflow comprueba estas reglas de aplicación antes de realizar el trabajo de negocio. Por tanto, una versión no admitida o una `note` inválida pueden aceptarse de forma duradera y después producir `rejected_payload` como resultado del workflow. Ese resultado es distinto del recibo `signal_received`.

Mantén estables los campos obligatorios y su significado. Define si la ausencia y el `null` explícito significan lo mismo; aquí lo hacen para `note`. Conserva decodificadores para los valores antiguos registrados. Un cambio incompatible de estructura o significado requiere una nueva versión de aplicación y un plan explícito de compatibilidad, no simplemente otro campo opcional.

Cada ejecución conserva las declaraciones y los valores predeterminados de señales registrados al comenzar. Cambiar la firma o un valor predeterminado del handler actual no reescribe ese contrato. Añadir otro argumento de señal de nivel superior es distinto de añadir una clave dentro del mapa existente. No supongas que una ejecución antigua lo acepta o adopta el nuevo valor predeterminado. Las ejecuciones nuevas pueden registrar una declaración nueva mientras las anteriores conservan la suya.

Este formato de aplicación es independiente del [esquema de transporte Avro Value](/docs/polyglot/avro-value-protocol), que es fijo. Los clientes PHP, Python y Rust en modo servicio codifican los mapas, listas y escalares compatibles mediante sus SDK. Un objeto de dominio de PHP, una dataclass de Python o un struct de Rust necesita el adaptador de valores explícito correspondiente. Un campo de versión de aplicación no es un registro de esquemas. Consulta las [referencias de los SDK](/docs/sdk-neutrality) para las API del modo servicio.

La compatibilidad de cargas tampoco autoriza a una definición modificada del workflow a adquirir una ejecución existente. Mantén disponible el worker o build compatible necesario. La restricción de huellas del código fuente de Server 2.9.7 se sigue por separado en [Server #518](https://github.com/durable-workflow/server/issues/518). Esta receta no la evita ni promete que un handler actual sustituya el código de la ejecución antigua. Usa [versionado de workflows](./versioning.md) para cambios de código seguros durante el replay dentro del contrato de enrutamiento admitido por el runtime.

El mismo límite de valores registrados se aplica a los argumentos y resultados de actividades: los reintentos y el replay pueden encontrar estructuras antiguas. Mantén sus adaptadores compatibles con esos valores en vez de reescribir el historial o depender de los valores predeterminados actuales del modelo.

## Tras una respuesta incierta {#after-an-uncertain-response}

Puede vencer un plazo o perderse una respuesta después de admitir la señal de forma duradera. Una respuesta posterior de ejecución cerrada o no encontrada describe esa solicitud posterior; no establece si se aplicó la señal original. Consultar el estado antes de enviar también deja un intervalo en el que el workflow puede cerrarse o continuar como nueva ejecución.

Conserva el espacio de nombres, identidad del workflow, nombre de señal, argumentos y clave de operación originales al investigar una entrega incierta. No inicies un workflow de reemplazo solo porque se rechazó el reintento.

### Reintentar con la misma clave de comando {#retry-with-the-same-command-key}

Una clave de comando hace que el propio reintento sea seguro. Elige una clave para cada señal lógica, como `approve-order-123`, y guárdala con tu registro de operación antes de enviar. Con Workflow 2.18.0 o posterior, adjúntala con `withRequestId()`. Tras perder una respuesta, vuelve a enviar la misma señal con la misma clave, nombre, argumentos y destino:

```php
use Workflow\V2\WorkflowStub;

$result = WorkflowStub::load('order-123')
    ->withRequestId('approve-order-123')
    ->attemptSignalWithArguments('approved-by', ['approvedBy' => 'Taylor']);

if ($result->requestIdConflict()) {
    // The key already names a different signal. Nothing was recorded.
    $retainedCommandId = $result->conflict()['retained_command_id'];
} elseif ($result->retained() && ! $result->intentVerified()) {
    // A legacy receipt: the original admission, not proof that this retry matches it.
} else {
    $result->commandId(); // The same signal command on every matching retry.
}
```

- Un reintento con la misma clave, nombre de señal, argumentos tipados y ejecución de destino explícita devuelve el recibo original y no registra nada. `retained()` es verdadero. Esto también funciona después de que la ejecución se cierre o continúe como nueva ejecución, mientras se conserve el comando original.
- La misma clave con otro nombre, otros argumentos u otra ejecución de destino se rechaza: `requestIdConflict()` es verdadero y `outcome()` es `rejected_request_id_conflict`. `conflict()` identifica el comando conservado y las partes que difieren. No se registra nada y la clave mantiene su recibo original. Envía la entrada original para leer ese recibo o usa una clave nueva para una entrada nueva.
- Un recibo admitido antes de que Workflow registrara la intención del comando se lee con `retained()` verdadero e `intentVerified()` falso. Es la admisión original, no una prueba de que los argumentos de este reintento coincidan con ella. Comprueba sus identidades antes de tratarlo como tu señal.
- Las claves tienen de 1 a 255 caracteres Unicode y se comparan exactamente, sin plegado de mayúsculas ni normalización. Una clave vacía, demasiado larga o con UTF-8 no válido lanza `InvalidCommandRequestIdException` antes de la admisión. Una señal enviada sin clave siempre es una señal nueva.

Antes de actualizar, aplica la migración `intent_digest` de Workflow y, después, drena y actualiza a la vez todos los procesos que escriben en la base de datos embebida. Las versiones anteriores no comparan la intención: en ellas, una clave de señal repetida registra una segunda señal.

Los clientes en modo servicio envían la clave como `request_id` en el cuerpo. El Server nativo 3.9.2 y posteriores aplican las mismas reglas y añaden un rechazo `request_id_ambiguous` para algunas claves heredadas. Consulta [claves de comando de señales y actualizaciones](/docs/polyglot/server-api-reference#command-keys) para el contrato HTTP y las llamadas de Go, PHP, Python, Rust y la CLI.

Una clave de comando admite la señal una sola vez. No hace que las actividades que desencadena la señal se ejecuten exactamente una vez. Consulta [recuperar un comando incierto](./updates.md#recover-after-an-uncertain-response) para inspeccionar actualizaciones conservadas y conciliar desde la aplicación.

## Identidad y autorización del remitente {#sender-identity-and-authorization}

`approvedBy` son datos de la aplicación. La cadena `Taylor` del ejemplo no demuestra que el remitente esté autenticado. Un contrato `#[Signal]` valida el nombre y argumentos; tu aplicación Laravel debe autenticar a quien llama y autorizar la operación antes de admitirla.

Por ejemplo, un endpoint de aprobación puede usar el usuario autenticado y una política de pedidos. Esta aplicación define un modelo `Order` con `workflow_instance_id` y `workflow_namespace` almacenados, y registra una política `approve` que comprueba el acceso al pedido. El endpoint no toma del cuerpo de la solicitud el actor ni los valores de enrutamiento:

```php
use App\Models\Order;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Route;
use Workflow\V2\CommandContext;
use Workflow\V2\WorkflowStub;

Route::post('/orders/{order}/approve', function (Request $request, Order $order) {
    $user = $request->user();
    Gate::forUser($user)->authorize('approve', $order);

    $actorId = (string) $user->getAuthIdentifier();
    $context = CommandContext::phpApi()->withPrincipal('user', $actorId);

    $result = WorkflowStub::load(
        $order->workflow_instance_id,
        $order->workflow_namespace,
    )->withCommandContext($context)->attemptSignalWithArguments('approved-by', [
        'approvedBy' => $actorId,
    ]);

    return response()->json([
        'accepted' => $result->accepted(),
        'outcome' => $result->outcome(),
        'command_id' => $result->commandId(),
    ], $result->accepted() ? 202 : 409);
})->middleware('auth');
```

La política se comprueba antes de cargar el workflow o enviar la señal. Todas las entradas de aprobación, incluidos webhooks o endpoints administrativos, deben aplicar la misma política. Dentro del workflow, `await('approved-by')` recibe el argumento registrado; no devuelve un objeto de remitente autenticado ni realiza otra comprobación de permisos.

La identidad de auditoría del comando es independiente de ese argumento. `withCommandContext()` registra el contexto en el `WorkflowCommand` identificado por `commandId()`. `context.principal` y los accesores `principalType()`, `principalId()` y `principalLabel()` permiten inspeccionar la auditoría en el host. El historial enlazado y las vistas de operador pueden mostrar la atribución registrada. La falta de atribución no establece una identidad.

`CommandContext::withPrincipal()` registra lo que suministra código confiable del host. No autentica usuarios ni autoriza señales. Mantén el contexto fuera de las entradas controladas por quien llama y no consultes una sesión HTTP activa ni permisos actuales en base de datos durante la reproducción determinista.

Las llamadas de SDK en modo servicio usan el límite de autorización HTTP de Server en lugar de esta ruta embebida. Consulta credenciales, gateways confiables e identidad de auditoría en [Autorización y atribución de señales](/docs/polyglot/namespace-auth-workers#signal-authorization-and-attribution).

<SignalSimulator />

**Importante:** usa `await()` únicamente en workflows, no en actividades.

Para esperar un predicado sobre estado duradero, consulta [Esperas por condición](./condition-waits.md). Para `await` con plazo, consulta [Señal + temporizador](./signal+timer.md). Para flujos repetidos de entrada/salida, consulta [Flujos de mensajes](./message-streams.md).

## Ejecutar este patrón {#run-this-pattern}

El workflow iniciado mediante webhook de la [galería integrada de la aplicación de ejemplo](/docs/sample-app#embedded-laravel-gallery) es la referencia ejecutable de la espera de señales con nombre:

```bash
php artisan app:webhook
```

`App\Workflows\Webhooks\WebhookWorkflow` comienza desde un webhook HTTP y se detiene en `await('ready')` hasta que llega la señal. Abre Waterline durante la espera y verás aparecer el evento `SignalReceived` en cuanto se acepte.
