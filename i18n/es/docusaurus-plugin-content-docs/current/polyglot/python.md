---
sidebar_position: 4
tags:
  - Python
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK Python
  - Client de durable_workflow
  - worker Python
  - cliente asíncrono de workflows
---

import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# SDK Python {#python-sdk}

Permite
iniciar, observar, señalar y cancelar workflows mediante la API del plano de
control, y registrar procesos Python como workers que ejecutan tareas de
workflow y actividades.

## Prueba la Sample App {#try-the-sample-app}

La aplicación [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) de la Sample App es un
proyecto Django que ejecuta su workflow con el SDK de Python. Clona la Sample App o
[ábrela en GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
y ejecuta:

<!-- docs-example id="sdk.python.sample-app-python-django" -->
```bash
scripts/dev python-django
```

El comando inicia un Server y Waterline locales y, después, la aplicación y su
worker. El README de la aplicación indica qué archivos leer primero, y
`scripts/dev test python-django` ejecuta contra ella el escenario compartido de
aprobación de pedidos.

La instalación del paquete, inicio rápido, referencia de API y ejemplo del
repositorio siguientes siguen siendo rutas directas si no quieres usar Sample App.

El SDK usa el mismo modelo duradero que el paquete PHP: identificadores de
instancia y ejecución, eventos, colas y claves de tipo compartidos entre
lenguajes. Un worker Python puede ejecutar actividades de un workflow escrito
en PHP y viceversa.

Compara PHP, Python, Rust y `dw` en
[Capacidades de clientes y workers](/docs/polyglot/cli-python-parity/).

Para firmas de constructores, tipos devueltos, excepciones y nombres de métricas,
consulta la [referencia generada de la API del SDK Python](https://python.durable-workflow.com/).

El SDK Python 2.5.0 añade una caché de historial opcional y acotada para ejecución
sticky. Usa Server 2.5.10 o posterior y habilítala en cada worker. Consulta
[Afinidad portable de workers](/docs/polyglot/portable-worker-affinity) y la
[guía Python y ejemplo ejecutable](https://python.durable-workflow.com/guides/sticky-execution/).

El inicio rápido
siguiente usa valores locales autogestionados.

## Requisitos {#requirements}

- Python 3.10 o posterior
- Docker para el Server local del ejemplo, o un
  [Server autogestionado](/docs/polyglot/server) existente

## Instalación {#installation}

Instala la <PythonPackageReleaseLink authority="qualified">versión estable del
SDK Python</PythonPackageReleaseLink>. El requisito exacto se genera desde la
misma combinación que el inicio rápido de Server. Un archivo de bloqueo o
restricciones puede conservarlo para reproducibilidad.

<!-- docs-example id="python.sdk.install" -->
```bash
pip install %%artifact.pythonPackagePin%%
```

El SDK depende de [httpx](https://www.python-httpx.org/) para HTTP y de `fastavro`
para codificar el formato Apache Avro del único códec público de cargas v2.
El soporte de métricas Prometheus es opcional.

## Actualizar los workers {#upgrading-workers}

Python SDK 2.14.1 corrige las huellas de `wait_condition()` que cambiaban entre
versiones de Python o al reiniciar un worker. Actualiza a la vez todos los
workers que comparten una cola de tareas. Cuando una ejecución registre una
huella de espera v2, mantén en 2.14.1 o posterior todos los workers que puedan
reproducirla. No vuelvas a desplegar versiones del SDK anteriores a 2.14.1 en
esa cola.

Las huellas v1 heredadas que ya no coinciden se aceptan como no verificables,
por lo que esa ruta de compatibilidad no detecta cambios en el predicado. Las
lambdas de `wait_condition()` en una misma línea que contienen comprensiones
de `list`, `dict` o `set` comparten una huella combinada. En las nuevas
definiciones de workflow, coloca esos predicados en líneas separadas para
detectar un cambio de uno a otro. Consulta las
[notas de compatibilidad de la etiqueta 2.14.1](https://github.com/durable-workflow/sdk-python/blob/2.14.1/CHANGELOG.md#2141---2026-11-04).

Python SDK 2.15 y 2.16 añaden:

- **Sufijos de historial sticky (2.16).** Los workers con caché sticky (`sticky_cache_capacity > 0`) anuncian `sticky_history_suffix`. En Server 3.5.0 o posterior, un acierto sticky recibe solo el historial posterior a la secuencia en caché. Un sufijo que no continúa exactamente el historial en caché se descarta y se obtiene el historial completo.
- **Valores de workflow tipados (2.15).** `@workflow.defn(..., typed=True)` decodifica los argumentos de `run` y de los handlers según sus anotaciones, y `result_type=` decodifica resultados de workflows hijos y del cliente. Los workflows sin tipos reciben valores simples como antes, así que los historiales en curso se reproducen sin cambios.
- **Páginas diferidas (2.15).** `Client.iter_workflows`, `Client.iter_history` y `WorkflowHandle.iter_history` siguen tokens de página manteniendo solo una página.
  Consulte [páginas de lista e historial de workflows](#workflow-list-and-history-pages) para el recorrido, la reanudación y el manejo de errores.
- **Actividades de una ejecución (2.15).** `Client.get_run_activities` y `WorkflowHandle.get_activities` devuelven metadatos tipados de actividades e intentos, y `ActivityInfo.activity_execution_id` expone la identidad lógica de la actividad.
- **Backoff de actividades locales (2.15.1).** Los reintentos después del final de la lista de backoff repiten la última entrada en lugar de reintentar de inmediato.

Consulte el [registro de cambios de 2.16.0](https://github.com/durable-workflow/sdk-python/blob/2.16.0/CHANGELOG.md) para ver la lista completa.

Python SDK 2.17 añade `Client.update_outcome` y
`Client.update_outcome_receipt` para leer más tarde una actualización aceptada
sin volver a enviarla. Requieren `capabilities.update_outcome_reads` (Server
nativo 3.6.0 o posterior). `update_outcome` espera la finalización de forma
predeterminada y lanza `UpdateStillPending` si sigue pendiente. Un `None`
devuelto es un resultado null completado. `update_outcome_receipt` usa la etapa
de aceptación de forma predeterminada y conserva el `update_status` explícito.
Consulte la [guía del SDK de Python](https://python.durable-workflow.com/reference/client/#read-an-update-outcome)
para ver ejemplos específicos del lenguaje.

Python SDK 2.18 añade:

- **Reintentos generados con límite.** `ActivityRetryPolicy.exponential(...)` genera las esperas entre reintentos de actividades con un intervalo máximo predeterminado de 60 segundos. Consulta [reintentos y plazos de actividades](#activity-retries-and-timeouts).
- **Los rechazos por presupuesto de historial hacen fallar la ejecución.** Cuando el Server rechaza la finalización de una tarea de workflow por superar su presupuesto de transacción de historial, el worker hace fallar la ejecución una sola vez con un fallo `structural_limit` (`WorkflowTaskHistoryLimitExceeded`) en lugar de dejarla bloqueada en la reproducción.

## Inicio rápido {#quickstart}

Este programa completo define un workflow con una actividad, lo inicia contra
un servidor local y espera el resultado:

<!-- docs-example id="python.quickstart.worker" -->
```python
import asyncio
import uuid

from durable_workflow import Client, Worker, workflow, activity

@activity.defn(name="greet")
async def greet(name: str) -> dict:
    return {"greeting": f"Hello, {name}!", "length": len(name)}

@workflow.defn(name="greeter")
class GreeterWorkflow:
    def run(self, ctx, *args):
        result = yield ctx.schedule_activity("greet", list(args))
        return result

async def main():
    workflow_id = f"greeting-{uuid.uuid4().hex}"

    async with Client("http://localhost:8080", token="dev-token", namespace="default") as client:
        handle = await client.start_workflow(
            workflow_type="greeter",
            task_queue="default",
            workflow_id=workflow_id,
            input=["world"],
        )

        worker = Worker(
            client,
            task_queue="default",
            workflows=[GreeterWorkflow],
            activities=[greet],
        )

        await worker.run_until(workflow_id=workflow_id, timeout=30.0)
        result = await handle.result(timeout=10.0)

    print(result)  # {"greeting": "Hello, world!", "length": 5}

asyncio.run(main())
```

### Ejecutar contra un servidor local {#running-against-a-local-server}

El programa presupone un servidor en `http://localhost:8080` con `dev-token`
local. Si no tienes uno, la vía más rápida sin código fuente es la imagen publicada:

```bash
export DW_SERVER_IMAGE=%%artifact.serverDockerHubImage%%
export DW_AUTH_TOKEN=dev-token

docker volume create durable-workflow-python-quickstart

docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-python-quickstart:/app/database \
  -e DW_AUTH_TOKEN="$DW_AUTH_TOKEN" \
  "$DW_SERVER_IMAGE"

until curl -sf http://localhost:8080/api/ready > /dev/null; do sleep 1; done
```

El Server nativo crea su esquema SQLite y el namespace `default` en el primer
arranque, así que no hay un paso de inicialización aparte. Para producción
(autenticación, base de datos, TLS), consulta la
[guía de configuración de Server](/docs/polyglot/server).

Para un ejemplo mayor, [`examples/order_processing`](https://github.com/durable-workflow/sdk-python/tree/main/examples/order_processing)
incluye un Compose que ejecuta un worker Python y un workflow completo de pedidos.

## Referencia de la API de cliente {#client-api-reference}

`durable_workflow.Client` asíncrono es la entrada pública para llamadas HTTP de
control y workers. Úsalo como gestor de contexto asíncrono para cerrar
correctamente el pool de conexiones `httpx.AsyncClient`.

```python
from durable_workflow import Client

async with Client(
    "https://workflow.example.com",
    token="shared-token",
    namespace="default",
    timeout=60.0,
) as client:
    info = await client.get_cluster_info()
```

### Constructor {#constructor}

| Argumento | Tipo | Predeterminado | Cuándo usarlo |
| --- | --- | --- | --- |
| `base_url` | `str` | obligatorio | Origen de Server, sin `/api`. |
| `token` | `str \| None` | `None` | Un token bearer autoriza llamadas de control y workers. |
| `control_token` | `str \| None` | `None` | El control necesita un bearer diferente del sondeo de workers. |
| `worker_token` | `str \| None` | `None` | El plano de workers necesita un bearer diferente de las llamadas de operador. |
| `namespace` | `str` | `"default"` | Seleccionar namespace mediante `X-Namespace`. |
| `timeout` | `float` | `60.0` | Cambiar el plazo HTTP predeterminado. |
| `retry_policy` | `TransportRetryPolicy \| None` | política predeterminada | Ajustar reintentos de transporte ante fallos HTTP transitorios. |
| `metrics` | `MetricsRecorder \| None` | sin operación | Emitir métricas de cliente y worker a un registrador propio. |
| `payload_size_limit_bytes` | `int` | predeterminado del SDK | Ajustar al contrato máximo de bytes de carga del servidor. |
| `payload_size_warning_threshold_percent` | `int` | predeterminado del SDK | Avisar antes de alcanzar el límite. |
| `payload_size_warnings` | `bool` | `True` | Desactivar avisos locales de tamaño en pruebas o scripts controlados. |
| `failure_report_limit_bytes` | `int` | `1048576` | Reducir el presupuesto del informe de error completamente codificado. Consulta [informes de error acotados](#bounded-failure-reports). |

`token` es lo más sencillo. Si estableces `control_token` y `worker_token`, los
métodos usan el correspondiente a su plano.

### Informes de error acotados {#bounded-failure-reports}

El SDK de Python **2.11.0** incorporó informes de error salientes acotados. Los valores predeterminados son **62 KiB UTF-8 para el mensaje**, **128 KiB para la pila**, **64 KiB para los detalles y diagnósticos opcionales serializados en conjunto** y **1 MiB para el cuerpo completo codificado por HTTPX**. Los marcadores, el escape JSON, la identidad de la concesión y los demás comandos del lote cuentan para ese límite del cuerpo. Tiene prioridad cualquier límite de transporte configurado o descubierto que sea menor. Se conservan el tipo, la clase y el código del error, la política de reintentos y la identidad de la concesión.

Configura un presupuesto menor para el cuerpo cuando sea necesario. Los ajustes de advertencia sobre el tamaño de la carga siguen siendo informativos.

```python
from durable_workflow import Client

async with Client(
    "https://workflow.example.com",
    worker_token="worker-token",
    control_token="operator-token",
    failure_report_limit_bytes=512 * 1024,
) as client:
    info = await client.get_cluster_info()
```

Un marcador visible de truncamiento y los recuentos originales de bytes identifican los campos recortados. Los detalles Avro se conservan íntegros o se omiten por completo. Si una envoltura obligatoria no puede representarse, se lanza `FailureReportTooLarge` antes del envío HTTP. Los errores locales se normalizan antes de que el código del workflow los observe, por lo que la primera ejecución y la reproducción en frío ven el mensaje persistido. Un mensaje local ya observado permanece inmutable durante el ajuste final del lote.

### Almacenamiento externo de cargas {#external-payload-storage}

Las operaciones normales de `Client` y `Worker` usan automáticamente el transporte autenticado del runtime de Server. El SDK descubre la política y los límites mediante `GET /api/cluster/info`, sube valores codificados superiores al umbral o necesarios para que quepa la solicitud y recupera los valores referenciados antes de decodificar. El código del workflow y de la actividad recibe el valor decodificado. Las credenciales permanecen en Server. Los workers remotos no necesitan boto3, clientes del proveedor ni acceso al directorio local de Server.

La referencia del runtime usa el esquema `durable-workflow.v2.runtime-external-payload-reference.v1` y un `reference_id` opaco. No tiene un `uri` de proveedor. La subida y descarga usan la credencial y el espacio de nombres normales, verifican tamaño y SHA-256 y preservan las barreras del intento de tarea y lease al completar trabajo. El [contrato HTTP](./server-api-reference.md#runtime-external-payload-transport) describe rutas, límites y rechazos tipados. El soporte requiere un transporte compatible disponible, no solo un driver configurado.

Los siguientes **helpers directos de proveedor** sirven para almacenamiento y pruebas de aplicaciones que acceden deliberadamente a su propio proveedor. Usan otro esquema con URI. Server rechaza los sobres `external_storage` de proveedor con HTTP `422` y `external_payload_unsupported`.

| API | Función | Errores |
| --- | --- | --- |
| `ExternalStorageDriver` | Protocolo para `put(data, sha256=..., codec=...)`, `get(uri)` y `delete(uri)`. | Errores de almacenamiento del controlador. |
| `LocalFilesystemExternalStorage` | Controlador `file://` sin dependencias para desarrollo y pruebas. | `ValueError` si una URI sale de la raíz configurada. |
| `S3ExternalStorage` | Adaptador de cliente compatible con boto3. | `ValueError` para bucket/prefijo ajeno o respuestas que no son bytes. |
| `GCSExternalStorage` | Adaptador de cliente de estilo google-cloud-storage. | `ValueError` para bucket/prefijo ajeno o respuestas que no son bytes. |
| `AzureBlobExternalStorage` | Adaptador de cliente de contenedor Azure. | `ValueError` para contenedor/prefijo ajeno o respuestas que no son bytes. |
| `ExternalPayloadReference` | Referencia inmutable con `uri`, `sha256`, `size_bytes`, `codec` y esquema. | `ValueError` si `from_dict()` recibe esquema no admitido o campos malformados. |
| `ExternalPayloadCache` | Caché de reproducción acotada de bytes externos ya verificados. | Rechaza límites de entradas o bytes que no sean positivos. |
| `store_external_payload()` | Guarda bytes codificados y devuelve `ExternalPayloadReference`. | Errores del controlador. |
| `fetch_external_payload()` | Obtiene bytes y verifica tamaño y SHA-256 antes de decodificar. | `ExternalPayloadIntegrityError` si no coincide tamaño/huella. |
| `delete_external_payload()` | Elimina el objeto y cualquier entrada de caché. | Errores del controlador. |
| `external_storage_envelope()` | Codifica en línea hasta superar el umbral; después escribe mediante controlador. | `ValueError` si el umbral es inválido o no hay controlador que resuelva la referencia. |
| `external_storage_driver_from_policy()` | Crea un driver directo a partir de una política indicada explícitamente y de clientes del proveedor que pertenecen a la aplicación. No autoriza el acceso directo al proveedor en Server. | `ValueError` si la política está desactivada, no se admite o falta cliente/bucket/contenedor. |

```python
from durable_workflow import (
    ExternalPayloadCache,
    LocalFilesystemExternalStorage,
    external_storage_envelope,
    to_avro_payload_value,
)
from durable_workflow.serializer import encode
from durable_workflow.external_storage import fetch_external_payload, store_external_payload

storage = LocalFilesystemExternalStorage("/var/lib/durable-workflow/payloads")
cache = ExternalPayloadCache(max_entries=256, max_bytes=32 * 1024 * 1024)

payload = to_avro_payload_value({"invoice_pdf": "x" * 1_000_000})
envelope = external_storage_envelope(
    payload,
    external_storage=storage,
    threshold_bytes=64 * 1024,
)

reference = store_external_payload(
    storage,
    encode({"archived": True}).encode("utf-8"),
    codec="avro",
)
payload_bytes = fetch_external_payload(storage, reference, cache=cache)
```

Para estos helpers directos, el esquema es `EXTERNAL_PAYLOAD_REFERENCE_SCHEMA` (`durable-workflow.v2.external-payload-reference.v1`). Los adaptadores no añaden dependencias de SDK de nube a `durable-workflow`; la aplicación proporciona sus clientes S3, GCS o Azure configurados.

La referencia del proveedor tiene estos campos. No es la referencia del runtime aceptada por las rutas HTTP de Server:

```json
{
  "schema": "durable-workflow.v2.external-payload-reference.v1",
  "uri": "s3://dw-payloads/billing/run-001/input.avro",
  "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "size_bytes": 1048576,
  "codec": "avro",
  "expires_at": "2026-05-22T00:00:00Z"
}
```

`ExternalPayloadReference.from_dict()` rechaza esquemas desconocidos y campos incorrectos. `fetch_external_payload()` verifica `size_bytes` y `sha256` antes de devolver bytes y lanza `ExternalPayloadIntegrityError` si tamaño o hash difieren. Un objeto ausente también puede generar el error del driver. Usa `ExternalPayloadCache` solo para bytes verificados. Desalojar la caché no autoriza a borrar un objeto gestionado por Server. `delete_external_payload()` opera directamente sobre el proveedor, no es una API de limpieza de referencias del runtime.

Usa `external_storage_driver_from_policy()` en código que accede deliberadamente al almacenamiento de la aplicación y posee el cliente necesario. Leer la política no convierte los sobres de proveedor en solicitudes válidas a Server. Los clientes pertenecen a la aplicación. Los adaptadores opcionales no añaden boto3, google-cloud-storage o azure-storage-blob como dependencias del runtime:

```python
from durable_workflow.external_storage import external_storage_driver_from_policy

namespace = await client.describe_namespace("billing")
driver = external_storage_driver_from_policy(
    namespace.external_payload_storage,
    s3_client=application_owned_s3_client,
)
```

La factoría lanza `ValueError` si la política está desactivada, el driver no está admitido o falta el cliente necesario. Una política desactivada no devuelve un driver vacío. Comprueba `policy.enabled` antes de pedirlo.

### Namespaces {#namespaces}

Los namespaces delimitan la separación entre inquilinos para workflows,
programaciones, atributos de búsqueda y almacenamiento externo. El cliente
selecciona uno con `namespace=`, pero las operaciones siguientes sirven para
cualquier namespace autorizado por el bearer.

| Método | Devuelve | Errores |
| --- | --- | --- |
| `await client.list_namespaces()` | `NamespaceList` | Errores de autenticación/servidor. |
| `await client.describe_namespace(name)` | `NamespaceDescription` | `NamespaceNotFound`, errores de autenticación/servidor. |
| `await client.create_namespace(name, description=None, retention_days=30)` | `NamespaceDescription` | `InvalidArgument` por nombre duplicado o retención inválida, errores de autenticación/servidor. |
| `await client.update_namespace(name, description=None, retention_days=None)` | `NamespaceDescription` | `NamespaceNotFound`, `InvalidArgument`, errores de autenticación/servidor. Solo envía los campos aportados. |
| `await client.set_namespace_external_storage(name, driver=..., enabled=True, threshold_bytes=None, config=None)` | `NamespaceDescription` | `InvalidArgument` si la política falla la validación, errores de autenticación/servidor. |
| `await client.test_external_storage(driver=None, small_payload_bytes=None, large_payload_bytes=None)` | `StorageTestResult` | `InvalidArgument` si faltan campos obligatorios en la política vinculada, errores de autenticación/servidor. |

`set_namespace_external_storage` equivale a `dw namespace:set-storage-driver`.
El primer argumento posicional es `name`, igual que en `describe_namespace`,
`create_namespace` y `update_namespace`. El alias obsoleto `namespace=` emite
`DeprecationWarning`; usa `name` posicional en código nuevo. El Server
solo acepta `driver="local"` y de `config` conserva solo el URI del directorio,
como `{"uri": "file:///..."}`. El cliente envía `driver` y `config` tal
cual, y el Server rechaza cualquier otro controlador con
`422 development_external_storage_driver_unqualified`, lanzado como
`InvalidArgument`. `NamespaceDescription`
refleja lo realmente persistido, incluido el umbral usado por defecto si no se
aportó uno.

`test_external_storage` equivale a `dw storage:test`. El servidor escribe y lee
una carga pequeña y otra grande mediante el controlador vinculado. Devuelve
`StorageTestResult`, con registros `StoragePayloadTestResult` por carga y campos
`status`, `bytes`, `sha256` y `reference_identity_sha256`. Un `driver` distinto
de `local` se rechaza con `422 storage_driver_unavailable`, lanzado como
`InvalidArgument`.

`NamespaceDescription` contiene la política `external_payload_storage` descrita en [Almacenamiento externo de cargas](#external-payload-storage). Los clientes normales usan automáticamente el transporte descubierto del runtime. Los helpers directos requieren acceso al proveedor propiedad de la aplicación; describir una política no hace válidos los sobres de proveedor en solicitudes a Server.

### Clúster y colas de tareas {#cluster-and-task-queues}

| Método | Devuelve | Notas |
| --- | --- | --- |
| `await client.health()` | `dict[str, Any]` | Llama al endpoint de salud para comprobar vida. |
| `await client.get_cluster_info()` | `dict[str, Any]` | Lee versión, protocolos, capacidades y compatibilidad del servidor. |
| `await client.list_task_queues()` | `TaskQueueList` | Enumera colas visibles en el namespace. |
| `await client.describe_task_queue(name)` | `TaskQueueDescription` | Devuelve capacidad, leases actuales, admisión de consultas y presupuestos de despacho. |
| `await client.list_task_queue_build_ids(task_queue)` | `TaskQueueBuildIdRollout` | Captura el estado de cohortes por build-id, incluidos workers sin versión bajo `build_id` igual a `None`. |
| `await client.drain_task_queue_build_id(task_queue, build_id)` | `TaskQueueBuildIdRolloutState` | Marca una cohorte para drenaje y deja de reclamar nuevas tareas. `build_id=None` drena workers sin versión. Idempotente. |
| `await client.resume_task_queue_build_id(task_queue, build_id)` | `TaskQueueBuildIdRolloutState` | Revierte un drenaje y permite reclamar de nuevo. `build_id=None` reanuda workers sin versión. Idempotente. |

Los tipos devueltos exponen dataclasses anidadas `TaskQueueAdmission`,
`TaskQueueTaskAdmission`, `TaskQueueQueryAdmission`, `TaskQueueBuildIdCohort`,
`TaskQueueBuildIdRollout` y `TaskQueueBuildIdRolloutState` para comprobar capacidad
y despliegues sin analizar prosa. Consulta
[Despliegue por build-id de worker](/docs/polyglot/worker-build-id-rollout).
Los equivalentes CLI son `dw task-queue:build-ids`, `dw task-queue:drain` y
`dw task-queue:resume`.

### Operaciones de workflow {#workflow-operations}

| Método | Devuelve | Errores |
| --- | --- | --- |
| `await client.start_workflow(...)` | `WorkflowHandle` | `WorkflowAlreadyStarted`, `InvalidArgument`, `Unauthorized`, `ServerError` |
| `await client.describe_workflow(workflow_id)` | `WorkflowExecution` | `WorkflowNotFound`, errores de autenticación/servidor |
| `await client.list_workflows(...)` | `WorkflowList` (una página) | Errores de autenticación/servidor |
| `client.iter_workflows(...)` | `AsyncIterator[WorkflowExecution]` | Los errores de página y la cancelación se propagan durante la iteración. [Paginación](#workflow-list-and-history-pages). |
| `await client.list_workflow_runs(workflow_id)` | `WorkflowRunList` | `WorkflowNotFound`, errores de autenticación/servidor |
| `await client.describe_workflow_run(workflow_id, run_id)` | `WorkflowRun` | `WorkflowNotFound`, errores de autenticación/servidor |
| `await client.get_history(workflow_id, run_id, ...)` | una página de historial decodificado | `WorkflowNotFound`, errores de autenticación/servidor |
| `client.iter_history(workflow_id, run_id, ...)` | `AsyncIterator[dict[str, Any]]` | Los errores de página y la cancelación se propagan durante la iteración. |
| `handle.iter_history(...)` | `AsyncIterator[dict[str, Any]]` | El mismo recorrido del historial. Requiere un handle con `run_id` explícito. |
| `await client.export_history(workflow_id, run_id)` | carga de historial para archivo decodificada | `WorkflowNotFound`, errores de autenticación/servidor |
| `await client.signal_workflow(workflow_id, signal_name, args=None)` | recibo de admisión (`dict`) | `WorkflowNotFound`, `InvalidArgument`, errores de autenticación/servidor |
| `await client.query_workflow(workflow_id, query_name, args=None)` | recibo de consulta (`dict`) | `QueryFailed`, `WorkflowNotFound`, errores de autenticación/servidor |
| `await client.update_workflow(workflow_id, update_name, args=None, ...)` | recibo de actualización (`dict`) | `UpdateRejected`, `UpdateValidationFailed`, `UpdateFailed`, `WorkflowNotFound`, errores de autenticación/servidor |
| `await client.cancel_workflow(workflow_id, reason=None)` | `None` | `WorkflowNotFound`, errores de autenticación/servidor |
| `await client.terminate_workflow(workflow_id, reason=None)` | `None` | `WorkflowNotFound`, errores de autenticación/servidor |
| `await client.repair_workflow(workflow_id)` | `WorkflowCommandResult` | `WorkflowNotFound`, errores de autenticación/servidor |
| `await client.archive_workflow(workflow_id, reason=None)` | `WorkflowCommandResult` | `WorkflowNotFound`, errores de autenticación/servidor |
| `await client.get_result(handle, poll_interval=0.5, timeout=30.0)` | salida de workflow decodificada | `WorkflowFailed`, `WorkflowCancelled`, `WorkflowTerminated`, `TimeoutError` |

`signal_workflow` devuelve el recibo de admisión, incluido `request_id`. `query_workflow` y `WorkflowHandle.query` devuelven un recibo de consulta; lea `receipt["result"]` para el valor decodificado del handler, incluso cuando devuelve `None` correctamente. Véase la [guía del cliente Python](https://python.durable-workflow.com/reference/client/#read-a-query-result).

Python SDK 2.17.2 corrige resultados Avro válidos de consultas que contienen bytes. `result_envelope` sigue siendo la representación autoritativa; solo se omite una proyección JSON simple opcional que no se pueda codificar. Los [controles instalados de 2.17.2 publicado / Server nativo 3.9.1](https://github.com/durable-workflow/sdk-python/pull/318#issuecomment-6857958320) (linux/amd64, SQLite) verifican recibos de consulta con bytes anidados y `None`, reemplazo en frío del Worker y lecturas de actualizaciones desde pendientes hasta completadas con null. Las formas de retorno de las consultas siguen siendo las descritas arriba. Este parche no anuncia capacidades de limpieza por timeout ni políticas de paralelismo. La evidencia anterior del tamaño de finalización de 2.17.1 conserva su alcance exacto de versión y experimento.

`update_workflow` usa `wait_for="accepted"` de forma predeterminada. Su recibo
puede contener `update_status="accepted"` y `result=None`. Con
`wait_for="completed"`, `wait_timeout_seconds` limita la espera. Al vencer,
el recibo sigue aceptado y establece `wait_timed_out=True`. Solo
`update_status="completed"` identifica un resultado terminado, incluido `None`.
Conserve `update_id` para [leer el resultado más tarde](https://python.durable-workflow.com/reference/client/#read-an-update-outcome).

`start_workflow` recibe `workflow_type`, `task_queue` y un `workflow_id`
obligatorio, y los opcionales `input`, `duplicate_policy`, `memo`,
`search_attributes`, `execution_timeout_seconds`, `run_timeout_seconds`,
`priority`, `fairness_key`, `fairness_weight` y `build_id`. No tiene parámetro
`business_key`. Todas las cargas se envuelven
en Avro antes de cruzar HTTP.

Usa `client.get_workflow_handle(workflow_id, run_id=None, workflow_type="")`
si ya conoces el identificador y quieres métodos de handle.

| Método de `WorkflowHandle` | Método equivalente del cliente |
| --- | --- |
| `await handle.result(...)` | `client.get_result(handle, ...)` |
| `await handle.describe()` | `client.describe_workflow(handle.workflow_id)` |
| `await handle.signal(name, args=None)` | `client.signal_workflow(...)` |
| `await handle.query(name, args=None)` | `client.query_workflow(...)` |
| `await handle.update(name, args=None, ...)` | `client.update_workflow(...)` |
| `await handle.cancel(reason=None)` | `client.cancel_workflow(...)` |
| `await handle.terminate(reason=None)` | `client.terminate_workflow(...)` |

Ambas operaciones cierran inmediatamente la ejecución en Server con resultados
terminales distintos. `cancel_workflow` no entrega una petición cooperativa al
código ni ejecuta limpieza saga/finally. Usa `request_cancellation()` con workers
cooperantes para limpieza acotada. Consulta la
[guía de cancelación cooperativa](/docs/polyglot/cancellation) para políticas,
supervisión y recuperación. Para cancelar una parte de un workflow mientras la
ejecución continúa, usa un
[ámbito de cancelación](/docs/polyglot/cancellation#cancellation-scopes).

### Identidad del workflow actual {#workflow-identity}

Desde Python SDK 2.9.0, el código del workflow puede leer `ctx.workflow_id` y
`ctx.run_id`, propiedades de solo lectura. Ambas son cadenas de la tarea actual
y conservan el mismo valor durante la reproducción. Con continue-as-new, el ID
del workflow no cambia y el sucesor recibe su propio ID de ejecución. No lo
sustituya por el ID del predecesor recibido como argumento.

```python
from durable_workflow import workflow

@workflow.defn(name="identity")
class IdentityWorkflow:
    def run(self, ctx):
        identity = {"workflow_id": ctx.workflow_id, "run_id": ctx.run_id}
        yield ctx.schedule_activity("record_identity", [identity])
        return identity
```

Estas propiedades leen la identidad local de la tarea sin una petición HTTP.
Para consultar el estado fuera del código del workflow, use
`await client.describe_workflow(workflow_id)`. Use
`await client.query_workflow(workflow_id, query_name)` para el estado expuesto
por un manejador de consultas registrado. Las propiedades de identidad no
sustituyen ninguna de estas operaciones.

### Programaciones {#schedules}

Usan `ScheduleSpec` para reglas de calendario/intervalo y `ScheduleAction` para
la petición de inicio emitida en cada activación.

| Método | Devuelve | Notas |
| --- | --- | --- |
| `await client.create_schedule(...)` | `ScheduleHandle` | Crea una programación y devuelve un handle. |
| `await client.list_schedules()` | `ScheduleList` | Enumera programaciones visibles. |
| `await client.describe_schedule(schedule_id)` | `ScheduleDescription` | Lee estado, acción, siguiente activación y contadores. |
| `await client.update_schedule(schedule_id, ...)` | `None` | Actualiza reglas, acción, solapamiento, variación temporal, memo, atributos de búsqueda o nota. |
| `await client.pause_schedule(schedule_id, note=None)` | `None` | Pausa activaciones futuras. |
| `await client.resume_schedule(schedule_id, note=None)` | `None` | Reanuda una programación pausada. |
| `await client.trigger_schedule(schedule_id, overlap_policy=None)` | `ScheduleTriggerResult` | Solicita una activación inmediata. |
| `await client.backfill_schedule(schedule_id, start_time=..., end_time=..., overlap_policy=None)` | `ScheduleBackfillResult` | Recupera intervalos de activación perdidos. |
| `await client.get_schedule_history(schedule_id, *, limit=None, after_sequence=None)` | `ScheduleHistoryPage` | Página de auditoría ordenada por `sequence` ascendente. `limit` se limita en el servidor a 1–500 (100 por defecto). `after_sequence` es un cursor no negativo del `next_cursor` anterior. Lanza `ScheduleNotFound` si no existe. El historial sobrevive a `delete_schedule` para auditar por qué se eliminó. |
| `client.iter_schedule_history(schedule_id, *, limit=None, after_sequence=None)` | `AsyncIterator[ScheduleHistoryEvent]` | Produce todos los eventos paginando hasta `has_more=False`. Mismos errores que `get_schedule_history`. |
| `await client.delete_schedule(schedule_id)` | `None` | Elimina la programación. |

`client.get_schedule_handle(schedule_id)` devuelve `ScheduleHandle` con métodos
`describe`, `update`, `pause`, `resume`, `trigger`, `backfill`, `history`,
`iter_history` y `delete` delegados al cliente. `ScheduleHandle.history(...)`
devuelve `ScheduleHistoryPage`; `ScheduleHandle.iter_history(...)`, un
`AsyncIterator[ScheduleHistoryEvent]`.

`ScheduleHistoryPage` lleva `events` ordenados, `has_more`, `next_cursor` entero
(o `None` al final), `schedule_id` y `namespace` propietario. Cada
`ScheduleHistoryEvent` lleva `sequence`, `event_type` (`ScheduleCreated`,
`SchedulePaused`, `ScheduleResumed`, `ScheduleUpdated`, `ScheduleTriggered`,
`ScheduleTriggerSkipped` o `ScheduleDeleted`), `recorded_at`,
`workflow_instance_id` y `workflow_run_id` opcionales para workflows activados,
y el diccionario `payload` original registrado por control.

### Eventos de puente y métodos del plano de workers {#bridge-events-and-worker-plane-methods}

`await client.send_webhook_bridge_event(adapter, action=..., target=..., input=..., idempotency_key=..., correlation=None)`
devuelve `BridgeAdapterOutcome`, el mismo contrato legible por máquinas que
`dw bridge:webhook`. Es la entrada Python para una recepción acotada desde sistemas
de tipo webhook.

Los métodos de bajo nivel son públicos para workers propios y pruebas de
protocolo, pero las aplicaciones normales deben usar `Worker`:

| Grupo | Métodos |
| --- | --- |
| Registro de workers | `register_worker` |
| Tareas de workflow | `poll_workflow_task`, `complete_workflow_task`, `fail_workflow_task`, `workflow_task_history` |
| Tareas de consulta | `poll_query_task`, `complete_query_task`, `fail_query_task` |
| Tareas de actividad | `poll_activity_task`, `complete_activity_task`, `fail_activity_task`, `heartbeat_activity_task` |

Envían `X-Durable-Workflow-Protocol-Version` y usan `worker_token` si existe.
Prefiere `Worker` salvo para adaptadores SDK o pruebas de conformidad.

`workflow_task_history(...)` pagina el historial de una tarea con lease ya
adquirido. Llámalo solo si `poll_workflow_task(...)` devuelve `next_history_page_token`:

```python
page = await client.workflow_task_history(
    task_id="workflow-task-01",
    next_history_page_token="history-page-2",
    lease_owner="python-worker-1",
    workflow_task_attempt=2,
)
```

La petición usa `next_history_page_token`, `lease_owner` y
`workflow_task_attempt`. La respuesta usa los campos del protocolo
`history_events`, `total_history_events` y `next_history_page_token`, no los del
historial de control `events` ni `next_page_token`.

### Workers {#workers}

El registro muestra workers vistos recientemente y qué ejecuta cada uno. Úsalo
para despliegues por build-id, eliminar registros obsoletos y conciliar capacidad.

| Método | Devuelve | Errores |
| --- | --- | --- |
| `await client.list_workers(task_queue=None, status=None)` | `WorkerList` | Errores de autenticación/servidor. |
| `await client.describe_worker(worker_id)` | `WorkerDescription` | `WorkerNotFound`, errores de autenticación/servidor. |
| `await client.deregister_worker(worker_id)` | `dict[str, Any]` | `WorkerNotFound`, errores de autenticación/servidor. |

`list_workers` filtra en servidor: `task_queue` limita a una cola y `status` a
una cadena reconocida. Por defecto devuelve todos los registrados del namespace.

`WorkerDescription` lleva entorno, versión SDK, build-id, tipos declarados,
último latido y admisión actual para decidir qué cohorte drenar o qué workers retirar.

`deregister_worker` es idempotente en servidor y elimina un worker que ya no
envía latidos para mantener correctos capacidad y listado. No interrumpe leases en curso.

### Atributos de búsqueda {#search-attributes}

Son metadatos tipados del namespace presentes en ejecuciones para filtrar e
indexar. El cliente refleja las mismas operaciones de control que la CLI.

| Método | Devuelve | Errores |
| --- | --- | --- |
| `await client.list_search_attributes()` | `SearchAttributeList` | Errores de autenticación/servidor. |
| `await client.create_search_attribute(name, attribute_type)` | `dict[str, Any]` | `InvalidArgument` por duplicados o tipos no admitidos, errores de autenticación/servidor. |
| `await client.delete_search_attribute(name)` | `dict[str, Any]` | `SearchAttributeNotFound`, `InvalidArgument` para atributos del sistema, errores de autenticación/servidor. |

`SearchAttributeList` separa definiciones `system` y `custom` para verificar las
claves del motor (identificador, estado, tipo, inicio, etc.) y rechazar colisiones
con claves propias. Los valores admitidos de `attribute_type` son `keyword`, `text`, `int`, `double`,
`bool`, `datetime` y `keyword_list`.

### Mantenimiento del sistema {#system-maintenance}

Scripts y automatización operativa ejecutan los mismos ciclos que `dw system:*`
mediante el cliente. Cada método exige ámbito admin en el bearer; sin él devuelve
`Unauthorized`.

| Método | Devuelve | Equivalente CLI |
| --- | --- | --- |
| `await client.repair_status()` | `dict[str, Any]` | `dw system:repair-status` |
| `await client.repair_pass(run_ids=None, instance_id=None)` | `dict[str, Any]` | `dw system:repair-pass` |
| `await client.retention_status()` | `dict[str, Any]` | `dw system:retention-status` |
| `await client.retention_pass(run_ids=None, limit=None)` | `dict[str, Any]` | `dw system:retention-pass` |
| `await client.activity_timeout_status()` | `dict[str, Any]` | `dw system:activity-timeout-status` |
| `await client.activity_timeout_pass(execution_ids=None, limit=None)` | `dict[str, Any]` | `dw system:activity-timeout-pass` |

`repair_pass` realiza una pasada de reparación. Sin filtros abarca el namespace.
`run_ids` limita a ejecuciones concretas; `instance_id`, a una instancia activa.

Sin `run_ids`, `retention_pass` pide al Server podar ejecuciones terminales
vencidas según la política y límite de exploración. Los `run_ids` explícitos
apuntan directamente a ejecuciones cerradas y omiten ese filtro de antigüedad:
pueden podar historial más joven que la ventana de retención. Siguen aplicándose
retención indefinida y protección de archivadas. `retention_status()` informa de
política, fecha de corte y lista elegible acotada sin eliminar. Revisa el
[procedimiento de retención](./server.md#retention) antes de acortar políticas o
enviar objetivos explícitos.

`activity_timeout_pass` impone plazos start-to-close y schedule-to-close ya
vencidos. Sin filtros procesa los vencidos hasta el límite; `execution_ids`
selecciona una lista y `limit` acota una pasada.

No lanzan errores por falta de trabajo. Repetirlas en períodos tranquilos
devuelve los mismos contadores `passes` / `repaired` / `pruned` con incrementos
cero. Pueden llamarse con seguridad desde scripts cron.

## Definir workflows {#defining-workflows}

Los workflows son clases Python decoradas con `@workflow.defn`. `run` es una función síncrona normal o un generador síncrono que produce comandos durables para el servidor. Use el generador cuando el workflow necesite trabajo durable; `async def run` no está admitido.

```python
from durable_workflow import workflow

@workflow.defn(name="order-processing")
class OrderWorkflow:
    def run(self, ctx, *args):
        order = args[0] if args else {}

        # Schedule an activity and wait for the result
        validated = yield ctx.schedule_activity(
            "validate_order", [order]
        )

        # Start a timer (durable sleep)
        yield ctx.start_timer(seconds=60)

        # Schedule another activity
        receipt = yield ctx.schedule_activity(
            "process_payment", [validated]
        )

        return receipt
```

El `name` de `@workflow.defn(name="...")` es la clave de tipo compartida entre
lenguajes. Debe ser una cadena simple, no una ruta de módulo ni referencia de clase.

### Señales, consultas y actualizaciones {#signals-queries-and-updates}

Las señales se registran en historial duradero y se entregan a manejadores
Python durante la reproducción:

```python
@workflow.defn(name="approval")
class ApprovalWorkflow:
    def __init__(self) -> None:
        self.approved = False
        self.approved_by = None

    @workflow.signal("approve")
    def approve(self, by: str) -> None:
        self.approved = True
        self.approved_by = by

    def run(self, ctx, *args):
        ready = yield ctx.wait_condition(
            lambda: self.approved, key="approval.approved", timeout=60,
        )
        return {
            "status": "approved" if ready else "timed_out",
            "approved": self.approved,
            "approved_by": self.approved_by,
        }
```

La espera pertenece al workflow, no a una actividad. Su predicado lee el estado del manejador de señales reconstruido durante el replay; el worker no mantiene ocupado un slot de actividad mientras espera la aprobación. El timeout de la condición es independiente de los plazos finitos del run y de la ejecución completa. Para completar trabajos externos, use una actividad corta que envíe y regrese, junto con un [callback correlacionado](./polling-patterns.md#callback-and-signal-completion).

Los decoradores receptores de consultas y actualizaciones publican nombres
estables de manejador. Los workers ejecutan consultas enrutadas por el servidor
reproduciendo el historial confirmado e invocando el manejador sobre ese estado.
También aplican actualizaciones aceptadas recibidas en tareas de workflow:

```python
@workflow.defn(name="approval")
class ApprovalWorkflow:
    def __init__(self) -> None:
        self.approved = False

    @workflow.query("status")
    def status(self) -> dict:
        return {"approved": self.approved}

    @workflow.update("set_approval")
    def set_approval(self, approved: bool) -> dict:
        self.approved = approved
        return {"approved": self.approved}

    @set_approval.validator
    def validate_set_approval(self, approved: bool) -> None:
        if not isinstance(approved, bool):
            raise ValueError("approved must be boolean")
```

Los workers completan consultas devolviendo un resultado al servidor. Si se
declara un validador de actualizaciones, reciben una tarea de validación dedicada,
reproducen el estado autorizado e invocan solo el validador. El servidor no
registra aceptación ni despacha el manejador hasta validar. Los workers con
validadores rechazan registrarse salvo que el descubrimiento anuncie el contrato
síncrono previo a aceptación. Rechazo, workers ausentes o incompatibles, pérdida
de worker, vencimiento y finalizaciones duplicadas u obsoletas bloqueadas siguen
siendo resultados tipados explícitos. Los workers de Go, PHP, Rust y
TypeScript también crean validadores; consulta
[Validar actualizaciones antes de aceptarlas](../features/updates.md#validate-updates-before-acceptance).

### Fallos de entrada y reproducción de actualizaciones {#update-input-and-replay-failures}

A partir del SDK de Python 2.37.0, si un worker no puede decodificar los argumentos de una actualización recién asignada o vincularlos a un manejador tipado, hace fallar la actualización antes de llamar al manejador. El worker informa de `update_argument_decode_failed` con un mensaje fijo y la ejecución del workflow continúa.

Sin protección de payloads, Native Server rechaza al enviar la actualización los argumentos que no coinciden con el contrato del manejador de la ejecución y devuelve `invalid_update_arguments`. Ningún worker recibe esa actualización. Con protección de payloads, el worker comprueba los argumentos.

En Native Server 3.35.0, el recibo de la actualización fallida incluye un mensaje y un ID de fallo. El tipo de excepción solo aparece en el evento de historial `UpdateCompleted` sin protección. Con protección de payloads, Native registra `ProtectedUpdateFailed` y devuelve el mensaje genérico «Protected update execution failed.». [Server #1508](https://github.com/durable-workflow/server/issues/1508) sigue el trabajo para conservar el código fijo en los fallos protegidos.

Si durante la reproducción no se pueden leer la entrada o el resultado de una actualización confirmada, la tarea del workflow falla con `payload_type_mismatch` y la secuencia del evento en el historial. Si falta el manejador, falla con `update_handler_unavailable`. En ambos casos, un worker compatible puede reanudar la misma ejecución. Al reproducir un éxito registrado, una excepción del manejador, un fallo de codificación o un resultado diferente produce `recorded_command_detail_mismatch`, que bloquea la reproducción y requiere reparación.

### Ciclo de vida de los manejadores {#handler-lifecycle}

**Validación publicada.** El SDK Python 2.6.2 incorporó las protecciones de manejadores descritas a continuación. Las consultas asíncronas y los validadores de actualización enrutados por Server siguen admitidos. Consulte el alcance corregido en [SDK #177](https://github.com/durable-workflow/sdk-python/issues/177#issuecomment-6296781770).

Cada replay construye una nueva instancia del workflow antes de ejecutar `run()`. Las señales ya registradas al inicio se aplican después de que `run()` alcance su primer `yield`, por lo que el constructor y la inicialización anterior al yield se ejecutan primero. Los manejadores de señales y actualizaciones modifican ese estado reconstruido. Las consultas lo inspeccionan sin cambiar el estado durable; los validadores inspeccionan un estado reconstruido desechable antes de aceptar la actualización. Coloque los comandos durables de actividades, temporizadores y workflows hijos en `run()`, no en un manejador.

| Manejador | Forma admitida y resultado de un fallo |
| --- | --- |
| `@workflow.signal` | Función síncrona. Una excepción al aplicar la señal durante el replay hace fallar la ejecución del workflow. |
| `@workflow.update` | Función síncrona. Una excepción del manejador durante una actualización recién asignada hace fallar esa actualización. |
| `@workflow.update_validator` o `@update_method.validator` | Función síncrona o `async def` en el Worker. Una excepción rechaza la actualización antes de aceptarla. |
| `@workflow.query` | Función síncrona o `async def` en el Worker. Una excepción del manejador hace fallar la consulta, no la ejecución del workflow. |

La validación rechaza funciones de corrutina para señales y actualizaciones, y funciones generadoras o generadoras asíncronas para **todos** los tipos de manejadores decorados, incluidas las consultas y los validadores. Lanza `InvalidWorkflowDefinition` al definir, registrar o reproducir, también para manejadores heredados y herramientas sin conexión. Los envoltorios síncronos de señales y actualizaciones no pueden eludir las protecciones devolviendo valores asíncronos. Devolver valores generadores o generadores asíncronos se rechaza para cualquier tipo de manejador. Estas restricciones no prohíben el generador síncrono de `run()`.

Para una consulta enrutada por Server, el Worker espera explícitamente el resultado asíncrono bajo el plazo original de la consulta y su autoridad de claim/cancelación. Esa espera no concede un nuevo presupuesto ni permite un resultado después de perder la autoridad. Para la validación previa a la aceptación, el Worker también espera el resultado asíncrono del validador sobre un estado reconstruido desechable.

Los helpers locales síncronos no pueden esperar. `workflow.query_state()` rechaza un resultado asíncrono con `QueryFailed`, y `workflow.validate_update()` lo rechaza con `UpdateRejected`. Cierran las corrutinas devueltas en vez de filtrarlas como resultados de las operaciones.

### Contexto del workflow {#workflow-context}

`WorkflowContext`, pasado a `run`, ofrece operaciones deterministas:

| Método | Descripción |
|--------|-------------|
| `ctx.schedule_activity(type, args)` | Programa una actividad con opciones opcionales por llamada de reintentos y plazos |
| `ctx.start_timer(seconds)` | Espera duradera |
| `ctx.start_child_workflow(type, args)` | Inicia un workflow hijo con opciones opcionales de reintento y plazos |
| `yield [command, [...]]` | Espera un grupo determinista anidado de actividades, hijos, temporizadores o mixto en orden de entrada |
| `yield ctx.select({key: command, ...})` | Reanuda con el primer miembro confirmado duraderamente y conserva handles de los demás |
| `ctx.saga()` | Registra y ejecuta compensaciones duraderas de actividad en orden inverso |
| `ctx.side_effect(fn)` | Captura un valor no determinista |
| `ctx.get_version(change_id, min, max)` | Versionado seguro del código del workflow |
| `ctx.upsert_search_attributes(attrs)` | Actualiza atributos de búsqueda |
| `ctx.continue_as_new(*args)` | Reinicia el workflow con otra entrada |
| `ctx.now()` | Hora de inicio persistida del workflow, fija durante este run |
| `ctx.replay_now()` | Hora UTC segura para replay que avanza: el inicio del run en la entrada y después la hora registrada de cada paso duradero consumido |
| `ctx.random()` | Generador aleatorio con semilla |
| `ctx.uuid4()` | UUID determinista |
| `ctx.logger` | Logger silencioso durante la reproducción |

Antes de aumentar `min` en `ctx.get_version(...)` o eliminar una rama heredada, usa la [comprobación de uso de versiones](/docs/features/versioning/#check-version-usage) para localizar las ejecuciones abiertas que aún dependen de ella. Desde 2.56.0, `await client.workflow_version_usage(workflow_type, change_id, min_version)` la lee y devuelve un `WorkflowVersionUsagePage`; pasa su `next_cursor` como `cursor=` para la página siguiente.

### Limpieza por timeout y el presupuesto de historial {#timeout-cleanup-and-history-budget}

Python SDK 2.56.0 y posteriores fijan la
[limpieza activada por plazo](../features/timeouts.md#timeout-cleanup) al iniciar.
`Client.start_workflow()`, `signal_with_start()` y
`prepare_signal_with_start()` aceptan `timeout_cleanup_seconds`, que solo se
envía cuando está establecido, y `ctx.start_child_workflow()` lo acepta para un
workflow hijo. El SDK lanza `ValueError` para un margen fuera del intervalo de 1
a 86.400 segundos, o que no sea más corto que cada timeout que establezcas,
antes de enviar la solicitud. Cuando ningún worker activo de la cola anuncia la
limpieza por timeout, el inicio lanza `TimeoutCleanupNotSupported`, el
`422 timeout_cleanup_not_supported` del Server, con la cola en `task_queue`. Un
worker de Python anuncia la limpieza por timeout cuando se ejecuta con
`capabilities=["cooperative_cancellation"]`.

```python
handle = await client.start_workflow(
    workflow_type="orders.process",
    task_queue="orders",
    workflow_id=f"order-{order_id}",
    input=[order_id],
    execution_timeout_seconds=3600,
    timeout_cleanup_seconds=120,
)
```

`budget = yield ctx.history_budget()` devuelve el
[presupuesto de historial](../features/continue-as-new.md#history-budget) del
Server para la tarea de workflow actual como un `HistoryBudget`: `event_count`,
`size_bytes`, `fan_out`, `pressure`, `pressure_dimensions` y
`continue_as_new_recommended`. La primera ejecución registra la lectura en el
historial como un efecto secundario, y cada replay devuelve el valor
registrado, de modo que un bucle que continúa como nueva ejecución según la
recomendación continúa en la misma iteración en cada replay. Cada llamada
registra un evento.

### Compatibilidad de entrada y recuperación {#entry-compatibility-and-recovery}

**Soporte publicado.** El SDK Python 2.6.2 incorporó la protección de entrada descrita a continuación, con enrutamiento y recuperación en Server 2.9.9. Son las versiones mínimas para estas funciones; instale las versiones estables actuales para recibir correcciones de seguridad.

Antes de llamar a `run(ctx, *start_input)`, el worker vincula los argumentos registrados con la firma de entrada. Un argumento obligatorio ausente o una cantidad de argumentos incompatible provoca `WorkflowEntryArgumentsMismatchError` con motivo `workflow_entry_arguments_mismatch` antes de ejecutar el cuerpo. Los valores predeterminados solo rellenan argumentos omitidos. Las anotaciones de Python siguen sin imponerse: cambiar una anotación no valida ni convierte los datos registrados. Un `TypeError` lanzado después de entrar en un cuerpo normal o generador sigue siendo un fallo de aplicación.

El worker anuncia `workflow_entry_arguments_validation` automáticamente. Con un Server validado, la tarea fallida queda bloqueada para replay y la ejecución original permanece no terminal. Los runtimes anteriores pueden reintentar la tarea; el rechazo del SDK por sí solo no establece el contrato completo de recuperación.

Inspeccione la ejecución exacta con `await client.describe_workflow_run(workflow_id, run_id)` y el endpoint de depuración de la ejecución seleccionada. Tras restaurar un método de entrada compatible, use la ruta HTTP de reparación seleccionada del [procedimiento de recuperación](../failures-and-recovery.md#service-entry-recovery). `await client.repair_workflow(workflow_id)` y `handle.repair()` resuelven en cambio la ejecución actual de la instancia; ninguno acepta un argumento de run id. Conserve la entrada, el historial, el namespace, la cola, el build y los plazos originales. Para cambiar comandos, coloque `ctx.get_version` dentro de ese método compatible y valide el replay en frío mediante el [enrutamiento de definiciones](./worker-compatibility-routing.md#definition-fingerprint-evolution).

### Tiempo del workflow y esperas duraderas {#workflow-time-and-durable-waits}

Durante la reproducción del worker, `ctx.now()` devuelve la **hora de inicio
persistida del run**. No avanza tras una actividad, temporizador, señal ni otro
paso duradero. Las reproducciones en frío del mismo historial devuelven ese
mismo valor inicial. Un sucesor de continue-as-new tiene su propia hora de
inicio; no conserva el ancla del reloj de su predecesor.

La [implementación publicada de Python](https://github.com/durable-workflow/sdk-python/blob/150c6f6bc14e3516f75cc615b2f75f093ed84ea1/src/durable_workflow/workflow.py#L2594-L2601)
usa `WorkflowStarted.payload.timestamp` cuando existe y, si no, el valor
canónico `WorkflowStarted.recorded_at`. Si falta la hora persistida de
reproducción o no es válida, se produce un error explícito de reloj, no se lee
el reloj de pared del worker. Este es el contrato de inicio fijo acordado en
[SDK #146](https://github.com/durable-workflow/sdk-python/issues/146).

Espera una operación duradera en vez de repetir un bucle hasta que cambie `ctx.now()`:

```python
from durable_workflow import workflow


@workflow.defn(name="wait_without_clock_loop")
class WaitWithoutClockLoop:
    def run(self, ctx):
        started_at = ctx.now()
        yield ctx.start_timer(30)
        return {
            "run_started_at": started_at.isoformat(),
            "after_wait": ctx.now().isoformat(),
        }
```

La finalización duradera del temporizador reanuda el workflow. Las dos marcas
devueltas son la misma hora de inicio. Un bucle como `while ctx.now() < deadline`
no pasa a falso solo porque se activen temporizadores.

Para una demora relativa, usa `yield ctx.start_timer(seconds)` o
`yield ctx.sleep(seconds)`. Usa la [selección de la primera finalización](#first-completion-selection)
cuando el trabajo deba competir con un temporizador duradero. Configura
`execution_timeout_seconds` y `run_timeout_seconds` en
`client.start_workflow(...)` cuando Server deba aplicar un plazo al workflow,
incluso con los workers detenidos. Un tiempo de espera HTTP o de `get_result()`
solo limita esa petición local; no sustituye el plazo persistido del workflow.
Para conservar un plazo de aplicación en continue-as-new, pásalo explícitamente
como entrada sin sustituir el plazo de ejecución original de Server.

Para medir el tiempo transcurrido dentro de una invocación de actividad, lee
allí un reloj monotónico y devuelve la duración como resultado de la actividad.
Para un plazo UTC externo, haz que una actividad consulte el reloj externo
autoritativo y devuelva su decisión; el workflow reproduce ese resultado
registrado. Nunca compares marcas UTC con valores monotónicos ni restes
lecturas monotónicas de procesos o equipos diferentes. Restar `ctx.now()` no
mide ni el tiempo de procesamiento activo ni el tiempo real transcurrido en Python.

#### Reloj de replay que avanza {#advancing-replay-clock}

`ctx.replay_now()` es un reloj UTC adicional que avanza con el historial
consumido. Los SDK de Rust (`WorkflowContext::replay_now()`) y de PHP en modo
servicio (`WorkflowContext::replayNow()`) ofrecen el mismo reloj.

- En la entrada normal del workflow, antes de cualquier paso duradero, devuelve
  el inicio canónico del run (para un sucesor de redrive, el inicio del run original). Server 3.6.0 y versiones posteriores envían ese
  instante en cada tarea de workflow como `replay_clock`. Nunca se usan en su
  lugar las horas de inserción en el historial, de despacho ni de lease.
- Después de un paso duradero compatible devuelve la hora registrada de ese
  paso: actividades, temporizadores, workflows hijos, grupos validados y
  selecciones duraderas en todos los SDK.
- Una espera de condición marcada para el reloj de resolución v1 devuelve su
  instante de resolución registrado cuando una señal la satisface. Cualquier
  otra espera de condición satisfecha conserva el valor anterior. Una espera de
  condición que agota su tiempo devuelve la hora registrada de su temporizador
  de timeout. Consulta [Esperas de condiciones](#condition-wait-clock). Una
  espera de señal satisfecha en Rust (Rust SDK 4.32.0 y posteriores) también
  conserva el valor anterior, por el mismo motivo.
- Las lecturas repetidas entre pasos duraderos devuelven el mismo valor, y cada replay del run devuelve los mismos valores. No se garantiza que el reloj sea monótono: un límite demostrado posterior puede llevar una hora registrada anterior.

En Python, un grupo paralelo completado que solo contiene temporizadores
duraderos simples usa la hora de disparo registrada más reciente, con precisión
de milisegundos. En caso de empate, el reloj devuelve la hora registrada del
primer temporizador definido con su precisión original.

Las versiones publicadas de los SDK de PHP, Python y Rust y del ejecutor de
Workflow para workers externos devolvieron la misma hora de replay para un
grupo mixto de actividad y temporizador. Si las horas registradas se redondean
al mismo milisegundo canónico, el reloj devuelve la del primer elemento
definido con su precisión original. [Prueba de replay de las versiones publicadas](https://github.com/durable-workflow/.github/issues/215#issuecomment-7317452326)

Tras una selección duradera validada, todos los SDK y el ejecutor de Workflow
para workers externos devuelven la hora registrada de `SelectionResolved`. La
hora conserva toda su precisión cuando otro miembro termina más tarde. Se
necesita PHP SDK 3.36.0, Python SDK 2.30.0, Rust SDK 4.29.0 o Workflow 2.46.5;
las versiones anteriores informan que el reloj no está disponible después de
una selección.
[Verificación de PHP](https://github.com/durable-workflow/.github/issues/215#issuecomment-7309831205) · [Verificación de Python](https://github.com/durable-workflow/.github/issues/215#issuecomment-7317452326) · [Verificación de Rust](https://github.com/durable-workflow/.github/issues/215#issuecomment-7310763814) · [Verificación de Workflow](https://github.com/durable-workflow/.github/issues/215#issuecomment-7311923901)

##### Esperas de condiciones {#condition-wait-clock}

Lo que devuelve el reloj después de una espera de condición satisfecha depende
de si la espera está marcada para el reloj de resolución v1.

**Esperas marcadas.** Un worker que registra la capacidad
`condition_wait_resolution_clock` marca cada nueva espera de condición raíz que
abre con `condition_wait_resolution_clock_policy: "task_start_v1"`, cuando
Server lo permite en esa tarea de workflow. La apertura registra la política, y
cada reapertura de la misma espera la conserva. Una espera dentro de un ámbito
de cancelación o de una selección no se marca.

Cuando una señal satisface una espera marcada, la lectura posterior a la espera
devuelve el instante que Server fijó para esa resolución. Server lo fija cuando
crea la tarea de workflow para la señal o para la evaluación del predicado que
la sigue, antes de que se ejecute cualquier código del workflow. Conserva ese
instante a través de reintentos de sondeo, nuevos leases y reintentos de la
tarea, así que la primera ejecución puede leerlo. El worker confirma la espera
en la primera tarea que se ejecuta más allá de ella, y Server registra el mismo
instante en `ConditionWaitSatisfied`:

```json
{
  "condition_wait_resolution_clock": {
    "schema": "durable-workflow.condition-wait-resolution-clock/v1",
    "resolved_at": "2026-11-12T10:00:00.123456Z"
  }
}
```

El replay lee este payload, así que la primera ejecución, un worker de
reemplazo y un replay sin conexión del historial exportado leen el mismo
instante. El `recorded_at` del evento sigue registrando cuándo se insertó el
evento. En Server nativo, una actualización que satisface una espera marcada de
entrada ordenada usa el mismo instante mediante la resolución explícita de la
espera. Una actualización no mueve el reloj después de ninguna otra espera.

Una espera marcada conserva el valor anterior, y su satisfacción se registra
sin reloj, cuando no tiene ningún instante vinculado:

- un temporizador, el resultado de una actividad o cualquier otra tarea que no
  sea la señal de esa espera es la primera tarea que se ejecuta más allá de la
  espera;
- hay más de una espera marcada abierta cuando se concede el lease de la tarea;
- el instante fijado es anterior a la apertura de la espera.

Un despertar que deja el predicado en falso no registra ninguna satisfacción y
no mueve el reloj. Si el `condition_wait_resolution_clock` registrado está
presente pero no es válido, por ejemplo con una versión de esquema desconocida o
un `resolved_at` que no está en UTC canónico con seis dígitos fraccionarios, el
reloj no está disponible a partir de ese punto.

**Otras esperas satisfechas.** Una espera sin la política, y toda satisfacción
registrada sin el reloj, deja el reloj donde estaba: la lectura posterior a la
espera devuelve el valor que el workflow leyó justo antes, incluido un valor no
disponible. Esto es igual en la primera ejecución y en cada replay. Abarca los
historiales registrados antes del reloj v1, las esperas abiertas por workers o
Servers anteriores, un predicado que ya era verdadero y una espera que se
reabrió antes de satisfacerse. Sin el instante fijado, Server escribe
`ConditionWaitSatisfied` solo cuando se completa la tarea de workflow que evaluó
el predicado. Para entonces el código posterior a la espera ya se ha ejecutado,
así que la primera ejecución no puede leer esa hora.

**Timeouts.** Una espera de condición que agota su tiempo devuelve la hora
registrada de su `TimerFired` de timeout de condición. Server registra ese
evento cuando se dispara el temporizador, antes de la tarea de workflow que
reanuda el código, así que la primera ejecución y cada replay leen el mismo
instante. Un evento `ConditionWaitTimedOut` de Core solo se usa cuando lleva
ese mismo instante. Un timeout registrado en otro momento conserva el valor
anterior. Eso incluye una espera de entrada ordenada, cuyo worker escribe el
timeout cuando se completa su tarea.

**Versiones.** El reloj de las esperas marcadas necesita PHP SDK 3.39.0, Python
SDK 2.32.0 o Rust SDK 5.1.0, con Server nativo 3.34.0 o Workflow 2.48.0. La
regla del timeout y la regla del valor anterior necesitan PHP SDK 3.37.0,
Python SDK 2.31.0 o Rust SDK 4.31.0. El reloj versionado del ejecutor de Workflow
para workers externos sigue las mismas reglas. La ejecución integrada en
Workflow 2.48.0 registra el mismo `condition_wait_resolution_clock` cuando se
satisface una espera de condición raíz, en el instante que lee
`Workflow::now()`, así que un SDK de servicio que reproduce ese historial lee el
mismo valor. Los historiales integrados anteriores no tienen reloj registrado, y
los SDK de servicio conservan el valor anterior después de esas esperas.

**Pools de workers mixtos.** Un run que registra la política o un reloj de
resolución necesita la capacidad `condition_wait_resolution_clock` para sus
tareas de workflow, consultas y validaciones de actualizaciones, también
después de importar un historial integrado con un reloj registrado. Mientras la
cola de tareas del run no tenga ningún worker activo con esa capacidad para su
tipo de workflow, la tarea espera y los diagnósticos del run informan
`condition_wait_resolution_clock_worker_unavailable`. Actualiza todas las
réplicas de Server que atienden la cola antes de desplegar workers que escriban
la política. En Workflow, ejecuta `php artisan migrate` y actualiza primero
todas las réplicas de Core.

**Al actualizar.** Una espera conserva la elección registrada al abrirse, así
que los runs en curso se reproducen sin cambios. Después de actualizar, una
espera satisfecha por una señal que abre un worker con esa capacidad devuelve
su instante de resolución en lugar del valor anterior. Las versiones de Python
anteriores a 2.31.0 informan que el reloj no está disponible después de una
espera de condición. Las versiones de PHP anteriores a 3.37.0 y las de Rust
anteriores a 4.31.0 reproducen la hora de `ConditionWaitSatisfied`, que su
primera ejecución no podía leer. Un workflow en ejecución que ramifica según la
lectura posterior a una espera de condición toma la otra rama cuando hace
replay con una regla distinta. Pon ese código detrás de una comprobación de
versión o drena primero esos runs.
[Caso de conformidad compartido](https://github.com/durable-workflow/.github/tree/main/conformance/replay-clock) ·
[Verificación publicada](https://github.com/durable-workflow/.github/pull/526#issuecomment-7357693913)

Por eso un bucle con plazo alrededor de un temporizador duradero termina, y la
diferencia entre lecturas después de dos pasos duraderos mide el tiempo
transcurrido registrado entre ellos:

```python
from datetime import timedelta

from durable_workflow import workflow


@workflow.defn(name="poll_until_deadline")
class PollUntilDeadline:
    def run(self, ctx):
        deadline = ctx.replay_now() + timedelta(minutes=10)
        while ctx.replay_now() < deadline:
            yield ctx.schedule_activity("check_status", [])
            yield ctx.start_timer(60)
        return "deadline reached"
```

Cuando el SDK no puede demostrar la hora, `ctx.replay_now()` lanza
`ReplayClockUnavailable` en lugar de usar cualquier otra hora:

- en la entrada con una tarea sin portador: Servers anteriores a 3.6.0, o un run
  cuyo inicio Server no puede demostrar;
- después de operaciones en línea y locales, como efectos secundarios,
  marcadores de versión, actualizaciones de memo y de atributos de búsqueda, y
  actividades locales. Siguen sin estar disponibles hasta que Core defina una
  hora persistida para esos pasos;
- después de otros modos de grupo y en ámbitos de cancelación;
- después de una espera de condición satisfecha cuyo reloj de resolución
  registrado está presente pero no es válido;
- en handlers de consulta: siempre en PHP, y en Python y Rust salvo que el historial consultado termine en un límite escalar compatible (los límites agrupados no dan hora de consulta).

Un `ReplayClockUnavailable` no gestionado hace fallar el workflow como
cualquier otra excepción.

##### Las lecturas del reloj tras pasos en línea no son portables {#inline-step-clock-reads}

Los pasos en línea son los efectos secundarios, los marcadores de versión, las
actualizaciones de memo y de atributos de búsqueda, y las actividades locales.
Hasta que Core defina una hora persistida para ellos, una lectura del reloj
inmediatamente después de uno de ellos no es portable entre runners ni en
flotas mixtas:

- Los SDK en modo servicio (el SDK de PHP, Python y Rust) informan ahí el reloj
  como no disponible.
- En el motor integrado, `Workflow::now()` pasa a la hora registrada del paso.
- En el runner de workers externos (el `WorkflowFiberRunner` del protocolo de
  workers del paquete integrado, que los workers PHP externos usan a través del
  bridge), los efectos secundarios, las actualizaciones de memo y de atributos
  de búsqueda y los marcadores de versión se comportan igual: una primera
  ejecución conserva la hora del límite anterior, mientras que un replay lee la
  hora registrada del paso. En los marcadores de versión esta divergencia se
  mantiene a propósito: sustituir el fixture de replay fijado
  `repeated-version-legacy-clock-boundaries` cambiaría la salida del replay de
  los runs que ya están en curso.
- Por eso la lectura difiere siempre que la primera ejecución se hizo en el
  runner de workers externos, incluso en una flota formada solo por workers
  externos, y siempre que un run pueda pasar de un runner a otro, porque las
  primeras ejecuciones integradas y externas leen horas distintas.

No dependas de una lectura del reloj inmediatamente después de un paso en
línea: lee el reloj después del siguiente paso duradero.

Python y Rust reconstruyen el workflow a partir del historial para responder a
una consulta o a una validación de actualización previa a la aceptación. Si el
workflow reconstruido lee el reloj en la entrada y la tarea no tiene
`replay_clock` (los Servers anteriores a 3.30.0 nunca lo
envían en esas tareas), la consulta o la validación falla en lugar de responder
con un estado que la tarea de workflow nunca calculó. El SDK de PHP nunca
reconstruye el cuerpo del workflow para consultas ni actualizaciones.

El replay sin conexión (`replay()`, `Replayer.replay()`, `replay_history()`) recibe el objeto de la tarea como `replay_clock_entry`. El `WorkflowEnvironment` en memoria no proporciona portador, así que allí las lecturas en la entrada no están disponibles.

**Estado de publicación.** El valor de entrada (los tres SDK) y la regla para consultas y validaciones (Python y Rust) llegan en el SDK de PHP 3.32.0, el SDK de Python 2.24.0 y el SDK de Rust 4.25.0
y requieren Server 3.6.0 o posterior. El portador en las tareas de consulta y
validación llega en Server 3.30.0. El runner del protocolo de workers del paquete
integrado (`WorkflowFiberRunner`) acepta el portador a partir de Workflow 2.42.0:
cuando el código que construye el runner se lo pasa, `Workflow::now()` en la
entrada devuelve el inicio canónico de la ejecución. Las versiones anteriores de
los SDK informan la entrada como no disponible.

**Actualización.** Un workflow en ejecución cuyo código se ramifica según si la
lectura de entrada no está disponible, por ejemplo capturando
`ReplayClockUnavailable`, toma la otra rama en el replay después de la actualización, durante un despliegue gradual que mezcla workers antiguos y nuevos, o tras actualizar Server a 3.6.0. Pon ese código detrás de `ctx.get_version(...)` o deja que esos
runs terminen antes. `ctx.now()` conserva su hora de inicio fija, así que los
runs que lo leen se reproducen sin cambios.

#### Diferencias entre los relojes de los SDK {#clock-differences-across-sdks}

Estas API son deterministas cuando existen, pero no comparten un único reloj:

| Interfaz de autoría | Llamadas repetidas y pasos duraderos | Sucesor de continue-as-new |
| --- | --- | --- |
| PHP en modo servicio `WorkflowContext::replayNow()` | Devuelve la hora registrada en los pasos compatibles. | Empieza en el inicio propio del run sucesor. |
| Python `ctx.now()` | Fija la hora de inicio persistida de este run, incluso después de un temporizador o actividad. | Usa el ancla inicial del run sucesor. |
| Python `ctx.replay_now()` | Empieza en el inicio del run y avanza a la hora registrada de cada paso consumido compatible. Consulta [Reloj de replay que avanza](#advancing-replay-clock). | Empieza en el inicio propio del run sucesor. |
| Rust en modo servicio `WorkflowContext::replay_now()` | Devuelve la hora registrada en los pasos compatibles. | Empieza en el inicio propio del run sucesor. |

Los relojes del modo servicio comparten un contrato. Si portas un workflow desde
la biblioteca Laravel integrada, ten en cuenta que su `Workflow::now()` también pasa a la hora registrada de un paso en línea
como un efecto secundario, donde los relojes del modo servicio informan la hora
como no disponible, así que esa lectura no es portable (consulta
[Las lecturas del reloj tras pasos en línea no son portables](#inline-step-clock-reads)).
También pasa a la hora de resolución de una espera de condición satisfecha. Los
relojes del modo servicio leen esa hora solo cuando la satisfacción registra un
reloj de resolución v1, y en caso contrario conservan el valor anterior (consulta
[Esperas de condiciones](#condition-wait-clock)). Traslada la operación duradera y la política de plazos en
lugar de suponer que todos los helpers de reloj se comportan igual.

#### Ordena eventos emitidos mediante secuencias {#order-emitted-events-with-sequence-values}

Una marca temporal del workflow no es una clave de orden de eventos. Los
eventos de Python marcados con `ctx.now()` pueden tener todos la misma hora.
Usa [offsets de Workflow Streams](./workflow-streams.md) o un contador
determinista local al workflow. Combina un contador local al run
con `run_id`; pásalo explícitamente por continue-as-new si la aplicación
necesita una secuencia lógica única. Los streams o runs independientes no
obtienen un orden global a partir de sus marcas temporales.

Las lecturas repetidas de `ctx.replay_now()` entre pasos duraderos también devuelven un único valor, así que tampoco lo uses para ordenar eventos.

### Reintentos y plazos de actividades {#activity-retries-and-timeouts}

Desde Native Server 3.35.0, las actividades remotas recién programadas sin plazo de inicio a fin, de programación a fin ni de heartbeat tienen un plazo predeterminado de una hora por intento. Consulta la [configuración del namespace y las reglas de plazos](./activity-options.md#default-remote-activity-deadline). Sin una política de reintentos, una actividad tiene [un solo intento](./activity-options.md#default-attempts).

Usa `ActivityRetryPolicy` y argumentos de plazo en `ctx.schedule_activity(...)`
cuando una llamada necesite otro presupuesto o límite que el intento único
predeterminado:

```python
from durable_workflow import ActivityRetryPolicy

receipt = yield ctx.schedule_activity(
    "process_payment",
    [validated],
    retry_policy=ActivityRetryPolicy.exponential(
        max_attempts=4,
        initial_interval_seconds=1,
        backoff_coefficient=2,
        maximum_interval_seconds=30,
        non_retryable_error_types=["ValidationError"],
    ),
    start_to_close_timeout=120,
    schedule_to_close_timeout=300,
    heartbeat_timeout=15,
)
```

`ActivityRetryPolicy.exponential(...)` (Python SDK 2.18.0 y posteriores) genera las esperas con un intervalo máximo predeterminado de 60 segundos. Con nueve intentos en total, los reintentos esperan `1, 2, 4, 8, 16, 32, 60, 60` segundos. Pasa un `maximum_interval_seconds` finito para elegir otro límite; se rechazan `None`, los infinitos y NaN. El constructor `ActivityRetryPolicy(...)` mantiene su comportamiento anterior: si se omite `maximum_interval_seconds` o se pasa `None`, no se aplica ningún límite. Las esperas generadas se registran con la actividad programada, por lo que los historiales registrados con versiones anteriores del SDK se reproducen con sus esperas originales. Para una actividad local, pasa `ActivityRetryPolicy.exponential(...).to_dict()` como `retry_policy`.

`start_to_close_timeout` limita un intento desde que el worker lo inicia.
`schedule_to_close_timeout` limita la actividad completa entre todos sus intentos.
`heartbeat_timeout` exige a actividades largas llamar a
`activity.context().heartbeat(...)` antes de vencer el intervalo. La política
queda fijada en la ejecución duradera al programar; despliegues posteriores no
cambian intentos ya en curso.

`ctx.schedule_activity(..., queue="payments-v2")` selecciona la cola de una nueva ejecución de actividad. Las actividades ya registradas, sus reintentos y tareas reparadas conservan la cola original. Cambiar `Worker.task_queue` no traslada esas tareas ni la cola de workflow de las ejecuciones existentes. Mantén disponible el grupo antiguo compatible hasta tener en cuenta todas las dependencias; consulta las [colas de actividad registradas](./task-matching-dispatch.md#recorded-activity-queues).

### Reglas de determinismo {#determinism-rules}

El código se reproduce desde historial. No debe realizar directamente operaciones
no deterministas:

- Sin E/S (HTTP, lecturas de archivos, consultas de base)
- Sin `datetime.now()` ni `time.time()`; usa `ctx.now()` solo como ancla fija del inicio del run y temporizadores duraderos para esperar.
- Sin `random.random()`; usa `ctx.random()`
- Sin `uuid.uuid4()`; usa `ctx.uuid4()`

Todo no determinismo debe pasar por el contexto o capturarse con `ctx.side_effect()`.

#### Bloques finally y gestores de contexto {#workflow-cleanup}

**SDK 2.12.2 y posteriores.** Una suspensión no equivale a salir del workflow.
Al descartar una reproducción suspendida, Python puede ejecutar los bloques
`finally` y las salidas de `with`. El SDK descarta los comandos duraderos y los
mensajes de `ctx.logger` producidos únicamente por ese descarte; las consultas
observan el estado en el comando pendiente. La finalización real, un fallo o
la cancelación cooperativa ejecutan la limpieza mediante el historial normal;
la reproducción en frío utiliza los resultados registrados.

Evita operaciones de E/S directas en esos bloques. Programa la limpieza externa
como una actividad con `yield ctx.schedule_activity(...)` y envuélvela en
`with ctx.cancellation_shield():` si debe terminar tras la cancelación cooperativa.

### Ejecución en paralelo {#fan-out}

Produce una lista de comandos para ejecutarlos concurrentemente:

```python
@workflow.defn(name="fan-out-example")
class FanOutWorkflow:
    def run(self, ctx, *args):
        items = args[0]

        # Nested lists may mix activities, children, and timers.
        results = yield [
            ctx.schedule_activity("process_item", [items[0]]),
            [
                ctx.start_child_workflow("process-batch", [items[1:]]),
                ctx.start_timer(1),
            ],
        ]

        return results  # same nested shape and input order
```

El worker emite un comando normal por hoja duradera con campos estables
compartidos `parallel_group_*` y la ruta completa de fuera hacia dentro. El
historial puede cerrar miembros en cualquier orden; la reproducción asocia
resultados y fallos por posición duradera de entrada. Ignora entregas terminales
exactamente duplicadas. Tanto el historial pendiente tras reiniciar como el
completado reconstruyen el mismo grupo sin reprogramar trabajo terminado.

### Selección de la primera finalización {#first-completion-selection}

Usa `ctx.select()` cuando dos miembros independientes deban iniciarse a la
vez pero el workflow pueda avanzar en cuanto uno de ellos se complete. Native
Server solo admite los pares que lista en `selection_member_pairs`, como una
actividad y un temporizador o una condición y un temporizador, y rechaza las
demás formas; consulta
[pares de selección](../features/concurrency.md#selection-pairs):

```python
selected = yield ctx.select({
    "resolver": ctx.schedule_activity("resolve-request", [request_id]),
    "deadline": ctx.start_timer(2),
})

if selected.key == "deadline":
    yield selected.handles["resolver"].cancel()
    return {"status": "timed_out"}

yield selected.handles["deadline"].cancel()
return {"status": "resolved", "value": selected.result()}
```

`SelectionResult` incluye clave estable, índice de entrada, tipo de operación,
identidad duradera y resultado tipado del ganador, y todos los
`DurableOperationHandle`. `yield handle.await_result()` espera después a un no
ganador; `yield handle.cancel()` registra una petición explícita sin resultado.
Solo `SelectionOperationCancelled` confirmado demuestra que ganó la cancelación.
La reproducción avanza tras una petición sin marcador y `await_result()` sigue
devolviendo la finalización que se confirmó primero. Consume el ganador
persistido aunque un historial posterior contenga antes otra finalización.
Entregas externas duplicadas o desordenadas no sustituyen un ganador confirmado.

### Compensación de sagas {#saga-compensation}

```python
def forward(saga):
    flight = yield ctx.schedule_activity("trip.reserve-flight", [])
    saga.add_compensation("trip.cancel-flight", [flight])

    hotel = yield ctx.schedule_activity("trip.reserve-hotel", [])
    saga.add_compensation("trip.cancel-hotel", [hotel])

    yield ctx.schedule_activity("trip.charge", [])
    return {"status": "booked"}

return (yield from ctx.saga().run(forward))
```

Tras un fallo, la saga ejecuta comandos normales de actividad secuencialmente en
orden inverso al registro. `cancel_workflow` terminal no reanuda para compensar.
El auxiliar se detiene en el primer fallo de compensación.
`SagaCompensationFailed` conserva el fallo inicial, el de compensación, el tipo
de actividad y el orden determinista como diagnósticos estructurados.

### Workflows hijos {#child-workflows}

```python
from durable_workflow import ChildWorkflowRetryPolicy

result = yield ctx.start_child_workflow(
    "child-workflow-type",
    [{"input": "data"}],
    task_queue="child-queue",
    parent_close_policy="terminate",
    retry_policy=ChildWorkflowRetryPolicy(
        max_attempts=3,
        initial_interval_seconds=2,
        backoff_coefficient=2,
        non_retryable_error_types=["ValidationError"],
    ),
    execution_timeout_seconds=600,
    run_timeout_seconds=120,
)
```

`execution_timeout_seconds` limita la ejecución lógica del hijo entre reintentos
y continue-as-new. `run_timeout_seconds` limita cada intento. La espera progresiva
de reintento se aplica tras fallar el hijo. Los comandos de inicio inválidos son
errores de protocolo y no se reintentan como intentos del hijo.

Pasa `workflow_id="order-42-shipment"` para dar al hijo ese ID en lugar de uno
asignado por el Server. El ID tiene de 1 a 128 letras ASCII, dígitos o `._:-`,
y no es `.` ni `..`; cualquier otro valor lanza `ValueError`. El Server debe
anunciar `child_workflow_explicit_id`; si no, el worker hace fallar la tarea de
workflow con `child_workflow_explicit_id_unavailable` antes de enviar nada. Un
ID que ya nombra un workflow del namespace se rechaza con
`409 child_workflow_id_unavailable`. El replay rechaza un ID cambiado con
`child_workflow_id_changed`. Consulta
[Workflows hijos](../features/child-workflows.md#child-options).

### Continue-as-new {#continue-as-new}

En workflows largos, usa continue-as-new para reiniciar el historial:

```python
from durable_workflow import ContinueAsNew

@workflow.defn(name="polling-workflow")
class PollingWorkflow:
    def run(self, ctx, *args):
        iteration = args[0] if args else 0

        result = yield ctx.schedule_activity("poll_source", [])

        if result.get("done"):
            return result

        # Continue with incremented iteration
        return ContinueAsNew(arguments=[iteration + 1])
```

## Definir actividades {#defining-activities}

Las actividades son funciones asíncronas con `@activity.defn`. Pueden realizar
E/S libremente, a diferencia de los workflows.

```python
from durable_workflow import activity

@activity.defn(name="send_email")
async def send_email(to: str, subject: str, body: str) -> dict:
    # Activities can do I/O: HTTP calls, database queries, etc.
    response = await some_email_client.send(to=to, subject=subject, body=body)
    return {"message_id": response.id, "sent": True}
```

`name` es la clave compartida entre lenguajes. Un workflow PHP puede programar
`"send_email"` y un worker Python recogerla, y viceversa.

### Contexto de actividad {#activity-context}

Accede a metadatos y latidos dentro de la actividad con `activity.context()`:

```python
@activity.defn(name="long_running_task")
async def long_running_task(items: list) -> dict:
    ctx = activity.context()

    print(f"Attempt #{ctx.info.attempt_number}")
    print(f"Task queue: {ctx.info.task_queue}")

    for i, item in enumerate(items):
        # Check for cancellation
        if ctx.is_cancelled:
            return {"partial": True, "processed": i}

        await process(item)

        # Heartbeat to keep the task alive
        await ctx.heartbeat({"progress": i + 1, "total": len(items)})

    return {"processed": len(items)}
```

#### Identidad de la ejecución lógica de una actividad {#activity-identity}

Python SDK 2.15.0 y posteriores exponen el campo opcional de solo lectura
`activity.context().info.activity_execution_id`. Identifica una ejecución
lógica de actividad a través de sus reintentos. `info.workflow_id` e
`info.run_id` identifican la instancia de workflow y la ejecución a las que
pertenece. Use el ID de ejecución lógica como clave de idempotencia del
servicio externo. Los ID de tarea y de intento cambian al reintentar y no
deben sustituirlo.

Los ID de ejecución ausentes, no válidos o en blanco siguen siendo `None`,
también en claims antiguos. Las cadenas recibidas que no están en blanco
conservan su escritura exacta. Si una operación requiere esta clave, rechácela
antes del efecto externo cuando el ID no esté disponible. Las actividades
dirigidas a una sesión usan la identidad de su claim ordinario. Las actividades
locales preparadas usan el ID de ejecución de su recibo de admisión validado.
Las actividades locales inline no tienen un ID de ejecución admitido y exponen
`None`, aunque conservan los ID del workflow y de la ejecución padre. Los mocks
sin Server no crean identidad de actividad de Server.

Consulte el ejemplo de modo servicio en la [guía del SDK sobre el helper de claves de idempotencia y la identidad de actividad](https://python.durable-workflow.com/sdk-reference/#activity-execution-identity).
Asigne sufijos de operación estables a las distintas operaciones externas y
asegúrese de que el servicio de destino respeta la clave. Un ID de ejecución
es metadato público, no una prueba de un claim activo ni una autorización para
un efecto externo. Mantenga las credenciales, el fencing del intento actual
y la reconciliación de resultados. El [recibo de reintento ordinario con el paquete publicado](https://github.com/durable-workflow/.github/issues/211#issuecomment-6869562527)
vincula Python SDK 2.17.2 con Server nativo 3.9.2. Demuestra que los ID de
ejecución lógica de actividad, instancia de workflow y ejecución de workflow
se mantienen estables, mientras los ID de tarea y de intento son distintos
entre los intentos 1 y 2. El comportamiento local y de
sesión mantiene su alcance definido por separado. Consulte las
[garantías de ejecución](../constraints/execution-guarantees.md#service-activity-identity)
para el contrato de idempotencia compartido.

#### Política de reintentos recibida e intento original {#activity-retry-metadata}

Requiere Python SDK **2.12.0 o posterior**. `info = activity.context().info`
expone el `attempt_number` original y una instantánea inmutable `retry_info`.
`info.retry_info.policy()` devuelve una copia nueva, incluidos los campos desconocidos.

Una política ausente y `retry_policy: null` en la raíz tienen un límite
desconocido. `policy_provided` las distingue (`False` y `True`).
Un objeto de política recibido con `max_attempts: null` indica explícitamente
intentos ilimitados: `is_unlimited()` devuelve `True` y `max_attempts()`
sigue siendo `None`. Con un límite entero positivo, `max_attempts()` devuelve
el límite e `is_last_configured_attempt()` lo compara con el intento original.
Si el límite es desconocido, la comprobación del último intento devuelve `None`.

La comprobación describe el presupuesto recibido. La cancelación, los plazos,
el cierre del workflow y los errores no reintentables pueden terminar antes.
Los callbacks remotos ordinarios y supervisados reciben la instantánea original.
Los callbacks locales inline y preparados no heredan la política remota del padre.

```python
from durable_workflow import activity


@activity.defn(name="inspect_retry_budget")
async def inspect_retry_budget() -> dict:
    retry = activity.context().info.retry_info
    return {
        "attempt": retry.attempt_number,
        "max_attempts": retry.max_attempts(),
        "last_configured_attempt": retry.is_last_configured_attempt(),
    }
```

#### Enviar una señal a la ejecución original {#signal-originating-run}

`info.workflow_id` e `info.run_id` conservan las identidades originales recibidas
y pueden ser `None`. Los callbacks locales solo heredan identidades conocidas
del padre. El SDK nunca las sustituye por un ID de tarea. Pase un cliente de la
aplicación autorizado a este helper; el handle queda vinculado al run original:

```python
from durable_workflow import Client, activity


async def signal_originating_run(client: Client, business_event_id: str) -> dict:
    info = activity.context().info
    if info.workflow_id is None or info.run_id is None:
        raise RuntimeError("This activity has no known originating workflow run")
    handle = client.get_workflow_handle(info.workflow_id, run_id=info.run_id)
    return await handle.signal(
        "payment_recorded",
        [business_event_id],
        request_id=f"payment-recorded:{business_event_id}",
    )
```

Mantenga `business_event_id` estable entre reintentos y mantenga la clave
completa dentro de 255 caracteres Unicode. En el Server nativo 3.9.2 y
posteriores, un reintento con la misma clave y argumentos devuelve el recibo
original en lugar de registrar otra señal. La misma clave con otros argumentos
lanza `SignalFailed` con `reason == "request_id_conflict"`, y no se registra
nada. Los Server anteriores no conservan estas claves en todas las rutas de
señales. Procese los eventos de negocio de forma idempotente y reconcilie las
entregas inciertas. Consulte la
[referencia canónica de actividades](https://python.durable-workflow.com/reference/activity/)
y [claves de comando de señales y actualizaciones](./server-api-reference.md#command-keys).

### Peticiones de heartbeat {#activity-heartbeat-requests}

Para actividades remotas, llame a `await ctx.heartbeat(...)` durante trabajo de actividad acotado, con suficiente antelación a `heartbeat_timeout`. La primera ventana empieza al reclamar la actividad en el entorno de ejecución, antes de que Python reciba la tarea. Cada heartbeat registrado usa el momento en que lo registra el entorno, no cuando su respuesta llega a Python. Las pausas, la latencia y los reintentos de transporte consumen el presupuesto. Siga las [recomendaciones de cadencia](../features/heartbeats.md#heartbeat-cadence-and-receipts).

La llamada directa a `Client.heartbeat_activity_task()` usa la `TransportRetryPolicy` configurada. Tras esa política, los errores de transporte pueden propagarse como `httpx.TransportError`, y los rechazos HTTP se convierten en excepciones del SDK, como `ServerError`. Son reintentos HTTP, no otro intento de actividad ni más tiempo para el heartbeat. `ActivityContext.heartbeat()` puede lanzar `ActivityCancelled` cuando el worker indica a la actividad que se detenga. Cuando la supervisión cooperativa de procesos está activada, los fallos de heartbeat o de titularidad pueden detener o abandonar el callback. No suponga que todos los fallos vuelven a un bloque de captura ni que la limpieza siempre se ejecuta.

No suprima fallos de heartbeat o de titularidad para seguir haciendo trabajo externo o informar de éxito.

#### Reanudar tras un heartbeat confirmado {#resume-activity-checkpoint}

Cuando el worker y el servidor admiten la versión 1 de reanudación por heartbeat, un heartbeat con datos de la aplicación puede guardar un punto de control para la ejecución lógica de la actividad. Al empezar un reintento, usa `ctx.last_heartbeat_checkpoint()` para leer la instantánea fija y su hora de confirmación original. Un intento compatible sin datos guardados devuelve `None`. Un contexto incompatible indica `ActivityHeartbeatResumeUnavailable`.

Si se pierde la confirmación, reanuda desde el estado que guardó el servidor. La política de reintentos y los plazos siguen vigentes. Usa claves de idempotencia estables y verifica el recibo del proveedor antes de repetir una operación externa. La operación externa se confirma por separado. [Reintentos de actividades e idempotencia](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [Ejemplo de punto de control del SDK](https://github.com/durable-workflow/sdk-python/blob/2.24.0/examples/checkpointed_batch.py).

Si una operación externa exige titularidad exclusiva, haz que el proveedor rechace los tokens de cercado obsoletos.

### Rechazo de heartbeats y salida del callback {#heartbeat-refusals-and-callback-exit}

En **Python SDK 2.9.0**, `ctx.heartbeat()` y `ctx.heartbeat_sync()` lanzan `ActivityLeaseAuthorityLost` cuando una respuesta de heartbeat indica `can_continue=false`. La excepción conserva el motivo original del Server, como `activity_deadline_elapsed`, `attempt_closed` o `run_closed`. Una solicitud de cancelación lanza `ActivityCancelled`. Consulte la [validación del SDK publicado](https://github.com/durable-workflow/sdk-python/issues/186#issuecomment-6361330674).

El heartbeat que observa el rechazo es un punto de salida cooperativa. Detenga el trabajo externo y propague la excepción; no la capture para devolver un resultado correcto. El código que nunca envía heartbeats puede seguir ejecutándose hasta retornar. Un heartbeat auxiliar no puede interrumpir por la fuerza una llamada bloqueada de una biblioteca: use plazos finitos de E/S y el mecanismo de cancelación de la propia llamada.

La plaza física de actividad permanece ocupada hasta que sale el callback/hilo. Perder la autoridad del intento no libera ese hilo para otro trabajo, y el worker no publica un resultado tardío del intento cerrado. Aplicar el timeout del runtime y detener el código de la aplicación son límites distintos. Consulte los [timeouts de actividad](../features/timeouts.md#activity-timeouts) y la [guía del hilo auxiliar](#heartbeat-helper-thread).

### Errores no reintentables {#non-retryable-errors}

Lanza `NonRetryableError` para fallar sin reintentos:

```python
from durable_workflow import NonRetryableError

@activity.defn(name="validate")
async def validate(data: dict) -> dict:
    if "required_field" not in data:
        raise NonRetryableError("Missing required_field")
    return data
```

### Errores de negocio terminales {#terminal-business-errors}

`non_retryable_error_types` compara exactamente el nombre corto (`exception_type`) o el nombre de clase cualificado (`exception_class`) de la excepción **exterior**. Por ejemplo, `ValidationError` no coincide con `SpecificValidationError`, aunque sea una subclase. Una entrada cualificada como `app.errors.ValidationError` debe coincidir con la clase registrada. La política no recorre subclases ni causas. `raise RuntimeError(...) from NonRetryableError(...)` comunica el `RuntimeError` exterior y puede seguir reintentándose.

Al convertir una excepción de negocio conocida, lance `NonRetryableError` como excepción exterior y conserve la causa original de Python mediante `cause=error`. Esto marca el fallo de actividad como no reintentable sin depender de una lista de nombres. No hace fallar automáticamente el workflow completo: este recibe `ActivityFailed` cuando no quedan reintentos, por una negativa no reintentable o por agotar el presupuesto de intentos.

```python
from durable_workflow import ActivityFailed, NonRetryableError, activity, workflow

@activity.defn(name="validate_order")
async def validate_order(order: dict) -> dict:
    try:
        if order.get("amount", 0) <= 0:
            raise ValueError("amount must be positive")
    except ValueError as error:
        raise NonRetryableError("Order validation failed", cause=error) from error
    return order

@workflow.defn(name="place_order")
class PlaceOrderWorkflow:
    def run(self, ctx, order: dict):
        try:
            yield ctx.schedule_activity("validate_order", [order])
        except ActivityFailed as failure:
            if (
                failure.activity_type != "validate_order"
                or failure.exception_type != "NonRetryableError"
                or not failure.non_retryable
            ):
                raise
            return {"order_id": order["id"], "status": "rejected"}
        return {"order_id": order["id"], "status": "accepted"}
```

Con la entrada `{"id": "order-123", "amount": 0}`, la actividad falla una vez y el workflow completa normalmente con `status: rejected`. Maneje solo el fallo de negocio previsto; el ejemplo vuelve a lanzar los demás. Continúe con otros pasos durables si lo requiere su flujo. Un `ActivityFailed` no capturado hace fallar el workflow. Conservar la causa Python no significa que la política examine esa cadena ni que todos los SDK expongan un objeto de causa idéntico.

### Causas de fallos de actividad {#activity-failure-causes}

Python SDK **2.45.0** y posteriores pueden informar por qué falló una actividad con una cadena de causas portables. Encadena registros `FailureCause` bajo la `ActivityFailure` con `raise ... from`, primero la causa inmediata:

```python
from durable_workflow import ActivityFailure, FailureCause

busy = FailureCause(
    "ledger.storage_busy", "Storage busy",
    cause=FailureCause("ledger.connection_reset", "Connection reset"),
)
raise ActivityFailure("ledger.limit_exceeded", "The ledger limit was exceeded") from busy
```

El código de workflow las lee de `ActivityFailed.causes`, una tupla de valores `ActivityFailureCause` con `failure_type` y `message`:

```python
try:
    yield ctx.schedule_activity("post-ledger", [entry])
except ActivityFailed as error:
    for cause in error.causes:  # immediate cause first
        reasons.append(f"{cause.failure_type}: {cause.message}")
```

El worker envía causas solo cuando el Server anuncia la capacidad `activity_failure_cause_chain`, que requiere el Server nativo 3.54.0 o posterior con `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. La lista termina en el primer eslabón que no es una `FailureCause` y en la primera causa que no cabe en los límites anunciados. Las cadenas nunca se recortan ni se truncan. Si el Server rechaza la lista, el worker informa el mismo fallo una vez más sin causas. Las causas nunca cambian el tipo informado, la marca `non_retryable`, los detalles ni la decisión de reintento, así que incluir el tipo de una causa en `non_retryable_error_types` no tiene efecto.

Los workers de workflow registran `activity_failure_cause_chain_reader`. Actualízalos antes de activar el ajuste del Server. Una ejecución que guarda causas solo se exporta como sobre portable: `client.export_portable_history(workflow_id, run_id)` lo solicita y lo verifica, y `Replayer.replay()` lo reproduce. `export_history()` lanza `PortableHistoryExportRequired` para una ejecución así. Consulta el orden de despliegue en [Cadenas de causas de fallos de actividad](../failures-and-recovery.md#activity-failure-cause-chains).

### Actividades síncronas y asíncronas {#activity-execution}

Las actividades remotas normales con `def` se ejecutan en un grupo de hilos
dedicado, limitado por `max_concurrent_activity_tasks`. Cada función conserva
su contexto de actividad. El sondeo, las tareas de workflow y los heartbeats del
worker pueden avanzar mientras una función está bloqueada. Las actividades con
`async def` se ejecutan en el bucle de eventos y deben usar E/S no bloqueante;
una llamada bloqueante dentro de una función asíncrona también bloquea ese bucle.

Desde una función síncrona, llame a
`activity.context().heartbeat_sync(details)` para enviar el progreso mediante
el bucle de eventos responsable, con la identidad original de la tarea, el
intento y el worker. Las funciones asíncronas usan
`await activity.context().heartbeat(details)`.

Cancelar una espera no detiene un hilo de Python que ya está ejecutándose. Su
slot físico permanece ocupado hasta que la función retorna, y un retorno tardío
no envía ningún resultado después de la cancelación. Si una función sigue
ejecutándose tras `shutdown_timeout`, el cierre lanza `RuntimeError` y conserva
el registro del worker. Limite los tiempos de espera de E/S de los servicios
invocados y use procesos de worker aislados para trabajo intensivo de CPU.
Consulte la [referencia de ejecución y cierre del SDK](https://python.durable-workflow.com/reference/worker/).

### Heartbeats desde un hilo auxiliar {#heartbeat-helper-thread}

Para una llamada larga y bloqueante, captura `ctx = activity.context()` dentro
de la actividad síncrona y pásalo al hilo auxiliar. Un hilo nuevo no hereda
automáticamente el contexto de actividad. Usa `ctx.heartbeat_sync(details)`
desde el auxiliar, nunca desde el bucle de eventos del worker. Consulta la
[receta completa](https://python.durable-workflow.com/reference/activity/#heartbeats-during-one-blocking-call)
en la referencia del SDK.

Detén el auxiliar y espera su terminación con `join()` tanto si la llamada
devuelve un resultado como si falla. Si un heartbeat lanza `ActivityCancelled`
o `ActivityLeaseAuthorityLost`, solicita la cancelación cooperativa de la
llamada y vuelve a lanzar la excepción original antes de devolver un resultado.
Una excepción en el auxiliar no puede interrumpir por la fuerza una llamada
bloqueada. Dale un plazo finito y un mecanismo de cancelación propios, y limita
los tiempos de espera y reintentos de las peticiones de heartbeat. De lo
contrario, el auxiliar puede seguir indicando actividad mientras el trabajo
está colgado.

## Worker {#worker}

`Worker` se registra, sondea tareas y las despacha a tus implementaciones.

Para procesos separados de workflow y actividad, sigue la
[guía ejecutable de separación de procesos](https://python.durable-workflow.com/guides/separate-workers/).
Cubre registros separados, colas compartidas o distintas, reintentos, plazas por
rol y cierre ordenado.

```python
from durable_workflow import Client, Worker

async with Client("http://localhost:8080", token="secret") as client:
    worker = Worker(
        client,
        task_queue="default",
        workflows=[GreeterWorkflow, OrderWorkflow],
        activities=[greet, send_email, validate],
        max_concurrent_workflow_tasks=10,
        max_concurrent_activity_tasks=10,
    )

    await worker.run()  # blocks until worker.stop() is called
```

Para comprobaciones básicas y ejemplos de un workflow,
`await worker.run_until(workflow_id="...", timeout=60.0)` registra el mismo worker
y lleva un workflow a estado terminal con sondeo secuencial. Usa `run()` en
workers desplegados que deban seguir sondeando.

| Parámetro | Predeterminado | Descripción |
|-----------|---------|-------------|
| `task_queue` | obligatorio | Cola que se sondea |
| `workflows` | `()` | Clases de workflow que se registran |
| `activities` | `()` | Funciones de actividad que se registran |
| `worker_id` | generado automáticamente | Identificador único. Pertenece a un solo proceso en ejecución: nunca lo compartas entre workers activos |
| `poll_timeout` | `35.0` | Plazo de sondeo largo en segundos |
| `max_concurrent_workflow_tasks` | `10` | Máximo de tareas de workflow en paralelo |
| `max_concurrent_activity_tasks` | `10` | Máximo de tareas de actividad en paralelo |
| `shutdown_timeout` | `30.0` | Segundos para drenar tareas en curso al detener |
| `metrics` | registrador del cliente | Registrador opcional de contadores/histogramas de sondeos y tareas |
| `interceptors` | `()` | Envoltorios ordenados para instrumentación, trazas y políticas |

Los dos `max_concurrent_*` se anuncian al registrar y aparecen en diagnósticos de
admisión. Son capacidad local. Usa límites de
[admisión de colas](/docs/polyglot/task-queue-admission) en servidor para un
presupuesto compartido estricto de namespace, cola o dependencia entre workers.

### Referencia de la API de worker {#worker-api-reference}

| Método | Devuelve | Cuándo usarlo |
| --- | --- | --- |
| `await worker.run()` | `None` | Proceso de larga duración supervisado por systemd, Docker, Kubernetes o terminal local. Registra una vez y sondea workflows, actividades y consultas hasta detenerse o cancelarse. |
| `await worker.run_until(workflow_id=..., timeout=60.0, poll_interval=0.5)` | `WorkflowExecution` | Comprobaciones y ejemplos de un workflow conducido por el mismo proceso hasta estado terminal. |
| `await worker.stop()` | `None` | Cierre cooperativo: detiene sondeos nuevos y drena tareas hasta `shutdown_timeout`. |

`run()` valida compatibilidad antes de sondear. Exige que
`control_plane.version`, `control_plane.request_contract`, `worker_protocol.version`
y `auth_composition_contract` publicados coincidan con versiones admitidas por
el SDK. Manifiestos ausentes o incompatibles lanzan `RuntimeError` durante el
registro para que el supervisor detecte el fallo sin ejecutar un worker inseguro.

`run_until()` registra y despacha igual, pero sondea secuencialmente y devuelve
el `WorkflowExecution` final. Lanza `TimeoutError` si sigue no terminal al vencer.

Durante las tareas:

- tipos desconocidos se notifican al servidor como fallos de tarea, sin
  ocultarlos en registros locales
- `NonRetryableError` marca fallos de actividad no reintentables
- `ActivityCancelled` se propaga como cancelación
- excepciones no controladas se notifican como reintentables salvo que política
  o plazo del servidor indiquen lo contrario
- excepciones de consulta se notifican como `QueryFailed`

### Interceptores de worker {#worker-interceptors}

Pasa `interceptors=[...]` para trazas, métricas, auditoría o comprobaciones de
políticas locales alrededor de las tareas. Se ejecutan en el orden dado. El
primero envuelve al resto y debe llamar a `next` para continuar.

```python
from durable_workflow import (
    ActivityInterceptorContext,
    PassthroughWorkerInterceptor,
)

class AuditInterceptor(PassthroughWorkerInterceptor):
    async def execute_activity(self, context: ActivityInterceptorContext, next):
        print("activity started", context.activity_type, context.worker_id)
        return await next(context)

worker = Worker(
    client,
    task_queue="orders",
    workflows=[OrderWorkflow],
    activities=[charge_card],
    interceptors=[AuditInterceptor()],
)
```

| Hook | Campos de contexto | Devuelve `next` |
| --- | --- | --- |
| `execute_workflow_task(context, next)` | `worker_id`, `task_queue`, `task` | comandos de workflow o `None` |
| `execute_activity(context, next)` | `worker_id`, `task_queue`, `task`, `activity_type`, `args` | resultado de actividad decodificado |
| `execute_query_task(context, next)` | `worker_id`, `task_queue`, `task` | cadena de resultado de consulta codificada |

Usa `PassthroughWorkerInterceptor` como base si solo necesitas un hook. Implementa
`WorkerInterceptor` directamente para que la comprobación de tipos exija todos.

### Sesiones de worker {#worker-sessions}

Use `WorkerSessionOptions` cuando varias actividades remotas secuenciales necesiten un recurso local del mismo worker. Este ejemplo se ha comprobado con Python SDK **2.9.0** y Server **2.11.0**; consulte los [requisitos de versión de afinidad portable](./portable-worker-affinity.md). Use un `job_id` único por ejecución del workflow para que una ejecución nueva no reutilice el identificador de una sesión terminal.

La caché siguiente es desechable. Cada actividad puede reconstruirla a partir de la entrada de negocio duradera, de modo que el nuevo titular no dependa de la memoria del proceso anterior:

```python
from durable_workflow import ActivityFailed, WorkerSessionOptions, activity, workflow

# Disposable process-local state. Rebuild it from durable business input.
documents = {}

def ensure_document(job_id):
    rebuilt = job_id not in documents
    if rebuilt:
        documents[job_id] = {"text": "document:" + job_id}
    return documents[job_id], rebuilt

@activity.defn(name="prepare_document")
async def prepare_document(job_id):
    document, rebuilt = ensure_document(job_id)
    return {"holder": activity.context().info.worker_id, "rebuilt": rebuilt}

@activity.defn(name="inspect_document")
async def inspect_document(job_id):
    document, rebuilt = ensure_document(job_id)
    return {"holder": activity.context().info.worker_id,
            "rebuilt": rebuilt, "text": document["text"]}

@workflow.defn(name="inspect_document_workflow")
class InspectDocumentWorkflow:
    def run(self, ctx, job_id):
        session = WorkerSessionOptions(
            session_id="documents:" + job_id,
            requirements=("fs:documents",),
            lease_seconds=5,
            ttl_seconds=60,
            max_concurrent_activities=1,
            allow_reacquire_after_failure=True,
        )
        options = dict(worker_session=session,
                       start_to_close_timeout=5,
                       schedule_to_start_timeout=12,
                       schedule_to_close_timeout=20,
                       retry_policy={"max_attempts": 1})
        try:
            prepared = yield ctx.schedule_activity("prepare_document", [job_id], **options)
            inspected = yield ctx.schedule_activity("inspect_document", [job_id], **options)
        except ActivityFailed as error:
            if error.activity_type not in {"prepare_document", "inspect_document"}:
                raise
            return {"status": "resource_unavailable", "job_id": job_id}
        return {"status": "inspected", "prepared": prepared, "inspected": inspected}
```

Registre ambas actividades y declare la capacidad requerida en el worker:

```python
from durable_workflow import Worker

worker = Worker(
    client,
    task_queue="documents",
    workflows=[InspectDocumentWorkflow],
    activities=[prepare_document, inspect_document],
    capabilities=["fs:documents"],
)
await worker.run()
```

Inicie `inspect_document_workflow` en la cola de tareas `documents` con `[job_id]` como entrada. La primera actividad adquiere la sesión de forma diferida; la segunda usa el mismo titular mientras su concesión siga vigente. `max_concurrent_activities=1` limita las actividades simultáneas de esa sesión. El enrutamiento de cola y las comprobaciones de capacidad siguen aplicándose. Estas concesiones y timeouts breves demuestran un comportamiento acotado; ajústelos al trabajo real y envíe heartbeats con suficiente antelación a la expiración.

Tras perder al titular o expirar la concesión, `allow_reacquire_after_failure=True` permite que otro worker apto readquiera la sesión. Debe reconstruir el recurso local. Los resultados de actividad ya confirmados se reproducen, pero los efectos no confirmados pueden repetirse: use identificadores duraderos e interacciones externas idempotentes. Una sesión no migra memoria, archivos ni descriptores abiertos.

El cierre explícito y la expiración del TTL absoluto son terminales para ese identificador de sesión. Una actividad posterior no puede reabrirlo y puede permanecer sin admisión hasta que se aplique el timeout configurado. El Server nativo aplica los timeouts de actividad en su propio bucle de mantenimiento, que la imagen publicada habilita. En PHP Server 2.x, ejecute el rol de planificador/mantenimiento de la [receta de despliegue PHP](https://github.com/durable-workflow/server/blob/2.11.8/docker-compose.published.yml); un proceso PHP solo de API no basta para aplicar los timeouts. El workflow maneja el fallo definitivo de actividad con `ActivityFailed` y devuelve `resource_unavailable`; la aplicación puede elegir una sesión nueva y reconstruir a partir de la entrada de negocio. Este ejemplo no promete una excepción inmediata de sesión cerrada ni reabre automáticamente una sesión terminal.

Para gestionar explícitamente el ciclo de vida del titular, use `worker.worker_session(options)` y sus métodos `create()`, `renew()` y `close(reason)`. El apagado ordenado del worker cierra sus sesiones. Consulte el [contrato de ciclo de vida compartido](../features/worker-sessions.md#lifecycle).

## Registros {#logging}

El SDK usa `logging` estándar con nombres estructurados:

| Logger | Qué registra |
|-------------|--------------|
| `durable_workflow.worker` | Registro de workers, sondeos, finalización y errores |
| `durable_workflow.workflow.replay` | Eventos de reproducción (silencioso durante reproducción) |

### Configurar registros {#configuring-logging}

Establece el nivel en la entrada de la aplicación:

```python
import logging

# Show INFO-level worker events (registration, task completion)
logging.basicConfig(level=logging.INFO)

# Or configure specific loggers
logging.getLogger("durable_workflow.worker").setLevel(logging.DEBUG)
logging.getLogger("durable_workflow.workflow.replay").setLevel(logging.INFO)
```

### Niveles de registro {#log-levels}

- **INFO**: registro de workers, inicio/finalización de tareas y workflows
- **DEBUG**: cargas detalladas truncadas y ciclos de sondeo
- **WARNING**: errores reintentables, llamadas API fallidas y tipos desconocidos
- **ERROR**: fallos no reintentables y errores de reproducción

### Registros conscientes de la reproducción {#replay-aware-logging}

Usa `ctx.logger` dentro de workflows:

```python
@workflow.defn(name="order_processor")
class OrderProcessor:
    def run(self, ctx, order_id: str):
        ctx.logger.info("Processing order %s", order_id)  # Only logs during execution, not replay
        result = yield ctx.schedule_activity("process_order", [order_id])
        ctx.logger.info("Order processed: %s", result)
        return result
```

Los registros quedan **silenciados durante reproducción** para evitar duplicados
al recuperar o continuar la ejecución.

### Registros estructurados {#structured-logging}

Para JSON, configura un formateador JSON en el logger raíz de la aplicación:

```python
import logging
import json

class JSONFormatter(logging.Formatter):
    def format(self, record):
        return json.dumps({
            "timestamp": self.formatTime(record),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        })

handler = logging.StreamHandler()
handler.setFormatter(JSONFormatter())
logging.getLogger("durable_workflow").addHandler(handler)
logging.getLogger("durable_workflow").setLevel(logging.INFO)
```

## Métricas {#metrics}

`Client(metrics=...)` y `Worker(metrics=...)` aceptan registradores con dos métodos:

```python
def increment(name: str, value: float = 1.0, tags: dict[str, str] | None = None) -> None: ...
def record(name: str, value: float, tags: dict[str, str] | None = None) -> None: ...
```

El predeterminado no hace nada y no requiere configuración. Usa `InMemoryMetrics`
en pruebas o bucles exportadores propios:

```python
from durable_workflow import Client, InMemoryMetrics, Worker

metrics = InMemoryMetrics()

async with Client("http://localhost:8080", token="secret", metrics=metrics) as client:
    worker = Worker(client, task_queue="default", workflows=[GreeterWorkflow], activities=[greet])
```

Para Prometheus, instala el extra opcional y pasa `PrometheusMetrics`:

```bash
pip install 'durable-workflow[prometheus]'
```

```python
from durable_workflow import Client, PrometheusMetrics

metrics = PrometheusMetrics()
client = Client("http://localhost:8080", token="secret", metrics=metrics)
```

El SDK registra:

| Métrica | Tipo | Etiquetas |
|--------|------|------|
| `durable_workflow_client_requests` | Contador | `method`, `route`, `plane`, `status_code`, `outcome` |
| `durable_workflow_client_request_duration_seconds` | Histograma | `method`, `route`, `plane`, `status_code`, `outcome` |
| `durable_workflow_worker_polls` | Contador | `task_kind`, `task_queue`, `outcome` |
| `durable_workflow_worker_poll_duration_seconds` | Histograma | `task_kind`, `task_queue`, `outcome` |
| `durable_workflow_worker_tasks` | Contador | `task_kind`, `task_queue`, `outcome` |
| `durable_workflow_worker_task_duration_seconds` | Histograma | `task_kind`, `task_queue`, `outcome` |

El histograma separado `durable_workflow_worker_task_schedule_to_start_seconds` no está en el paquete estable seleccionado. Su [hook de código del SDK](https://github.com/durable-workflow/sdk-python/pull/264) está integrado, pero sin publicar. La publicación del Server y la aceptación instalada/exportada siguen pendientes en [#188](https://github.com/durable-workflow/sdk-python/issues/188). Las seis métricas anteriores no proporcionan esa medida. Use mientras tanto las [señales de antigüedad de cola de la guía de operaciones](/docs/operator-operating-envelope#worker-and-sdk-telemetry).

## Programaciones {#schedules-1}

Crea y gestiona workflows programados desde el cliente:

```python
from durable_workflow import ScheduleSpec, ScheduleAction

# Create a schedule
handle = await client.create_schedule(
    schedule_id="hourly-report",
    spec=ScheduleSpec(cron_expressions=["0 * * * *"]),
    action=ScheduleAction(
        workflow_type="generate-report",
        task_queue="default",
        input=[{"format": "pdf"}],
    ),
    overlap_policy="skip",
    jitter_seconds=30,
)

# List all schedules
schedule_list = await client.list_schedules()

# Describe a schedule
desc = await handle.describe()
print(f"Next fire: {desc.next_fire_at}")
print(f"Total fires: {desc.fires_count}")

# Pause and resume
await handle.pause(note="maintenance window")
await handle.resume(note="maintenance complete")

# Trigger immediately
result = await handle.trigger()

# Backfill missed runs
backfill = await handle.backfill(
    start_time="2024-01-01T00:00:00Z",
    end_time="2024-01-02T00:00:00Z",
)

# Update the schedule
await handle.update(
    spec=ScheduleSpec(cron_expressions=["*/30 * * * *"]),
    note="Changed to every 30 minutes",
)

# Read the audit history stream (paused/resumed/triggered/updated events)
page = await handle.history(limit=100)
for event in page.events:
    print(event.sequence, event.event_type, event.recorded_at)
while page.has_more and page.next_cursor is not None:
    page = await handle.history(limit=100, after_sequence=page.next_cursor)
    for event in page.events:
        print(event.sequence, event.event_type, event.recorded_at)

# Or iterate every event without managing cursors
async for event in handle.iter_history():
    print(event.sequence, event.event_type)

# Delete the schedule (history survives the delete for audit)
await handle.delete()
```

## Cliente síncrono {#synchronous-client}

Para scripts, cuadernos y contextos no asíncronos, usa el envoltorio síncrono:

<!-- docs-example id="python.sync-client" -->
```python
import uuid

from durable_workflow.sync import Client as SyncClient

client = SyncClient("http://localhost:8080", token="secret")
workflow_id = f"sync-greeting-{uuid.uuid4().hex}"

handle = client.start_workflow(
    workflow_type="greeter",
    task_queue="default",
    workflow_id=workflow_id,
    input=["world"],
)

execution = client.describe_workflow(workflow_id)
print(execution.status)
```

Refleja la API asíncrona, envolviendo cada llamada con `asyncio.run`.

## Gestión de errores {#error-handling}

El SDK mapea códigos del servidor a excepciones Python tipadas:

| Excepción | Cuándo ocurre |
|-----------|------|
| `WorkflowNotFound` | No existe el identificador de workflow |
| `WorkflowAlreadyStarted` | Identificador duplicado con política en conflicto |
| `WorkflowFailed` | Falló la ejecución |
| `WorkflowCancelled` | Cancelación del workflow (hereda de `BaseException`, no de `Exception`) |
| `WorkflowTerminated` | Terminación del workflow |
| `ActivityCancelled` | Cancelación durante la actividad (hereda de `BaseException`, no de `Exception`) |
| `ChildWorkflowFailed` | Falló un workflow hijo |
| `QueryFailed` | El manejador de consulta devolvió error |
| `UpdateRejected` | El workflow rechazó la actualización |
| `ScheduleNotFound` | No existe la programación |
| `ScheduleAlreadyExists` | Identificador de programación duplicado |
| `NamespaceNotFound` | No existe el namespace |
| `InvalidArgument` | Parámetros inválidos |
| `Unauthorized` | Falló la autenticación |
| `ServerError` | Error inesperado del servidor |

<!-- docs-example id="python.duplicate-start-recovery" -->
```python
from durable_workflow import WorkflowNotFound, WorkflowAlreadyStarted

try:
    handle = await client.start_workflow(
        workflow_type="greeter",
        task_queue="default",
        workflow_id="existing-id",
        input=["world"],
    )
except WorkflowAlreadyStarted:
    handle = client.get_workflow_handle("existing-id")
except WorkflowNotFound:
    print("Workflow type not registered on any worker")
```

### La cancelación no se captura con `except Exception` deliberadamente {#cancellation-is-intentionally-uncatchable-by-except-exception}

`WorkflowCancelled` y `ActivityCancelled` heredan de `BaseException`, no de
`Exception`. Un `except Exception:` genérico en una actividad o al esperar
`client.get_result()` **no** las captura. La cancelación es un resultado de
control; ocultarla permitiría informar de éxito tras pedir detener la actividad.

Si necesitas limpieza local al cancelar una tarea, captura la clase por nombre
y vuelve a lanzarla. Esto no reanuda el workflow cerrado para compensarlo:

```python
from durable_workflow import ActivityCancelled, activity

@activity.defn(name="long_task")
async def long_task(items: list) -> dict:
    ctx = activity.context()
    try:
        for i, item in enumerate(items):
            await process(item)
            await ctx.heartbeat({"progress": i + 1})
        return {"done": True}
    except ActivityCancelled:
        await cleanup_partial_state()
        raise
```

Sigue el precedente de `asyncio.CancelledError` y `KeyboardInterrupt` de la
biblioteca estándar.

## Pruebas {#testing}

El código de workflow se puede probar sin servidor ni worker activos.
`durable_workflow.testing` incluye dos entradas:

- `WorkflowEnvironment` lleva el workflow a término en un proceso con
  actividades simuladas registradas por el usuario.
- `replay_history` y `replay_history_file` reproducen historial capturado de
  producción contra el código actual y fallan ante no determinismo.

Ambas reutilizan `durable_workflow.workflow.replay`, igual que el worker, de
modo que el comportamiento del banco de pruebas coincide con el real.

### WorkflowEnvironment {#workflowenvironment}

Despacha comandos a simulaciones registradas y genera automáticamente
temporizadores, efectos secundarios y actualizaciones de atributos. No necesita
reloj real, Redis ni servidor.

```python
from durable_workflow import workflow
from durable_workflow.testing import WorkflowEnvironment

@workflow.defn(name="greeter")
class Greeter:
    def run(self, ctx, name: str):
        greeting = yield ctx.schedule_activity("greet", [name])
        return greeting


def test_greeter_returns_activity_result() -> None:
    env = WorkflowEnvironment()
    env.register_activity_result("greet", "hello, world")

    result = env.execute_workflow(Greeter, "world")

    assert result == "hello, world"
```

| Método | Función |
| --- | --- |
| `register_activity_result(name, result)` | Devuelve `result` en cada llamada a `name` cuando no importan argumentos. |
| `register_activity(name, fn)` | Llama `fn(*arguments)` por invocación programada si debe variar según argumentos o registrar llamadas. |
| `register_child_workflow_result(workflow_type, result)` | Devuelve `result` al iniciar un hijo de ese tipo. |
| `signal(name, args=None, run=None)` | Encola una señal antes de la siguiente reproducción. Inyecta `SignalReceived` y llama al manejador `@workflow.signal`. `run=N` apunta al eslabón `N` de continue-as-new. |
| `register_workflow(workflow_cls)` | Permite resolver otra clase por nombre. Necesario si `continue_as_new(workflow_type=...)` usa otro tipo. |
| `execute_workflow(workflow_cls, *args, run_id="test-run")` | Lleva a estado terminal y devuelve resultado. Sigue los enlaces de `continue_as_new` hasta el final. Lanza `WorkflowFailed` si termina fallido. |
| `runs` / `run_count` | Tras ejecutar, expone un `WorkflowRunRecord` por eslabón (entrada, tipo, eventos y comando terminal) para comprobar toda la cadena. |

El banco de pruebas falla explícitamente si faltan datos simulados:

- actividad sin simulación registrada: `KeyError`
- hijo sin simulación registrada: `KeyError`
- workflow que no termina dentro del límite de iteraciones (por defecto `1000`):
  `RuntimeError`

Pasa `iteration_limit=...` a `WorkflowEnvironment(...)` para workflows que
necesiten legítimamente más iteraciones.

#### Simulaciones de actividad invocables {#callable-activity-mocks}

Usa `register_activity` para responder según argumentos o capturar llamadas:

```python
def test_callable_mock_captures_arguments() -> None:
    captured: list[str] = []

    def record_greet(name: str) -> str:
        captured.append(name)
        return f"greeted:{name}"

    env = WorkflowEnvironment()
    env.register_activity("greet", record_greet)

    assert env.execute_workflow(Greeter, "alice") == "greeted:alice"
    assert captured == ["alice"]
```

#### Señales {#signals}

Las señales `env.signal(...)` se entregan antes de la siguiente reproducción.
La carga se envuelve en `{codec, blob}`, como en ejecución real, y se despacha
al manejador `@workflow.signal`:

```python
@workflow.defn(name="approval")
class Approval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def on_approve(self, by: str) -> None:
        self.approved_by = by

    def run(self, ctx):
        yield ctx.schedule_activity("wait", [])
        return {"approved_by": self.approved_by}


def test_signal_is_delivered_before_run_returns() -> None:
    env = WorkflowEnvironment()
    env.register_activity_result("wait", None)
    env.signal("approve", ["alice"])

    result = env.execute_workflow(Approval)

    assert result == {"approved_by": "alice"}
```

#### Temporizadores, efectos secundarios y atributos de búsqueda {#timers-side-effects-and-search-attributes}

Se genera automáticamente el evento correspondiente para que las pruebas no
bloqueen por tiempo real:

- `ctx.sleep(seconds)` → `TimerFired`
- `ctx.side_effect(...)` → `SideEffectRecorded`
- `ctx.upsert_search_attributes(...)` → `SearchAttributesUpserted`
- marcadores `workflow.version(...)` → `VersionMarkerRecorded`

#### Cadenas continue-as-new {#continue-as-new-chains}

Cuando se devuelve `ctx.continue_as_new(...)`, se añade `WorkflowContinuedAsNew`
a la ejecución que termina, se reinicia el historial y comienza otra con los
argumentos del comando. `execute_workflow` devuelve el resultado terminal final.

```python
@workflow.defn(name="countdown")
class Countdown:
    def run(self, ctx, counter: int):
        yield ctx.schedule_activity("emit", [counter])
        if counter > 0:
            return ctx.continue_as_new(counter - 1)
        return {"final_counter": counter}


def test_chain_returns_final_run_result() -> None:
    env = WorkflowEnvironment()
    env.register_activity_result("emit", None)

    result = env.execute_workflow(Countdown, 3)

    assert result == {"final_counter": 0}
    assert env.run_count == 4
    assert [r.input for r in env.runs] == [[3], [2], [1], [0]]
```

Si cambia el tipo, registra primero la clase siguiente:

```python
@workflow.defn(name="stage-one")
class StageOne:
    def run(self, ctx):
        yield ctx.schedule_activity("stage_one", [])
        return ctx.continue_as_new(workflow_type="stage-two")


@workflow.defn(name="stage-two")
class StageTwo:
    def run(self, ctx):
        return (yield ctx.schedule_activity("stage_two", []))


def test_chain_can_switch_workflow_type() -> None:
    env = WorkflowEnvironment()
    env.register_workflow(StageTwo)
    env.register_activity_result("stage_one", None)
    env.register_activity_result("stage_two", "done")

    assert env.execute_workflow(StageOne) == "done"
    assert [r.workflow_type for r in env.runs] == ["stage-one", "stage-two"]
```

Dirige una señal a un eslabón concreto con `run=N`:

```python
env.signal("approve", ["alice"], run=2)  # delivered to the second run
```

`continue_as_new_limit` limita la longitud (por defecto `50`). Superarlo lanza
`RuntimeError` para detectar continuaciones descontroladas. Ajusta con
`WorkflowEnvironment(continue_as_new_limit=...)` si la cadena debe ser mayor.

#### Comprobaciones de fallos {#failure-assertions}

Las excepciones Python del workflow se presentan como `WorkflowFailed`:

```python
import pytest
from durable_workflow.errors import WorkflowFailed

@workflow.defn(name="failing")
class Failing:
    def run(self, ctx):
        yield ctx.schedule_activity("step", [])
        raise RuntimeError("boom")


def test_workflow_failure_surfaces_as_workflow_failed() -> None:
    env = WorkflowEnvironment()
    env.register_activity_result("step", None)

    with pytest.raises(WorkflowFailed) as exc_info:
        env.execute_workflow(Failing)

    assert "boom" in str(exc_info.value)
```

### Pruebas de reproducción con historial de producción {#replay-testing-against-production-history}

Usa `replay_history` para probar regresiones contra historial real del servidor.
Ejecuta el código actual con la secuencia registrada y falla si produce un
comando distinto, que es la definición de un error de no determinismo.

```python
from durable_workflow import Client
from durable_workflow.testing import replay_history

async with Client("http://localhost:8080") as client:
    history = await client.get_history("order-42", run_id="...")

replay_history(OrderWorkflow, history["events"], start_input=["order-42"])
```

Un workflow completado debe seguir completándose con el mismo historial. Si
cambia el orden de actividades, se eliminan ramas o cambian tipos y diverge la
secuencia, `replay_history` falla para detectar la regresión en CI, no producción.

`replay_history_file` lee JSON con una lista de eventos superior o un diccionario
con clave `events`, como la respuesta de `get_history`:

```python
from durable_workflow.testing import replay_history_file

replay_history_file(
    OrderWorkflow,
    "tests/histories/order-42.json",
    start_input=["order-42"],
)
```

Ambas aceptan `payload_codec` opcional como indicación de validación. Omítelo
para usar la etiqueta registrada. La explícita o registrada debe ser `avro`.
Cargas duraderas `json`, desconocidas o sin etiqueta fallan antes de decodificar.

#### Reproductor basado en clases {#class-based-replayer}

Usa `Replayer` si una pasada prueba distintos tipos o debe dejar que
`WorkflowStarted` elija cuál reproducir. Registra todas las clases y llama
`replay(...)` por historial capturado:

```python
from durable_workflow import Replayer, ReplayOutcome

replayer = Replayer(workflows=[OrderWorkflow, RefundWorkflow])

# Explicit type and input — equivalent to replay_history(OrderWorkflow, ...).
outcome: ReplayOutcome = replayer.replay(
    history["events"],
    start_input=["order-42"],
    workflow_type="order",
)

# Type and start input inferred from a WorkflowStarted event in the history.
outcome = replayer.replay(history)  # history may be an events list or a
                                    # dict with an "events" key

for command in outcome.commands:
    # Inspect commands the replayed workflow would have emitted next.
    ...
```

`Replayer(workflows=[...])` rechaza un conjunto vacío o registros duplicados con
`ValueError`. `replay(...)` lanza `ValueError` ante tipos no registrados, o si
hay varios y no se proporciona `workflow_type` ni existe `WorkflowStarted`.

`ReplayOutcome.commands` es la misma lista que devuelven los auxiliares
`replay_history`. La clase permite compartir un registro entre muchos historiales.

### Referencia del banco de pruebas {#test-harness-reference}

| Símbolo | Función |
| --- | --- |
| `durable_workflow.testing.WorkflowEnvironment` | Banco de pruebas en proceso contra actividades e hijos simulados hasta completar. |
| `durable_workflow.testing.replay_history(workflow_cls, events, start_input=None, *, run_id="", payload_codec=None)` | Reproduce eventos contra código actual. Falla ante no determinismo. |
| `durable_workflow.testing.replay_history_file(workflow_cls, path, start_input=None, *, run_id="", payload_codec=None)` | Carga y reproduce JSON del disco: lista superior o diccionario con `events`. |
| `durable_workflow.Replayer(*, workflows=[...])` | Reproductor por clases. Registra una o más y llama `replay(history, start_input=None, *, workflow_type=None, workflow_id=None, run_id="", payload_codec=None)` por historial. Infiere `workflow_type` y `start_input` de `WorkflowStarted` si existe. |
| `durable_workflow.ReplayOutcome` | Dataclass devuelta por `Replayer.replay`. Lleva `commands: list[Command]`, los comandos que se emitirían a continuación. |
| `durable_workflow.errors.WorkflowFailed` | Lo lanza `execute_workflow` al terminar fallido. |
| `durable_workflow.errors.WorkflowCancelled` | Estado terminal por cancelación. Hereda de `BaseException`. |
| `durable_workflow.errors.WorkflowTerminated` | Estado terminal por terminación del servidor. Hereda de `BaseException`. |

## Códec de cargas {#payload-codec}

<div
  data-public-payload-codec-contract="avro-only"
  data-payload-codec="avro"
  data-authority-manifest="https://durable-workflow.github.io/sdk-neutrality-contract.json"
  data-legacy-v1-import-drain="none">
  Toda carga que cruza el protocolo de workers lleva etiqueta de códec.
  Durable Workflow tiene un único códec público: <code data-payload-codec-field="codec">avro</code>.
  El SDK Python rechaza cargas duraderas etiquetadas JSON, desconocidas y sin
  etiqueta en vez de elegir otro decodificador. Consulta el <a href="/docs/polyglot/avro-value-protocol/">protocolo Avro Value</a>.
</div>

### Soporte Avro incluido {#avro-support-is-built-in}

El artefacto SDK 2.0 fijado incluye `fastavro` como dependencia de ejecución.
Todas las salidas (`start_workflow`, `signal_workflow`, `query_workflow`,
`update_workflow`, resultados de actividad y acciones de programación) emiten
cargas Avro por la ruta optimizada de producción. No hay un extra de códec opcional.

### Límites de decodificación {#avro-decode-limits}

Desde 2.52.0, el SDK decodifica toda carga útil Avro binaria, incluidos los
resultados del cliente, los argumentos de las tareas del worker, la
reproducción del historial y las cargas útiles protegidas y externas, dentro de
los límites que comparten todos los SDK de Durable Workflow. Una carga útil que
declara más de 1.048.576 valores (el valor de nivel superior, cada elemento de
array y cada clave y valor de mapa cuentan una vez), o un bloque de array o de
mapa con más elementos que los bytes que quedan, lanza
`AvroDecodeLimitExceeded`, un `ValueError` cuyo `codec_error` es
`avro_value_limit_exceeded` o `avro_block_count_exceeds_input`. Los arrays y
mapas anidados a más de 1.024 niveles se rechazan como
`invalid_payload_framing`. Cambia los límites para el proceso con
`serializer.set_avro_decode_limits(AvroDecodeLimits(...))`, o para un bloque
de código con `serializer.avro_decode_limits(...)`. `max_depth` solo puede
reducirse, y los límites más bajos también rechazan valores ya registrados en
historiales de workflow.

### Valores tipados fijos {#fixed-typed-values}

El SDK selecciona explícitamente ramas con nombre del esquema compartido
`durable_workflow.protocol.Value`, sin codificar JSON dentro de Avro. Enteros y
dobles, cadenas y bytes, booleanos y enteros, listas y mapas se mantienen
distintos entre SDK. Usa el encuadre Avro de objeto único y huella del esquema.
Las huellas desconocidas fallan con `unsupported_payload_schema`.

Todas las interfaces funcionan de principio a fin con Avro predeterminado:

- **Inicios, señales, consultas y actualizaciones:** `start_workflow`,
  `signal_workflow`, `query_workflow` y `update_workflow` emiten
  `payload_codec = "avro"` mediante Value fijo. Un cliente Python dirige
  workflows reproducibles por PHP y otros SDK y viceversa.
- **Worker de actividad:** decodifica argumentos Avro transparentemente y
  codifica resultados Avro para compartir un límite de carga entre lenguajes.
- **Fallos de actividad:** `fail_activity_task(..., details=...)` envía
  `failure.details` como `{codec, blob}`. El servidor registra el blob y
  `details_payload_codec`, conservando diagnósticos independientes del lenguaje
  en exportaciones y vistas.
- **Reproducción de historial:** decodifica entrada y resultados de actividad
  Avro para que workflows Python participen en ejecuciones Avro.
- **Tareas de consulta:** transportan argumentos de workflow y consulta e
  historial etiquetados Avro. El resultado también es un sobre Avro.

### Worker de actividad Python contra una ejecución v2 {#running-a-python-activity-worker-against-a-v2-run}

No hace falta configurar códec. Valida `payload_codec` antes de decodificar cada
reclamación, acepta solo `avro`, ejecuta y devuelve resultado Avro. Otras etiquetas
se rechazan con `unsupported_payload_codec`; nunca inspecciona ni adivina formatos.

### Tipos que conservan su valor entre Python y PHP {#types-that-round-trip-cleanly-across-python-and-php}

| Tipo Python | Rama Avro Value | Tipo PHP |
|-------------|------|----------|
| `str` | `StringValue` | `string` |
| `bytes` | `BytesValue` | `AvroBinaryValue` |
| `int` | `LongValue` | `int` |
| `float` | `DoubleValue` | `float` |
| `bool` | `BooleanValue` | `bool` |
| `None` | `null` | `null` |
| `list` | `ArrayValue` | `array` (lista) |
| `dict[str, ...]` | `MapValue` | `array` (mapa con claves de cadena) |

### Valores tipados de actividades {#typed-activity-values}

El SDK estable seleccionado admite dataclasses y enums en los límites de actividad. Envía una dataclass como mapa de sus campos con claves de cadena y un `Enum` como `.value`, con los mismos bytes Avro que los valores neutros explícitos.

| Límite | Comportamiento publicado con activación explícita |
| --- | --- |
| Argumentos de actividad | `@activity.defn(..., typed=True)` decodifica los argumentos posicionales según las anotaciones de los parámetros. |
| Resultados de actividad | `ctx.schedule_activity(..., result_type=T)` decodifica el resultado completado en el yield del workflow, incluidos grupos paralelos y `ctx.select(...)`. |
| Valores de workflow, hijo, cliente, señal, consulta, actualización y validador | Los adaptadores ampliados de [SDK #255](https://github.com/durable-workflow/sdk-python/pull/255) están integrados, pero sin publicar. Mantenga la conversión explícita a valores neutros en estos límites. |

Las anotaciones de recepción admitidas son dataclasses, `Enum` (incluidos `IntEnum` y `StrEnum`), `Optional[T]` / `T | None`, `list[T]`, `dict[str, T]`, `str`, `int`, `float`, `bool`, `bytes` y `Any`. Otras anotaciones, incluida una unión de dos tipos distintos de `None`, generan `TypeError` al declarar o llamar. La decodificación sigue siendo explícita. `result_type` es local: no se envía, compara ni escribe en el historial. La [referencia publicada del SDK](https://github.com/durable-workflow/sdk-python/blob/2.14.1/docs/sdk-reference.md#typed-activity-values) explica valores predeterminados, campos desconocidos y `TypedValueError`.

Los conjuntos, tuplas y objetos datetime, UUID, Decimal, pydantic y attrs todavía requieren adaptadores explícitos a cadenas, números, mapas o listas canónicos. Cambiar esa estructura duradera es un cambio de compatibilidad del workflow.

## Ejecutar contra un servidor compartido {#running-against-a-shared-server}

El [inicio rápido](#quickstart) muestra un servidor local con imagen publicada.
En equipo, normalmente apuntas el worker a un servidor existente de pruebas,
producción o desarrollo compartido:

```python
from durable_workflow import Client

client = Client(
    "https://workflow.example.internal",
    control_token="team-orders-operator-token",
    worker_token="team-orders-worker-token",
    namespace="team-orders",
)
```

Establece `namespace` con el provisionado para tu equipo y usa sus credenciales.
El operador de Server crea namespaces. Consulta la
[guía de Server](/docs/polyglot/server).

Usa su URL y namespace, `control_token`
con la credencial de cliente y `worker_token` con la de worker.

Para mantener la URL, las credenciales y el namespace fuera del código, define las
[variables de entorno compartidas por todos los SDK](./sdk-environment.md) y crea el
cliente con `Client.from_env()`. Requiere el SDK de Python 2.44.0 o posterior.
`EnvironmentConfig.from_env()` devuelve los valores resueltos, incluida la cola de
tareas:

```python
from durable_workflow import Client, EnvironmentConfig, Worker

config = EnvironmentConfig.from_env()
async with Client.from_env() as client:
    worker = Worker(
        client,
        task_queue=config.task_queue or "orders",
        workflows=[OrderWorkflow],
    )
```

Los argumentos pasados a `from_env()` prevalecen sobre el entorno, y los demás
argumentos con nombre se pasan al constructor. `durable_workflow.sync.Client.from_env()`
hace lo mismo para el cliente síncrono. Construir `Client(...)` directamente no lee
el entorno.

## Páginas de lista e historial de workflows {#workflow-list-and-history-pages}

El SDK de Python estable seleccionado ofrece `Client.iter_workflows`, `Client.iter_history` y `WorkflowHandle.iter_history` como iteradores diferidos. Use `async for` para consumir ejecuciones de workflows o diccionarios de eventos del historial en el orden del Server. Consulte los [ejemplos y la referencia de paginación del SDK](https://python.durable-workflow.com/sdk-reference/#whole-run-histories-and-workflow-lists) y el [código publicado del cliente](https://github.com/durable-workflow/sdk-python/blob/2.17.2/src/durable_workflow/client.py).

Cada iterador obtiene una página a la vez sin retener las páginas de resultados anteriores. Sigue las páginas vacías que tengan continuación y termina cuando la continuación falta, es `None` o está vacía. Detener la iteración no obtiene páginas posteriores. Se propagan los errores HTTP, la cancelación, las páginas de historial cuyo campo `events` no es una lista de diccionarios y las continuaciones malformadas o cíclicas. Los elementos ya entregados no se revierten, por lo que un recorrido interrumpido debe tratarse como incompleto.

Mantenga fijos el espacio de nombres, los filtros y el tamaño de página durante el recorrido. El historial también requiere los mismos `workflow_id` y `run_id` explícitos. El helper del handle rechaza un handle sin `run_id`. Un cambio de espacio de nombres se rechaza antes de la siguiente solicitud. Proporcione `next_page_token` para reanudar desde una continuación opaca de la misma selección. No lo analice, modifique ni reutilice con otros filtros, espacios de nombres o ejecuciones. Recorrer una lista de workflows que cambia no crea una instantánea.

Las llamadas existentes `await client.list_workflows(...)` y `await client.get_history(workflow_id, run_id, ...)` siguen devolviendo **una página**. Para paginar manualmente, pase el `next_page_token` devuelto a la siguiente llamada y termine cuando el token final falte, sea nulo o esté vacío. Una página parcial o una secuencia de diccionarios de eventos no es un bundle de reproducción. Use `await client.export_history(workflow_id, run_id)` o `await handle.export_history()` para reproducción sin servidor.

La [prueba de paginación con SDK 2.17.2 instalado / Server nativo 3.9.2](https://github.com/durable-workflow/sdk-python/pull/332#issuecomment-6877331165) cubrió listas filtradas, historial de una ejecución seleccionada, reanudación opaca, cierre anticipado y rechazo de un cambio de espacio de nombres, con [aceptación independiente](https://github.com/durable-workflow/sdk-python/pull/332#issuecomment-6877373099).
