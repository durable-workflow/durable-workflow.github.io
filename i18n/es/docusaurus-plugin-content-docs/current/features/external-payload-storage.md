---
sidebar_position: 21
title: Almacenamiento externo de payloads
description: Mantén los payloads codificados grandes fuera del historial del workflow con la política de almacenamiento del namespace y el transporte autenticado que gestiona el Durable Workflow Server, y descubre cómo los SDK de Go, PHP, Python, Rust y TypeScript los suben y los recuperan.
tags:
  - payloads
  - storage
  - history
keywords:
  - almacenamiento externo de payloads
  - payloads grandes
  - externalización de payloads
  - transporte de payloads externos en tiempo de ejecución
  - referencia de payload
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Almacenamiento externo de payloads {#external-payload-storage}

El almacenamiento externo de payloads mantiene los valores codificados grandes
fuera del historial del workflow. Cuando un namespace lo activa, un cliente o
un worker sube al Server cualquier valor que supere el umbral del namespace, y
el historial guarda en su lugar una referencia pequeña. Los workers y los
clientes recuperan los bytes a través del Server cuando necesitan el valor.

El Server gestiona el almacenamiento, su ubicación, las comprobaciones de
integridad, la retención y el borrado. Los SDK usan su URL del Server, su
namespace y su credencial habituales; nunca reciben una ubicación de
almacenamiento ni una credencial de almacenamiento.

La externalización no elimina los límites. El Server sigue acotando el tamaño
de cada payload, cada petición y el almacenamiento total de cada namespace, y
el historial sigue contando cada referencia.

## Qué almacena y qué rechaza el Server {#what-the-server-stores-and-refuses}

### La política del namespace {#namespace-policy}

Cada namespace tiene una política de almacenamiento: un driver, si está
habilitada, un `threshold_bytes` y una ubicación opcional.
`GET /api/cluster/info` informa de la política del namespace seleccionado en
`namespace.external_payload_storage`, con un `status`:

| Estado | Significado |
| --- | --- |
| `unconfigured` | El namespace no tiene política. Todos los valores se quedan en línea. |
| `disabled` | La política existe, pero está desactivada. Las referencias existentes siguen siendo legibles. |
| `available` | Los valores nuevos que superan el umbral pueden almacenarse por referencia. |
| `driver_unavailable` | La política nombra un driver que este Server no puede usar. |

El Server almacena los payloads externos con el driver `local`, en un
directorio del sistema de archivos. Una política que nombra otro driver se
rechaza con `422 development_external_storage_driver_unqualified`. Todos los
procesos del Server que atienden el namespace deben poder acceder al
directorio, de modo que un despliegue de varios nodos necesita almacenamiento
compartido montado en la misma ruta.

Un valor codificado cuyo tamaño es **mayor que** `threshold_bytes` va al
almacenamiento; un valor igual o inferior se queda en línea. Sin umbral, el
Server usa su límite de payload. Los SDK también pueden almacenar por
referencia un valor más pequeño cuando, de lo contrario, la petición superaría
el límite de petición del Server.

### La referencia {#the-reference}

Un valor almacenado se sustituye por un sobre de referencia:

```json
{
  "codec": "avro",
  "external_payload": {
    "schema": "durable-workflow.v2.runtime-external-payload-reference.v1",
    "reference_id": "ep_01JFXQ5V8M3TQ2N6Z4R7B9C1DE",
    "codec": "avro",
    "size_bytes": 4194304,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

La referencia no lleva ninguna ubicación. Los bytes son los bytes UTF-8 de la
cadena base64 `blob` del sobre Avro, y `size_bytes` y `sha256` cubren
exactamente esos bytes. El Server rechaza un sobre `external_storage`
específico de un proveedor o una URI de almacenamiento en cualquier posición de
payload.

### Subida y recuperación {#upload-and-fetch}

`POST /api/external-payloads/v1` sube bytes, y
`GET /api/external-payloads/v1/{referenceId}` los recupera. Ambas rutas
requieren una credencial de worker, de operador o de administrador y
`X-Namespace`, además de las cabeceras `X-Durable-Workflow-Payload-Codec`,
`X-Durable-Workflow-Payload-Size` y `X-Durable-Workflow-Payload-SHA256`. El
Server:

- comprueba el tamaño declarado contra su máximo, 64 MiB de forma
  predeterminada (`DW_EXTERNAL_PAYLOAD_MAX_BYTES`), antes de leer el cuerpo;
- verifica el tamaño observado y el SHA-256 antes de confirmar una referencia,
  y devuelve la misma referencia para los mismos bytes en el mismo namespace;
- vincula cada búsqueda al namespace autenticado, de modo que una referencia de
  otro namespace no se encuentra y no se revela su existencia;
- vuelve a verificar los bytes almacenados antes de devolverlos;
- deja que una subida venza si ningún estado de workflow la reclama dentro de
  la ventana de subidas abandonadas, 3.600 segundos de forma predeterminada
  (`DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY`). La primera petición aceptada que
  almacena la referencia la reclama, y una referencia reclamada vive tanto como
  el estado de workflow que la contiene;
- aplica cuotas de bytes y de objetos por namespace cuando están configuradas.

Tener un ID de referencia no concede acceso por sí mismo, y no existe ninguna
ruta de borrado para clientes.

| Estado | Motivo | Qué hacer |
| --- | --- | --- |
| `401`, `403` | `external_payload_unauthorized` | Corrige la credencial, el rol o el namespace. |
| `404` | `external_payload_not_found`, `namespace_not_found` | Restaura el objeto o corrige la referencia o el namespace. Nunca decodifiques un valor ausente como `null`. |
| `409`, `422` | `external_payload_integrity_mismatch`, `external_payload_completion_conflict` y otros motivos de referencia | Corrige el tamaño, el hash o el códec declarados. No reintentes una finalización con una identidad de tarea inventada. |
| `410` | `external_payload_expired` | La subida no se reclamó a tiempo. Vuelve a subirla. |
| `413` | `external_payload_oversized` | Reduce el valor codificado. |
| `415` | `external_payload_unsupported` | Envía `application/octet-stream` y el códec `avro`. |
| `424` | `external_payload_storage_access_denied` | El almacenamiento rechazó el acceso propio del Server. Da al usuario del Server acceso de lectura y escritura al directorio; reintentar antes no sirve de nada. |
| `429` | `external_payload_namespace_bytes_exhausted`, `external_payload_namespace_objects_exhausted`, `external_payload_completion_budget_exhausted` | Libera capacidad y reintenta dentro del presupuesto de la operación original. |
| `503` | `external_payload_unavailable`, `external_payload_namespace_quota_unavailable`, `storage_pressure`, `storage_admission_unavailable` | Restaura el almacenamiento, o espera a la admisión de almacenamiento, y reintenta. |

El contrato completo, versión 2, se publica como
[`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml).
Consulta [Transporte de payloads externos en tiempo de ejecución](../polyglot/server-api-reference.md#runtime-external-payload-transport)
para ver un ejemplo completo de subida y recuperación con `curl`.

### Dónde aparecen las referencias {#where-references-appear}

Los payloads de workflows, actividades, workflows hijos, señales, consultas,
actualizaciones, efectos secundarios, programaciones, streams y resultados
pueden contener referencias. La descripción de un workflow conserva el
`input_envelope` y el `output_envelope` completos, pero su `input` u `output`
decodificado es `null` para un valor demasiado grande para mostrarlo;
`payload_previews.input_omitted` y `output_omitted` lo distinguen de un `null`
real. Lee el valor completo mediante un SDK o la ruta de recuperación.

## Configurar un namespace {#configuring-a-namespace}

Un administrador activa el almacenamiento para un namespace con
`PUT /api/namespaces/{namespace}/external-storage` o con la CLI. Este ejemplo
almacena los valores de más de 256 KiB en un directorio montado:

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=262144
dw storage:test --namespace=billing --json
```

Sin `--uri`, el Server usa `storage/app/external-payloads/<namespace>` dentro de
su directorio de trabajo. `dw storage:test` escribe, lee, verifica y borra un
payload de prueba pequeño y otro grande a través de la política, e informa del
paso que falló. Comprueba la ruta de almacenamiento, no la ejecución de workflows
de cada SDK ni la restauración de una copia de seguridad. Además, solo prueba el
nodo que responde, así que tiene éxito incluso cuando tus nodos no comparten un
volumen. Consulta [Varios Servers](../deployment.md#small-clustered-deployments).

Desactivar la política mantiene legibles las referencias existentes. Apuntarla
a un directorio nuevo envía allí los objetos nuevos, mientras que los objetos
existentes conservan el directorio en el que se escribieron; mantén montado
cada directorio que aún contenga objetos hasta que se recuperen esos objetos.
Un directorio que falta responde con
`external_payload_storage_binding_unavailable`. Consulta
[Namespace y almacenamiento](../polyglot/server-api-reference.md#namespace-and-storage)
y los [comandos de namespace y almacenamiento de la CLI](../polyglot/cli-reference.md#namespace-set-storage-driver).

## Usarlo desde un SDK {#use-it-from-an-sdk}

El código de workflows y actividades nunca ve una referencia: un SDK recupera y
verifica los bytes antes de decodificar el valor. Los SDK difieren en cuándo
suben los valores.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payloads

import (
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
)

func newClient(endpoint, token string) (*client.Client, error) {
	return client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
}

func newWorker(registry *worker.Registry, endpoint, token string) *worker.Worker {
	return worker.New(registry, worker.Config{
		Endpoint:             endpoint,
		Token:                token,
		TaskQueue:            "billing",
		OffloadLargePayloads: true,
	})
}
```

Los workers de Go y `Handle.Result` siempre recuperan las referencias. La subida
es opcional: `client.Config.OffloadLargePayloads` almacena las entradas grandes
de inicios, señales, consultas y actualizaciones, y
`worker.Config.OffloadLargePayloads` almacena los resultados grandes de
actividades y workflows (y, a partir de 1.8.0 en Native 3.58.0 o posterior, los
resultados de actualizaciones y efectos secundarios). Sin ella, un cliente sube
una entrada solo cuando llamas a `Offload` en una señal o actualización
preparada. Consulta [Almacenamiento externo de
payloads](https://go.durable-workflow.com/sdk/client/#Config) en la
documentación de Go.

</TabItem>
<TabItem value="php" label="PHP">

El `Client` y el `Worker` de PHP suben y recuperan automáticamente siempre que
el almacenamiento del namespace está `available`; no hay nada que configurar.
Leen la política de `GET /api/cluster/info`, suben los valores que superan el
umbral o que hace falta subir para que quepa una petición, y mantienen las
subidas del worker dentro del lease de la tarea.

</TabItem>
<TabItem value="python" label="Python">

El `Client` y el `Worker` de Python suben y recuperan automáticamente siempre
que el almacenamiento del namespace está `available`; no hay nada que
configurar. Los helpers `ExternalStorageDriver` del paquete escriben en un
almacenamiento propiedad de la aplicación, y el Server rechaza los sobres que
producen. Consulta
[Almacenamiento externo de payloads](https://python.durable-workflow.com/guides/values/#large-values)
en la documentación del SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

El `Client` y el `Worker` de Rust suben y recuperan automáticamente siempre que
el almacenamiento del namespace está `available`; no hay nada que configurar.
Actualizan periódicamente la política descubierta y mantienen las subidas del
worker dentro del lease de la tarea.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="payload-offload.ts"
import { Client } from '@durable-workflow/sdk/client';
import { Worker } from '@durable-workflow/sdk/worker';

export const client = new Client({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_OPERATOR_TOKEN,
  externalPayloads: { offload: true },
});

export const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_WORKER_TOKEN,
  taskQueue: 'billing',
  externalPayloads: { offload: true },
});
```

Los clientes y workers de TypeScript siempre recuperan las referencias. La
subida es opcional: `externalPayloads: { offload: true }` sigue el umbral del
namespace, y `thresholdBytes` fija uno más bajo. Una petición que no puede
enviarse se rechaza con `external_payload_oversized`, `payload_too_large` o
`external_payload_unavailable`; nunca recurre a enviar el valor en línea.

</TabItem>
</Tabs>

Los elementos de los [streams de workflow](../polyglot/workflow-streams.md) se
comportan de otra manera: el SDK de Python resuelve sus referencias con el
driver de almacenamiento configurado, mientras que los SDK de Go, PHP y Rust
los devuelven como referencias opacas.

## Elegir un umbral {#choose-a-threshold}

El umbral se aplica a los bytes codificados, no al tamaño del archivo o del
JSON original. Deja margen por debajo de los límites de payload y de petición
del Server, y lee los límites que usan los SDK en `limits.max_payload_bytes`
del transporte descubierto. Un umbral muy bajo añade una subida y un objeto
almacenado para valores pequeños. Consulta
[Límites estructurales](../constraints/structural-limits.md#payload-size).

## Límite de confianza de la decodificación {#decode-trust-boundary}

El almacenamiento y la decodificación son independientes. El Server contiene
bytes codificados, pero cualquier worker, cliente o herramienta de exportación
que los decodifique ve los valores de la aplicación. Los hashes y los tamaños
demuestran integridad, no confidencialidad. Para que los valores sean
ilegibles fuera de tus workers, usa la
[protección de payloads](../polyglot/payload-protection.md), que cifra el
valor antes de subirlo.

## Replay, retención y limpieza {#replay-retention-and-cleanup}

- **Replay.** Un worker decodifica un valor almacenado solo después de
  recuperar y verificar los bytes. Un objeto ausente o modificado hace fallar
  la tarea; nunca se sustituye por `null`.
- **Retención.** El historial del workflow, las programaciones, las
  actualizaciones, los elementos de stream y el estado de las actividades son
  dueños de sus referencias. Cuando la retención depura un run, el Server
  libera sus referencias y borra un objeto en cuanto nada en ningún namespace
  lo sigue conteniendo. El borrado se ejecuta después de que se confirme la
  depuración, de modo que un fallo del almacenamiento deja el borrado pendiente
  para una pasada posterior. `GET /api/system/external-payload-cleanup` informa
  del trabajo pendiente, y `POST /api/system/external-payload-cleanup/pass`
  ejecuta una pasada.
- **Cachés.** Las cachés de bytes recuperados de los SDK están acotadas.
  Expulsar una entrada de la caché nunca borra el objeto.
- **Exportación del historial.** Una exportación conserva referencias, no
  bytes, de modo que su suma de comprobación no demuestra que los objetos sigan
  existiendo. `dw workflow:history-archive` copia cada objeto referenciado,
  bajo una retención de copia de seguridad, en un
  [archivo verificado y autocontenido](../polyglot/cli-reference.md#workflow-history-archive).
  Consulta [Retención y archivo](../retention.md#export-before-pruning).
- **Redrive.** El [redrive](../failures-and-recovery.md#redrive) rechaza un run
  cuyos resultados reutilizados o cuya entrada se guardan en almacenamiento
  externo.
- **Copias de seguridad.** Un punto de recuperación necesita la base de datos y
  todos los directorios de almacenamiento juntos.

## Véase también {#see-also}

- [Pasar datos](../defining-workflows/passing-data.md)
- [Límites estructurales: tamaño de payload](../constraints/structural-limits.md#payload-size)
- [API del Server: transporte de payloads externos en tiempo de ejecución](../polyglot/server-api-reference.md#runtime-external-payload-transport)
- [Protección de payloads](../polyglot/payload-protection.md)
