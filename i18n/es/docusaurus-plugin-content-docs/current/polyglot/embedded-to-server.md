---
sidebar_position: 1
title: Migración de integrado a Server
description: Traslada un despliegue Laravel integrado v2 al servidor independiente de Durable Workflow.
---

# Migración de integrado a Server {#embedded-to-server-migration}

Este es el runbook del lado de Server para trasladar un despliegue Laravel integrado (`durable-workflow/workflow`) al Server. La biblioteca integrada está congelada: recibe correcciones de seguridad, pero no funciones nuevas.

Empieza por [Migrar desde el paquete de Laravel](/docs/laravel-adoption/). Esa guía cubre los dos puntos de partida, Workflow v1 y 2.0 integrado, y los cambios en la aplicación: instalar el SDK de PHP y su puente para Laravel, portar el código de workflows y actividades, y el plan de drenaje, transición y reversión. Usa esta página para el detalle del lado de Server: desplegar Server junto a la aplicación, comprobar el registro de workers, enrutar los nuevos inicios e importar las ejecuciones 2.0 integradas que reúnan los requisitos. Una aplicación v1 se traslada del mismo modo, pero sus ejecuciones v1 existentes terminan en v1: no se pueden importar.

La migración es una ruta de adopción, no un traslado de base de datos sobre la misma instalación. El servidor independiente posee los nuevos inicios del plano de control, el historial duradero, las programaciones, los registros de workers y la entrega de tareas por HTTP. Los workers de tu aplicación siguen siendo responsables del código de workflows y actividades.

<div
  data-public-payload-codec-contract="avro-only"
  data-payload-codec="avro"
  data-authority-manifest="https://durable-workflow.github.io/sdk-neutrality-contract.json"
  data-legacy-v1-import-drain="internal">
  Durable Workflow tiene un único códec público de cargas útiles: <code data-payload-codec-field="codec">avro</code>.
  JSON es el transporte de documentos HTTP, no un códec de cargas duraderas. Los
  lectores v1 exclusivos de PHP son internos a la ruta de importación/finalización
  y no pueden seleccionarse para nuevas ejecuciones v2. Consulta el
  <a href="/docs/polyglot/avro-value-protocol/">protocolo Avro Value</a>.
</div>

Esta guía de migración es autohospedada.

## Alcance actual {#current-boundary}

Disponible hoy:

- Iniciar nuevos workflows mediante la API del plano de control o la CLI del servidor.
- Registrar workers Go, PHP, Python, Rust, TypeScript o HTTP personalizados contra el servidor.
- Sondear y completar tareas de workflow y actividad mediante el protocolo de workers.
- Importar ejecuciones v2 integradas en el Server, también las que siguen abiertas. El Server rechaza las que no puede continuar e indica el motivo.
- Exportar paquetes de historial de ejecuciones cerradas de v2 integrado o Server v2 para auditoría, depuración y archivo.
- Observar workflows gestionados por el servidor mediante API, CLI y SDK que lean su estado, o activar la [interfaz Waterline incorporada en Server](/docs/monitoring#built-in-waterline) (3.52.1 y posteriores). El paquete Waterline de la aplicación Laravel original sigue leyendo solo el estado de su runtime integrado.

No está disponible hoy como operación automática:

- Trasladar ejecuciones v1 al servidor.
- Reproducir historial v1 con workers que no sean PHP.

Planifica la transición para que las ejecuciones v1 terminen donde empezaron. Las ejecuciones v2 integradas pueden finalizar allí o trasladarse mediante el procedimiento de importación siguiente.

## Contrato de modos de despliegue {#deployment-mode-contract}

Para la comparación fijada entre integrado y servicio, consulta [Modos de despliegue](/docs/polyglot/deployment-modes). Esta guía añade cuatro reglas de transición al contrato compartido:

- Las ejecuciones integradas existentes siguen donde empezaron.
- Las nuevas ejecuciones gestionadas por el servidor utilizan claves de tipo, nombres de espacios, colas y contrato de cargas Avro estables desde la primera transición.
- Señales, consultas, actualizaciones, reparación, cancelación, terminación y archivo deben seguir enrutándose al runtime propietario de la ejecución de destino.
- Cada despliegue Waterline debe seguir apuntando al runtime y espacio que observa; no combina ejecuciones integradas y del servidor.

## Invariantes de la transición {#cutover-invariants}

Mantén estas reglas durante toda la migración:

- Configura el servidor como dependencia remota explícita: fija URL base, espacio de nombres, cola y autenticación directamente en lugar de inferirlos de la configuración local de Laravel.
- Mantén estables entre runtimes los ID de workflow, reglas de selección de ejecución, claves de tipo de workflow/actividad, etiqueta de códec (`avro`) y marcadores de compatibilidad.
- Enruta señales, consultas, actualizaciones, reparación, cancelación, terminación y archivo al runtime propietario de la ejecución.
- Detén los workers de cola integrados antes de exportar una ejecución, y, antes de volver a iniciarlos, cierra en la aplicación Laravel cada ejecución abierta importada.
- Incluye la independencia del lenguaje en el contrato: los workflows gestionados por el servidor utilizan alias estables y el esquema fijo Avro Value, no nombres de clases ni formatos de carga exclusivos de PHP.

## Fase A: preparar v2 integrado {#phase-a-prepare-embedded-v2}

Antes de desplegar el servidor, haz que la aplicación integrada utilice contratos independientes del lenguaje. Así reduces el código que cambia durante la transición.

1. Define claves estables de tipos de workflow y actividad.

   ```php
   // config/workflows.php
   'v2' => [
       'types' => [
           'workflows' => [
               'orders.process' => App\Workflows\ProcessOrderWorkflow::class,
           ],
           'activities' => [
               'orders.reserve-inventory' => App\Activities\ReserveInventory::class,
               'orders.capture-payment' => App\Activities\CapturePayment::class,
           ],
       ],
   ],
   ```

2. Utiliza esas claves en todos los límites externos.

   Los clientes envían `workflow_type: "orders.process"` y los workers registran
   `supported_workflow_types` / `supported_activity_types` con las mismas
   cadenas. No expongas FQCN de PHP como contrato público duradero.

3. Utiliza el contrato de cargas Avro v2.

   ```php
   // config/workflows.php
   'serializer' => 'avro',
   ```

   Avro es obligatorio en los nuevos workflows v2 integrados y gestionados por
   el servidor. Solo puede conservarse un lector PHP heredado dentro de la ruta
   de importación/finalización v1 mientras terminan las ejecuciones antiguas.

4. Elige nombres de espacio de nombres y cola.

   Elige nombres estables durante toda la transición de integrado a Server:

   ```bash
   export DURABLE_WORKFLOW_NAMESPACE=production
   export DURABLE_WORKFLOW_TASK_QUEUE=orders
   ```

5. Decide si necesitas marcadores de compatibilidad.

   Un despliegue con una sola flota puede omitirlos. Los mecanismos estándar v2
   (canary, drenaje, reversión y depuración por reproducción) operan en un único
   contrato v2 estable; no existe una ruta de adopción de «v2 con flotas mixtas».
   Si aparece una ventana con versiones distintas durante la transición, fija
   `DW_V2_CURRENT_COMPATIBILITY` y `DW_V2_SUPPORTED_COMPATIBILITIES` antes para
   impedir que una versión nueva reclame ejecuciones de otra incompatible.

## Fase B: desplegar Server junto al integrado {#phase-b-deploy-the-server-beside-embedded}

Ejecuta Server independiente junto a la aplicación Laravel mientras esta sigue atendiendo sus ejecuciones integradas existentes. Despliégalo desde la imagen publicada, como se describe en la [guía de Server autogestionado](/docs/polyglot/server/#published-image--compose). Para desarrollo local basta con un único `DW_AUTH_TOKEN`. En entornos compartidos utiliza credenciales por rol:

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

El Server requiere `DW_AUTH_TOKEN`. Trátalo como el token de administrador.

Verifica el descubrimiento y crea el espacio de nombres:

```bash
export SERVER=http://localhost:8080
export ADMIN_TOKEN=admin-secret
export OPERATOR_TOKEN=operator-secret

curl "$SERVER/api/health"

curl "$SERVER/api/cluster/info" \
  -H "Authorization: Bearer $OPERATOR_TOKEN"

curl -X POST "$SERVER/api/namespaces" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"name":"production","description":"Production workflows","retention_days":30}'
```

El servidor rechaza solicitudes del plano de control sin `X-Durable-Workflow-Control-Plane-Version: 2`; los workers utilizan la cabecera separada `X-Durable-Workflow-Protocol-Version: 1.0`.

## Fase C: conectar workers {#phase-c-connect-workers}

Los workers deben registrarse antes de sondear. El registro anuncia runtime, cola y claves de tipos que pueden ejecutar. En una aplicación Laravel, `php artisan durable-workflow:work`, del puente para Laravel del SDK de PHP, se registra y sondea por ti; consulta [ejecutar workers](/docs/laravel-adoption/#run-workers). La solicitud siguiente muestra ese mismo registro a nivel de protocolo.

```bash
export WORKER_TOKEN=worker-secret

curl -X POST "$SERVER/api/worker/register" \
  -H "Authorization: Bearer $WORKER_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -H "Content-Type: application/json" \
  -d '{
    "worker_id": "orders-php-1",
    "task_queue": "orders",
    "runtime": "php",
    "sdk_version": "<installed-sdk-version>",
    "supported_workflow_types": ["orders.process"],
    "supported_activity_types": [
      "orders.reserve-inventory",
      "orders.capture-payment"
    ],
    "max_concurrent_workflow_tasks": 10,
    "max_concurrent_activity_tasks": 50
  }'
```

Después ejecuta workers para el mismo espacio y cola. Los workers Go, Python, Rust y TypeScript se registran y sondean de la misma forma mediante sus SDK. Los personalizados pueden utilizar directamente el [protocolo de workers](/docs/polyglot/worker-protocol).

Comprueba la visibilidad antes de la transición:

```bash
curl "$SERVER/api/workers" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"

curl "$SERVER/api/task-queues/orders" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

## Fase D: dirigir los nuevos inicios al servidor {#phase-d-route-new-starts-to-the-server}

Traslada una familia de workflows cada vez. Mantén la aplicación integrada y los workers de cola para las ejecuciones antiguas hasta que terminen.

Inicia primero un workflow de prueba en paralelo:

```bash
curl -X POST "$SERVER/api/workflows" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_id": "orders-shadow-1001",
    "workflow_type": "orders.process",
    "task_queue": "orders",
    "input": [{"order_id":"1001","mode":"shadow"}]
  }'
```

Observa la ejecución:

```bash
curl "$SERVER/api/workflows/orders-shadow-1001" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

Cuando funcione esa ruta de prueba, cambia quien llama en producción de `WorkflowStub::start()` al cliente del SDK de PHP (`LaravelWorkflowClientInterface` en Laravel), la CLI o la API HTTP. Mantén señales, consultas, actualizaciones, cancelación y terminación en el runtime que inició el workflow. Un workflow iniciado de forma integrada recibe comandos integrados; uno iniciado en el servidor recibe comandos de su plano de control.

## Fase E: importar ejecuciones aptas de v2 integrado {#phase-e-import-eligible-embedded-v2-runs}

Lo más sencillo es dejar donde están las ejecuciones que terminan pronto. Las demás puede asumirlas el Server a mitad de camino: una ejecución que espera una señal, un temporizador o una actividad continúa allí, con el mismo ID de workflow y el mismo historial. Para ello necesitas Server 3.75.0 o posterior.

Una importación se hace completa o no se hace. El Server comprueba primero si puede continuar la ejecución. Si no puede, rechaza la importación, indica el motivo y no guarda nada.

### 1. Ten un worker preparado en el Server {#1-have-a-worker-ready-on-the-server}

El workflow y sus actividades ya deben estar portados y registrados con las mismas claves de tipo que en la aplicación integrada (fases A y C). El código nuevo debe dar los mismos pasos en el mismo orden que el antiguo.

Una ejecución que empezó antes de que su workflow tuviera una clave de tipo lleva en su lugar el nombre de la clase. Registra el workflow portado con ese nombre:

```php
#[Workflow('App\\Workflows\\ProcessOrderWorkflow')]
```

### 2. Detén los workers de cola integrados y exporta la ejecución {#2-stop-the-embedded-queue-workers-and-export-the-run}

Detén los workers de cola que ejecutan workflows y actividades, y deja que terminen lo que están haciendo. Después exporta cada ejecución en la aplicación Laravel:

```bash
php artisan workflow:v2:history-export order-201 \
  --output=storage/workflow-history/order-201.json
```

```text
Exported workflow history for run [01mafzetvgjrkzhp9teac9mgnq] to [storage/workflow-history/order-201.json].
```

Exporta sin ocultar datos. El Server rechaza los paquetes con datos ocultos, porque necesita las entradas y los resultados reales.

Hasta completar el paso 5, no envíes a la ejecución señales, actualizaciones ni cancelaciones. El archivo exportado no las contendría y se perderían.

### 3. Prueba la importación {#3-try-the-import}

Con `dry_run=true`, el Server lo comprueba todo y no guarda nada. `import_id` es un nombre que eliges para esta migración. Una ejecución importada lo conserva.

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

La respuesta es `200` con `"eligible": true`, o `422` con los motivos:

```json
"eligibility": {
  "eligible": false,
  "errors": [
    {
      "rule": "open_run.condition_wait",
      "message": "The open run waits, or has waited, on a condition, and this Server can't continue such a run. Let the run finish in the source application, then import it."
    }
  ],
  "warnings": []
}
```

### 4. Importa la ejecución {#4-import-the-run}

Envía la misma solicitud sin `dry_run=true`:

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

La respuesta es `201`. Si envías otra vez el mismo archivo, la respuesta es `200` con `already_imported` y no cambia nada.

### 5. Cierra la ejecución en la aplicación Laravel {#5-close-the-run-in-the-laravel-application}

La importación no modifica la copia integrada. Sin este paso, ambos lados continuarían la ejecución y llamarían dos veces a sus actividades. Antes de volver a iniciar los workers de cola, termina (terminate) cada ejecución importada que siguiera abierta:

```php
use Workflow\V2\WorkflowStub;

WorkflowStub::load('order-201')->terminate('Imported into the Server');
```

A partir de ahora, envía al Server las señales, consultas, actualizaciones y cancelaciones de la ejecución.

### 6. Comprueba que la ejecución continúa {#6-check-that-the-run-goes-on}

```bash
curl "$SERVER/api/workflows/order-201" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`status` muestra en qué punto está la ejecución. En una ejecución importada, `engine_source` es `embedded_v2_import` e `import_id` es el nombre que elegiste. Un temporizador conserva su hora original. Si pasó durante el traslado, el workflow continúa de inmediato.

### Ejecuciones que el Server no asume {#runs-that-the-server-doesnt-take-over}

Deja que estas ejecuciones terminen en la aplicación Laravel. Cuando una ejecución ha terminado, estos límites ya no se aplican y puedes importarla para conservar su historial.

| La ejecución abierta | `rule` en la respuesta |
| --- | --- |
| espera, o ha esperado, una condición (`await` con un closure) | `open_run.condition_wait` |
| ha iniciado un workflow hijo, o es uno | `open_run.child_workflow`, `open_run.child_of_parent` |
| espera una señal con límite de tiempo, o la ha esperado en vano | `open_run.signal_timeout` |
| espera con `select()` el primero de varios resultados | `open_run.selection` |
| tiene un grupo paralelo con miembros que no son actividades ni temporizadores, o un grupo dentro de otro | `open_run.group_member`, `open_run.nested_group` |
| tiene un límite de tiempo para todo el workflow | `open_run.workflow_timeout` |
| ya está haciendo la limpieza tras una cancelación | `open_run.cancellation_delivered` |
| tiene un temporizador cancelado | `open_run.timer_cancelled` |
| usa un flujo de mensajes | `open_run.message_stream` |
| ha aceptado una actualización que el workflow aún no ha aplicado | `open_run.update_not_applied` |
| tiene una tarea de workflow o de actividad fallida | `open_run.task_failed` |
| está fijada a un marcador de compatibilidad de workers | `open_run.compatibility` |

Estos casos puedes resolverlos tú:

| `rule` en la respuesta | Qué hacer |
| --- | --- |
| `tasks.leased_task_present` | Un worker de cola aún tenía una tarea cuando exportaste. Detén los workers, espera a que termine la tarea y exporta de nuevo. |
| `bundle.redacted_payloads` | Exporta de nuevo sin ocultar datos. |
| `bundle.integrity_failed` | El archivo se modificó después de la exportación. Exporta de nuevo. |
| `workflow.non_terminal_not_current` | El workflow tiene una ejecución más reciente. Exporta esa. |
| `workflow.source_runtime_unsupported` | El archivo procede de un Server o de Workflow v1. Solo se pueden importar ejecuciones del paquete integrado 2.0. |

## Fase F: añadir workers políglotas {#phase-f-add-polyglot-workers}

Cuando una familia funcione en el servidor, añade workers Go, Python, Rust, TypeScript o personalizados registrando el mismo espacio, cola y claves de tipo. Todas las cargas públicas v2 utilizan `avro`; conserva entradas y salidas de actividad independientes del lenguaje: arrays, objetos, cadenas, números, booleanos y nulos.

Utiliza la guía de [Go](/docs/polyglot/go), [Python](/docs/polyglot/python), [Rust](/docs/polyglot/rust) o [TypeScript](/docs/polyglot/typescript). Para implementaciones HTTP directas, utiliza [la referencia del protocolo de workers](/docs/polyglot/worker-protocol).

## Lista de comprobación de la transición {#cutover-checklist}

- [ ] Las ejecuciones v1 han terminado o permanecen intencionadamente en su motor.
- [ ] V2 integrado utiliza claves estables, no FQCN de PHP, en límites externos.
- [ ] Todo workflow v2 nuevo utiliza el único códec público `avro`.
- [ ] `/api/health` y `/api/cluster/info` de Server funcionan desde la red del despliegue.
- [ ] Existe el espacio de nombres de destino.
- [ ] Los workers registran la cola y las claves de tipos admitidos esperadas.
- [ ] Un workflow de prueba inicia, es reclamado y llega al estado esperado.
- [ ] Los operadores pueden listar workflows, inspeccionar colas y ver registros de workers.
- [ ] Los iniciadores integrados antiguos se pausan o trasladan para impedir inicios con claves de negocio duplicadas en ambos runtimes.
- [ ] Las ejecuciones que se van a importar se exportaron con los workers de cola integrados detenidos, y el Server las acepta con `dry_run=true`.
- [ ] Cada ejecución abierta importada se ha terminado (terminate) en la aplicación Laravel.
- [ ] Las ejecuciones importadas muestran `engine_source: embedded_v2_import` y tu `import_id`.
- [ ] Las ejecuciones antiguas cerradas que solo requieren conservación se exportan a almacenamiento duradero.

## Resolución de problemas {#troubleshooting}

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| `missing_control_plane_version` | El cliente llamó al plano de control sin cabecera v2 | Envía `X-Durable-Workflow-Control-Plane-Version: 2` |
| `missing_protocol_version` | El worker llamó sin la cabecera de su protocolo | Envía `X-Durable-Workflow-Protocol-Version: 1.0` |
| `namespace_not_found` | No se creó el espacio en el servidor | Créalo con `POST /api/namespaces` |
| Los sondeos no devuelven tareas | No coincide la cola, clave de tipo, espacio o marcador de compatibilidad | Compara la carga de inicio, el registro del worker y la visibilidad de cola |
| Un worker no PHP no decodifica una carga v1 | La ejecución contiene historial v1 nativo de PHP | Mantenla en la ruta interna PHP v1 de importación/finalización; no la dirijas a un worker v2 |
| El workflow antiguo no responde a señales/consultas/actualizaciones del servidor | Se inició integrado | Envía comandos mediante la aplicación integrada hasta que termine |
| La importación responde `422` | El Server no puede continuar esta ejecución, o la exportación no se puede usar | Busca la `rule` en la [fase E](#phase-e-import-eligible-embedded-v2-runs) |
| Una ejecución importada es visible, pero no pasa nada | Ningún worker ha registrado el tipo de la ejecución en su cola | Compara `workflow_type` y `task_queue` de la ejecución con `GET /api/workers` |
| Una actividad se ejecutó dos veces tras una importación | La copia integrada seguía abierta cuando se reiniciaron sus workers de cola | Termina (terminate) la ejecución importada en la aplicación Laravel; consulta la [fase E](#phase-e-import-eligible-embedded-v2-runs) |

## Guías relacionadas {#related-guides}

- [Migrar desde el paquete de Laravel](/docs/laravel-adoption/)
- [Configuración del servidor](/docs/polyglot/server)
- [SDK de PHP](/docs/polyglot/php)
- [Variables de entorno del SDK](/docs/polyglot/sdk-environment)
- [Protocolo de workers](/docs/polyglot/worker-protocol)
