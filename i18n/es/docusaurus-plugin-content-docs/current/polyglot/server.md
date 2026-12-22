---
sidebar_position: 2
title: Server
description: Despliegue y configuración de Durable Workflow Server independiente.
tags:
  - server
  - plano-de-control
  - operaciones
  - multilenguaje
keywords:
  - Durable Workflow Server
  - servidor independiente
  - API del plano de control
  - workflows multilenguaje
---

# Server {#server}

El Server guarda el estado de sus workflows y reparte el trabajo entre sus workers.
Es un solo programa, se publica como imagen de contenedor y lo almacena todo en una
única base de datos. Sus clientes y workers se comunican con él por HTTP, en
[Go](./go.md), [PHP](./php.md), [Python](./python.md), [Rust](./rust.md),
[TypeScript](./typescript.md) o cualquier combinación de ellos.

Si todavía no ha ejecutado ningún workflow, empiece por el
[Inicio rápido](/docs/quickstart/). Si viene del paquete de Laravel
`durable-workflow/workflow`, lea
[Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/). Si viene de
PHP Server 2.x, lea
[Trasladar cargas entre runtimes](./runtime-migration.md#php-server-2).

## Inicio rápido {#quick-start}

| Quiere | Use |
| --- | --- |
| probarlo en su máquina | [SQLite](#published-image--sqlite) |
| un Server con PostgreSQL | [PostgreSQL](#published-image-postgresql) |
| un Server con MySQL | [MySQL](#published-image-mysql) o el [archivo Compose](#published-image--compose) |
| producción | la [guía de despliegue](/docs/deployment/) |

En su primer arranque, el Server crea sus tablas y el namespace `default`. No
arranca sin `DW_AUTH_TOKEN`, el token que envían sus clientes y workers. En estos
ejemplos es `dev-token`, y solo se puede acceder al Server desde su propia máquina.

### Imagen publicada y SQLite {#published-image--sqlite}

```bash
docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-quickstart:/app/database \
  -e DW_AUTH_TOKEN=dev-token \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

La base de datos es un archivo del volumen, así que se conserva al cambiar de
contenedor. Si el Server no está listo en un minuto,
`docker logs durable-workflow-server` indica por qué.

### Imagen publicada y PostgreSQL {#published-image-postgresql}

```bash
docker network create durable-workflow

docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/postgresql/data \
  -e POSTGRES_DB=durable_workflow \
  -e POSTGRES_USER=durable_workflow \
  -e POSTGRES_PASSWORD=change-me \
  postgres:17

docker run -d --name durable-workflow-server --network durable-workflow \
  -p 127.0.0.1:8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DB_CONNECTION=pgsql \
  -e DB_HOST=durable-workflow-db \
  -e DB_DATABASE=durable_workflow \
  -e DB_USERNAME=durable_workflow \
  -e DB_PASSWORD=change-me \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

También funciona con PostgreSQL 18. Su imagen guarda los datos en otro lugar, así
que use con ella `-v durable-workflow-db:/var/lib/postgresql`. Para usar una base de
datos que ya tiene, omita el segundo comando y ponga sus propios valores en las
variables `DB_`.

### Imagen publicada y MySQL {#published-image-mysql}

Use los comandos de PostgreSQL, pero con esta base de datos y con
`DB_CONNECTION=mysql` para el Server:

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

El Server crea triggers en su base de datos. Cuando MySQL escribe un log binario,
como hace MySQL 8 por defecto, un usuario normal solo puede crearlos con
`log_bin_trust_function_creators=1`. Sin ese ajuste, el Server se detiene en su
primer arranque con `native_child_checkpoint_trigger_privilege_required`. En un MySQL
gestionado, defina `log_bin_trust_function_creators` en su grupo de parámetros.

### Imagen publicada y Compose {#published-image--compose}

El archivo Compose publicado inicia el Server con MySQL 8.0:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

La [guía de despliegue](/docs/deployment#single-node-production) cubre los ajustes de
producción, las copias de seguridad y las actualizaciones. Antes de actualizar un
Server existente, lea
[actualizaciones del esquema](../deployment.md#native-schema-upgrade-3-10).

### Limpieza {#clean-up}

Esto elimina el Server y la base de datos de estos ejemplos, con todos los datos:

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

### Puertos {#ports}

| Servicio | Puerto | Propósito |
|---------|------|---------|
| API del Server y Waterline | 8080 | Clientes, workers y la página web. El archivo Compose lo publica en `127.0.0.1` (`SERVER_BIND_ADDRESS`, `SERVER_PORT`) |
| Base de datos | 3306 o 5432 | En los ejemplos anteriores, solo accesible desde la red de Docker |

## Configuración {#configuration}

El Server se configura con variables de entorno. A continuación se resumen los ajustes principales. Todos los ajustes `DW_*` para operadores están en la [referencia de configuración](/docs/polyglot/server-config-reference).

### Base de datos {#database}

```bash
DB_CONNECTION=mysql
DB_HOST=mysql
DB_PORT=3306
DB_DATABASE=workflow
DB_USERNAME=workflow
DB_PASSWORD=secret
```

`DB_CONNECTION` es `sqlite` (predeterminado), `mysql`, `mariadb` o `pgsql`. `DB_PORT`
solo hace falta si su base de datos no usa el puerto habitual. Si la base de datos
todavía no acepta conexiones, el Server la espera.
[Compatibilidad de bases de datos](./database-support.md) enumera las versiones.

### Autenticación {#authentication}

El Server nativo usa autenticación por token. Se requiere un `DW_AUTH_TOKEN`
compartido, y el Server se niega a arrancar sin él. Mientras sea el único token, puede
hacerlo todo.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=your-secret-token-here
```

Todas las solicitudes deben enviar `Authorization: Bearer your-secret-token-here`.

Para clientes con privilegios mínimos, añada tokens limitados por rol y entregue a workers y aplicaciones el token más restringido. El token compartido funciona entonces como token de administrador y no puede sondear trabajo. Manténgalo en secreto.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Los tokens de worker permiten registrar workers, sondear tareas, enviar heartbeats y finalizar trabajo. Los de operador permiten iniciar, listar, consultar, actualizar, reparar, cancelar, terminar, archivar y observar workflows, y enviarles señales. Los de administrador permiten usar endpoints administrativos como la gestión de namespaces y retención.

Las imágenes publicadas rechazan `DW_AUTH_DRIVER=none`, que admitiría cualquier solicitud como administrador.

### Retención {#retention}

El Server usa la retención por namespace para seleccionar el historial cerrado que puede limpiarse. La duración acotada predeterminada se configura con:

```bash
DW_HISTORY_RETENTION_DAYS=30
```

Cada búsqueda usa la política **actual** del namespace. Cambiar la duración también afecta al historial cerrado antes del cambio. No da a cada ejecución un nuevo período de retención desde la fecha de actualización.

| Cambio de política | Efecto sobre ejecuciones cerradas retenidas |
| --- | --- |
| Reducir la retención acotada | Las ejecuciones anteriores pueden ser elegibles en la próxima búsqueda. |
| Ampliar la retención acotada | Las ejecuciones aún retenidas pueden dejar de ser elegibles. El historial ya borrado no se restaura. |
| Cambiar a `forever` | Las búsquedas no seleccionan ejecuciones y las pasadas explícitas las omiten. |
| Cambiar de `forever` a `bounded` | Indique `retention_days`; el historial cerrado existente se evalúa con esa duración. |

Por ejemplo, el **19 de octubre a las 12:00 UTC**, una ejecución cerrada el **1 de octubre a las 12:00 UTC** tiene 18 días. Está fuera de una ventana de 7 días y dentro de una de 90. Cambiar de 90 a 7 días la hace elegible de inmediato; la limpieza puede procesarla en una pasada posterior. Una ejecución cerrada exactamente en el límite queda fuera de esa selección, que usa una comparación estrictamente anterior.

#### Revisar un cambio de retención {#review-a-retention-change}

Antes de reducir la retención, revise las fechas de cierre y conserve el historial necesario. Exporte las ejecuciones importantes mediante la [API de exportación de historial](./server-api-reference.md#workflow-control-plane) y conserve copias recuperables de la base de datos y de las cargas externas. Una exportación de replay necesita sus objetos referenciados y no reemplaza una copia de seguridad de la base de datos y el almacenamiento.

##### Previsualizar y aplicar un cambio de retención {#preview-and-apply-a-retention-change}

El Server nativo 3.30.0 y posteriores puede mostrar el impacto de una política propuesta antes de que entre en vigor y aplicarla solo mientras esa vista previa siga vigente. Ambas rutas requieren una credencial de administrador. `PUT /api/namespaces/{namespace}`, descrito más abajo, no cambia. Sigue activando una política de inmediato, sin plan ni confirmación, por lo que los clientes existentes siguen funcionando.

Solicite un plan con los valores propuestos de `retention_mode` y `retention_days`. Los campos siguen las reglas de la actualización del namespace, y un campo omitido conserva su valor actual. El parámetro opcional `scan_limit` (por defecto 1000, como máximo 10000) limita cada recuento. El parámetro opcional `hold_scan_limit` (por defecto 100, como máximo 1000) limita cuántas ejecuciones se revisan en busca de bloqueos.

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

El plan no escribe nada. No cambia ninguna política, no marca ninguna ejecución, no obtiene ningún objeto de carga y no borra nada. Revise estos campos de la respuesta `durable-workflow.v2.retention-plan.v1` antes de aplicarlo:

| Campo | Qué indica |
| --- | --- |
| `current_policy`, `proposed_policy` | Cada política con su fecha límite. |
| `retroactive` | `true` cuando la propuesta hace elegibles para el borrado ejecuciones cerradas que la política actual conserva, por ejemplo con menos días o con una política acotada que sustituye a `forever`. |
| `changes` | Ejecuciones cerradas y no archivadas que pasan a ser elegibles (`newly_eligible`), dejan de serlo (`no_longer_eligible`), siguen siéndolo (`unchanged_eligible`) o siguen retenidas (`unchanged_retained`). Cada grupo muestra hasta cinco ejecuciones de ejemplo, las más antiguas primero. |
| `exclusions` | Ejecuciones archivadas anteriores a la fecha límite propuesta (`archived`), ejecuciones cerradas que una propuesta `forever` conserva (`forever`) y ejecuciones abiertas (`not_terminal`). También ejecuciones elegibles que un borrado omitiría ahora por una actividad abandonada abierta (`detached_activity_hold`), una referencia de carga que el Server no puede resolver (`external_payload_cleanup_unavailable`) o un bloqueo activo de copia de seguridad en línea (`backup_hold`). |
| `policy_revision`, `plan_revision` | Los valores que debe devolver al aplicar el plan. `policy_revision` identifica la política actual del namespace. `plan_revision` vincula el plan a esa política y a esta propuesta exacta. |

Cada recuento incluye `count`, `lower_bound` y `complete`. Un recuento que alcanza su límite de búsqueda tiene `count: null` y `complete: false`, y la lista `incomplete` del plan lo nombra. Trate ese recuento como un mínimo, no como una cifra exacta. Cualquier cambio del modo o de los días de retención produce una nueva `policy_revision`. Otras actualizaciones del namespace, como un cambio de descripción, también modifican `updated_at`, por lo que normalmente producen una nueva revisión, pero solo con la precisión almacenada. PostgreSQL y MySQL redondean `updated_at` al segundo entero más cercano y MariaDB lo trunca al segundo, así que una actualización que almacena el mismo segundo que la escritura anterior del namespace deja la revisión sin cambios. El Server escribe las horas de SQLite con milisegundos.

El plan es una búsqueda en un momento dado, no un conjunto de borrado. Lee una sola instantánea y describe solo ese momento. Antes de la siguiente pasada de retención, las ejecuciones pueden cerrarse, superar la fecha límite, archivarse o ganar y perder bloqueos, y la propia política puede cambiar. El plan no es una lista fija de las ejecuciones que borrará una pasada posterior.

Para aplicar el plan, envíe la misma propuesta con `policy_revision` y `plan_revision` del plan. Una propuesta retroactiva también necesita `"confirm_retroactive_pruning": true`, porque el borrado es irreversible. Sustituya las dos revisiones de este ejemplo por los valores de su plan:

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan/apply" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7,"policy_revision":"sha256:…","plan_revision":"sha256:…","confirm_retroactive_pruning":true}'
```

Las comprobaciones y la actualización de la política se ejecutan en una sola transacción de escritura, por lo que ningún otro cambio de política puede producirse entre ambas. El Server rechaza aplicar el plan, sin cambiar nada, cuando:

| Estado y motivo | Causa | Siguiente paso |
| --- | --- | --- |
| `409 retention_policy_revision_stale` | El namespace cambió después del plan. La respuesta incluye la `policy_revision` actual. | Solicite y revise un plan nuevo. |
| `409 retention_plan_revision_mismatch` | La política enviada no es la que se planificó. | Envíe la política planificada o planifique primero esta política. |
| `422 retention_pruning_confirmation_required` | La propuesta es retroactiva y `confirm_retroactive_pruning` no es `true`. | Revise las ejecuciones que pasan a ser elegibles y sus copias de seguridad, y luego confirme. |
| Errores de validación `422`, `422 invalid_namespace_definition` | Falta una revisión o la propuesta incumple las reglas de la actualización del namespace. | Corrija la solicitud y vuelva a planificar si la propuesta cambia. |

Cuando el plan se aplica, la respuesta usa el esquema `durable-workflow.v2.retention-apply.v1`. Informa de `applied_at`, `retroactive`, `confirmed_retroactive_pruning`, la `previous_policy` con su `previous_policy_revision` y la `policy` aplicada con su nueva `policy_revision`. Un plan que cambia el modo o los días de retención no puede aplicarse dos veces, porque aplicarlo cambia la revisión. Un plan que propone el modo y los días actuales deja la política sin cambios, pero aun así modifica `updated_at`, lo que puede dejar obsoletos otros planes pendientes del namespace. Aplicarlo de nuevo solo se acepta si el `updated_at` almacenado no cambió (en PostgreSQL, MySQL y MariaDB, el mismo segundo almacenado), y entonces vuelve a escribir la misma política. En caso contrario, se rechaza como obsoleto.

Aplicar el plan solo cambia la política del namespace. No marca, archiva ni borra ninguna ejecución, y no inicia un período de gracia. La política está activa desde `applied_at`. Cada pasada de retención posterior borra las ejecuciones cerradas y no archivadas anteriores a la fecha límite vigente en esa pasada. Eso puede incluir ejecuciones que se cerraron o envejecieron después del plan, y omite las que estén archivadas o bloqueadas en ese momento.

##### Actualizar la política directamente {#update-the-retention-policy-directly}

Sin un plan, actualice el namespace con una credencial de administrador. La nueva política se activa de inmediato:

```bash
curl -sS -X PUT "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

Para `forever`, envíe `{"retention_mode":"forever","retention_days":null}`. Volver a la retención acotada exige una duración explícita de 1 a 365 días.

Inspeccione la política actual del namespace y la lista acotada de ejecuciones elegibles:

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/retention?limit=100" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`cutoff` describe la búsqueda actual. `expired_run_count` cuenta los IDs devueltos hasta `scan_limit`, no todo el trabajo pendiente. `scan_pressure: true` significa que se alcanzó ese límite. Esta lectura no elimina historial.

La actualización no es una vista previa ni un período de gracia: los heartbeats normales de workers ya pueden activar una pequeña pasada de retención limitada en frecuencia tras cambiar la política. El bucle de mantenimiento del Server, que se ejecuta cada minuto, y las pasadas explícitas del sistema también pueden procesar ejecuciones elegibles. Haga copias y revise **antes** de reducir la política.

#### Limpieza y protecciones {#retention-cleanup-and-protections}

`POST /api/system/retention/pass` sin `run_ids` selecciona ejecuciones caducadas bajo la política actual hasta su límite. Inspeccione `pruned`, `skipped`, `failed` y los motivos por ejecución de la respuesta para distinguir la selección del borrado completado.

:::warning Los IDs explícitos omiten la búsqueda por edad

Proporcionar `run_ids` apunta directamente a esas ejecuciones cerradas, incluidas las más recientes que la ventana de retención acotada actual. No se cruza con la lista de ejecuciones caducadas. Revise cada objetivo como una operación destructiva. Omita `run_ids` para la limpieza normal por edad.

:::

Las pasadas de retención omiten ejecuciones archivadas y namespaces configurados como `forever`. Archivar conserva el historial en la misma base de datos, no es una copia independiente. Otros bloqueos, como una actividad separada sin terminar, también pueden impedir el borrado. Compruebe el motivo devuelto en vez de asumir que una ejecución seleccionada se eliminó.

Para conservar un registro más allá de la ventana acotada de 1 a 365 días, elija entre mantener el historial en la base de datos o conservar exportaciones verificadas independientes. El [procedimiento de historial a largo plazo](../retention.md#keeping-history-beyond-database-retention) explica la selección `CloseTime`, paginación, bytes externos y conciliación previa al borrado. La API publicada no permite desarchivar. Una ejecución archivada no puede eliminarse después mediante las pasadas de retención del Server.

Una exportación del historial conserva referencias externas, no copias independientes de sus objetos. En el Server nativo 3.0.3 o posterior, `dw workflow:history-archive` (dw 2.13.0 o posterior, credencial de administrador) escribe un archivo autosuficiente verificado. Contiene la exportación, los bytes exactos de cada objeto externo al que hace referencia, un manifiesto con sus resúmenes y un recibo. El archivo sigue siendo legible después de que la retención depure la ejecución, y también sin el Server ni su almacén de cargas. Consulte los [comandos de archivo de historial](./cli-reference.md#history-archives) y la [guía del formato de archivo](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md) del Server. El Server nativo 3.30.0 solo añade el verificador sin conexión `durable-workflow-server history-archive verify`. Rechace también el historial ya depurado en lugar de confiar en su marca `history_complete`: el caso conocido de falsa completitud sigue abierto en [Workflow #856](https://github.com/durable-workflow/workflow/issues/856).

La depuración elimina el historial, los detalles relacionados y las cargas externas elegibles. Una ampliación posterior de la política no puede recuperarlos.

### Namespaces {#namespaces}

El Server nativo crea el namespace `default` al crear su esquema durante el arranque, y una solicitud que omite la cabecera de namespace usa `default`.

Cree namespaces mediante la API:

```bash
curl -X POST http://localhost:8080/api/namespaces \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "production",
    "description": "Production workflows",
    "retention_days": 90
  }'
```

## Comprobaciones de salud {#health-checks}

El Server nativo publica tres endpoints de descubrimiento. `GET /api/health` y `GET /api/ready` no requieren credenciales. `GET /api/cluster/info` requiere un token de worker, operador o administrador. Ninguno de los tres exige el encabezado de versión del plano de control.

### Salud de la API {#api-health}

```bash
curl http://localhost:8080/api/health
```

Devuelve `200 OK` cuando el Server puede ejecutar una consulta trivial contra su base de datos:

```json
{"status":"serving","checks":{"database":true}}
```

Si esa consulta falla, devuelve `503 Service Unavailable` con `"status":"degraded"` y `"database":false`. Como una caída de la base de datos hace fallar esta comprobación, no la use como sonda de vida que provoque reinicios. El chart de Helm usa una sonda de vida TCP y asigna la disponibilidad a `/api/ready`.

### Disponibilidad {#readiness}

```bash
curl http://localhost:8080/api/ready
```

`/api/ready` es la condición de disponibilidad para desplegar. Solo devuelve `200 OK` cuando el bucle en proceso de temporizadores y mantenimiento está en marcha y funciona bien, y el Server puede leer todas las tablas que necesita su esquema:

```json
{
  "status": "ready",
  "development": false,
  "checks": {
    "database": {
      "status": "ok",
      "mode": "schema_read",
      "write_capacity_verified": false,
      "tls": {
        "mode": null,
        "encrypted": null,
        "ca_verified": null,
        "hostname_verified": null,
        "evidence": "not_verified",
        "scope": "rust_to_configured_database_endpoint"
      }
    }
  },
  "qualification": "release"
}
```

En caso contrario, devuelve `503 Service Unavailable` con `"status":"not_ready"` y `checks.database.status: "failed"`, sin el bloque `tls`.

- `checks.database.mode: "schema_read"` y `write_capacity_verified: false` significan que la disponibilidad demuestra que el esquema se puede leer, no que la base de datos tenga capacidad de escritura.
- `checks.database.tls` informa de lo que garantizan para la conexión los ajustes de [TLS de la base de datos](/docs/polyglot/server-config-reference#database-tls). El ejemplo muestra SQLite, donde no se aplica TLS.
- `development` es `false` y `qualification` es `"release"` en una imagen publicada. Una compilación desde el código fuente sin versión de publicación informa `true` y `"unpublished_execution_slice"`.

El Server crea o comprueba su esquema al arrancar y se niega a iniciarse contra una base de datos que no conoce.

### Capacidades de Server {#server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

Devuelve la identidad de la compilación, los indicadores de capacidad, los manifiestos de protocolo, los límites y el descubrimiento del namespace indicado por `X-Namespace` (o por el parámetro de consulta `namespace`; si no, `default`). Salida abreviada de la imagen 3.5.0:

```json
{
  "version": "3.5.0",
  "implementation": "rust",
  "development": false,
  "server_id": "2145ce2abb12",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "php": ">=3.8.1,<4.0.0",
    "python": ">=2.13.0,<3.0.0",
    "rust": ">=4.10.3,<5.0.0",
    "cli": ">=2.0.0,<3.0.0"
  },
  "client_compatibility": {
    "schema": "durable-workflow.v2.client-compatibility",
    "version": 2,
    "authority": "protocol_manifests",
    "fail_closed": true,
    "...": "..."
  },
  "capabilities": {
    "workflow_tasks": true,
    "activity_tasks": true,
    "signals": true,
    "queries": true,
    "updates": true,
    "schedules": true,
    "child_workflow_start_turn": true,
    "condition_wait_occurrence_deadline": true,
    "timer_runtime_contract": false,
    "payload_codecs": ["avro"],
    "response_compression": []
  },
  "control_plane": {
    "version": "2",
    "request_contract": { "schema": "durable-workflow.v2.control-plane-request.contract", "version": 1, "...": "..." }
  },
  "worker_protocol": {
    "version": "1.20",
    "server_capabilities": {
      "supported_workflow_task_commands": ["schedule_activity", "start_timer", "complete_workflow", "..."],
      "query_tasks": true,
      "workflow_updates": true,
      "sticky_execution": { "supported": true, "...": "..." },
      "sticky_history_suffix": { "supported": true, "version": 1 },
      "activity_workflow_continuation": { "version": 1, "...": "..." },
      "...": "..."
    }
  },
  "namespace": { "name": "default", "exists": true, "status": "active", "...": "..." },
  "limits": { "max_payload_bytes": 2097152, "...": "..." },
  "structural_limits": { "...": "..." },
  "discovery": {
    "mode": "compatibility",
    "operator_metrics_path": "/api/system/operator-metrics",
    "task_repair_path": "/api/system/repair"
  },
  "native_unqualified": {
    "topology": "Native runs as one process role and publishes no topology manifest.",
    "...": "..."
  },
  "payload_codec": "avro",
  "qualified_for_php_takeover": false
}
```

Notas sobre los campos clave para el código cliente:

- La versión de la compilación es `version`, no `server_version`. `implementation` es `"rust"` en el Server nativo.
- Compruebe `control_plane.version` y `worker_protocol.version` antes de llamar a la API. El Server nativo 3.5.0 sirve el plano de control `2` y el protocolo de workers `1.20`, y acepta solicitudes de workers que envíen cualquier versión de protocolo desde `1.0` hasta `1.20`.
- Los comandos de tareas de workflow están en `worker_protocol.server_capabilities.supported_workflow_task_commands`.
- Desde 3.5.0, `worker_protocol.server_capabilities` anuncia `sticky_execution` y `sticky_history_suffix`. Desde 3.4.0 anuncia `activity_workflow_continuation`. Desde 3.31.2 ese objeto también incluye `2` en `supported_versions` y un miembro `v2`. Los workers de PHP SDK 3.38.0 y posteriores usan la versión 2 de forma predeterminada cuando el Server la anuncia y, en caso contrario, completan las actividades por la vía ordinaria. Los workers de versiones anteriores del PHP SDK solo usan la capacidad tras activarla explícitamente. En nuestro benchmark de 200 workflows de cinco pasos, la versión 2 redujo la mediana del tiempo total entre un 27 y un 29 % ([medición](https://github.com/durable-workflow/server/issues/1181#issuecomment-7236357754)).
- Un indicador de capacidad con valor `false` designa una función o un contrato publicado que el Server nativo no sirve. `response_compression` está vacío porque el Server nativo envía respuestas sin comprimir.
- `native_unqualified` enumera las partes de la respuesta que este Server omite, junto con el motivo.
- Desde 3.1.0, el Server nativo también sirve `supported_sdk_versions` y `client_compatibility`, que leen `server:info` y `doctor` de la CLI. `client_compatibility.authority` es `"protocol_manifests"`: compruebe los manifiestos de protocolo, no los intervalos de SDK, antes de llamar a la API.
- El único codec de cargas es Avro: `capabilities.payload_codecs` es exactamente `["avro"]`.
- La respuesta también incluye los manifiestos `auth_composition_contract`, `principal_attribution_contract`, `service_catalog_read_contract` y `message_streams_contract`.
- `worker_protocol` contiene solo `version`, `server_capabilities` y, desde 3.31.5, `negotiation`, que describe la admisión predeterminada de la cabecera de los workers.
## Conectar workers {#connecting-workers}

Los workers sondean Server y ejecutan código de workflow o actividades. Consulte la referencia del [protocolo de workers](/docs/polyglot/worker-protocol) para el contrato completo. Para la matriz de roles de rutas, reglas de namespace y datos exactos de registro, consulte [Namespace, autenticación y registro de workers](/docs/polyglot/namespace-auth-workers).

### Workers PHP {#php-workers}

Las aplicaciones PHP independientes de frameworks y los workers remotos usan el SDK de Server independiente. No necesitan Laravel:

<!-- docs-example id="server.php-sdk.install" -->
```bash
composer require %%artifact.phpSdkComposerPackage%%
```

Cree un cliente y registre funciones de workflow o actividad en un worker:

```php
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client(
    'http://localhost:8080',
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN') ?: null,
    namespace: 'default',
);

$worker = new Worker($client, taskQueue: 'polyglot-php');
$worker->registerWorkflow(
    'invoice',
    static function (WorkflowContext $context, string $invoiceId): array {
        $context->activity('charge-card', [$invoiceId]);

        return ['invoice_id' => $invoiceId, 'status' => 'paid'];
    },
);
$worker->run();
```

Consulte la [guía del SDK de PHP](/docs/polyglot/php/) para el cliente, autenticación, cargas y ciclo de vida del worker, y su puente Laravel para aplicaciones Laravel.

### Workers Python {#python-workers}

Los workers Python usan el SDK `durable-workflow`:

```bash
pip install %%artifact.pythonPackagePin%%
```

Consulte la guía del [SDK de Python](/docs/polyglot/python) para configurar workers.

### Workers en otros lenguajes {#custom-language-workers}

Cualquier lenguaje puede implementar un worker:
1. Registrándolo con `POST /api/worker/register`
2. Sondeando mediante `POST /api/worker/workflow-tasks/poll`, `POST /api/worker/activity-tasks/poll` o `POST /api/worker/query-tasks/poll`
3. Completando tareas con `POST /api/worker/workflow-tasks/{id}/complete`, `POST /api/worker/activity-tasks/{id}/complete` o `POST /api/worker/query-tasks/{id}/complete`

Todas las solicitudes requieren:
- `Authorization: Bearer $TOKEN`
- `X-Namespace: your-namespace`
- `X-Durable-Workflow-Protocol-Version: 1.0`

Server comprueba que exista el namespace. Regístrelo mediante `POST /api/namespaces` antes de dirigirle workers o clientes. En caso contrario, devuelve `404` con `reason: "namespace_not_found"`.

Consulte el [README de Server](https://github.com/durable-workflow/server#getting-started-end-to-end-workflow) para un recorrido con curl.

Consulte [Admisión de colas](/docs/polyglot/task-queue-admission) para ajustar slots de registro, límites de leases activos de Server, presupuestos de despacho por minuto y contrapresión de consultas.

## CLI {#cli}

La [CLI de Durable Workflow](/docs/polyglot/cli) ofrece una interfaz de shell para Server:

```bash
# Install — Linux and macOS
curl -fsSL https://durable-workflow.com/install.sh | sh

# Install — macOS (Homebrew alternative)
brew install durable-workflow/tap/dw

# Install — Windows (PowerShell)
# irm https://durable-workflow.com/install.ps1 | iex

# Configure
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=your-token
export DURABLE_WORKFLOW_NAMESPACE=default

# Use
dw server:health
dw workflow:list
dw workflow:start --type=my-workflow --input='["value"]'
dw workflow:start --type=my-workflow --input-file=input.json
```

Consulte la [página de instalación de la CLI](/docs/polyglot/cli#install) para un instalador que detecta la plataforma y descargas directas de binarios.

Los comandos de colas muestran el estado de admisión de tareas de workflow, actividad y consulta. Úselos para distinguir workers ausentes, slots saturados, restricciones de Server por leases activos o ritmo de despacho y exceso de consultas pendientes.

## Interfaz de operador (Waterline) {#operator-ui-waterline}

Waterline es la página web del Server. Muestra la lista de sus workflows y cada paso
de una ejecución. Está desactivada de forma predeterminada. Actívela al iniciar el
Server:

```dotenv
DW_WATERLINE_ENABLED=true
```

Después abra `/waterline/` en la dirección del propio Server, por ejemplo
`https://server.example.com/waterline/`, e inicie sesión con un token `viewer`,
`operator` o `admin`, o con `DW_AUTH_TOKEN`. Mientras Waterline está desactivada, esa
dirección solo responde `Invalid or missing authentication token.`

En su propia máquina y sin HTTPS, defina también `DW_WATERLINE_COOKIE_SECURE=false`; de
lo contrario, algunos navegadores descartan el inicio de sesión. Después abra
`http://localhost:8080/waterline/`.

`DW_WATERLINE_PATH` traslada la página a otra ruta absoluta. Solo está en inglés, no
carga nada de otros hosts y no envía telemetría.
[Monitorización](/docs/monitoring#built-in-waterline) trata las sesiones y los
proxies.

La imagen de servicio separada `durableworkflow/waterline` está obsoleta desde
3.52.1 y recibe correcciones de seguridad hasta 2027-06-30. Abandónela siguiendo
[Migrar a Waterline incorporado en Server](/docs/waterline-migration/).

## Despliegue {#deployment}

Use la [guía de despliegues autoalojados](/docs/deployment) para elegir una topología admitida antes de desplegar tráfico de producción. Distingue el desarrollo local, la producción en un solo nodo, los clústeres pequeños, el chart de Helm para Kubernetes y las topologías con soporte.

El contrato autónomo de clúster pequeño es deliberadamente estrecho: 2-3 réplicas nativas del Server detrás de un balanceador sin estado, una base de datos MySQL o PostgreSQL externa compartida, un volumen compartido para los objetos de payload externos y workers escalados de forma independiente. Cada réplica ejecuta la API y su mantenimiento, por lo que no hay Redis, worker de cola ni programador. Sustituya las réplicas de una en una dentro de una línea menor nativa según el [contrato de actualización gradual](/docs/rolling-upgrades), y detenga todas las réplicas para una versión que necesite `schema-upgrade`. Los clústeres SQLite, el multirregión activo/activo y la conmutación específica de cada proveedor quedan fuera de ese contrato hasta que se validen por separado. La sección [Clústeres pequeños](/docs/deployment#small-clustered-deployments) contiene el contrato completo, y el chart de Helm cubre Kubernetes. El material de multirregión activo/pasivo de la [guía de autoalojamiento](/docs/deployment#activepassive-multi-region) es una guía de evaluación con soporte, no un contrato autónomo probado; cada región candidata debe seguir partiendo de la forma documentada de una región o de clúster pequeño.

Para despliegues de servidor autoalojados, parta de imágenes publicadas en lugar de compilaciones del árbol de código:

- Docker Hub: `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry: `%%artifact.serverGhcrImage%%`
- Compose con imagen publicada: [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%)
- Chart de Helm: `%%artifact.helmChartInstallIdentity%%`

Los despliegues de producción deben fijar una etiqueta de versión o un digest de imagen, usar credenciales por rol, dejar que el Server nativo compruebe su esquema al arrancar antes de servir tráfico y demostrar la disponibilidad con `/api/ready`, `/api/cluster/info` y el registro de workers. No desvíe tráfico de producción basándose solo en `/api/health`.

## Referencia de la API {#api-reference}

Para una referencia completa de endpoints, cabeceras obligatorias, roles, protocolo de workers, almacenamiento externo y motivos de error, consulte la [referencia de la API de Server](/docs/polyglot/server-api-reference).

Server expone tres interfaces API:

### Plano de control {#control-plane}

Inicie, describa, señalice, consulte, actualice, cancele y termine workflows. Gestione namespaces, colas, programaciones, atributos de búsqueda y workers. Cada solicitud del plano de control requiere `X-Durable-Workflow-Control-Plane-Version: 2`. Si falta, se rechaza con `missing_control_plane_version`.

Endpoints principales:
- `POST /api/workflows`: iniciar un workflow
- `GET /api/workflows/{id}`: describir un workflow
- `POST /api/workflows/{id}/signal/{name}`: enviar una señal
- `POST /api/workflows/{id}/query/{name}`: ejecutar una consulta
- `POST /api/workflows/{id}/update/{name}`: ejecutar una actualización
- `POST /api/workflows/{id}/cancel`: cerrar la ejecución inmediatamente como cancelada
- `POST /api/workflows/{id}/terminate`: terminar de inmediato
- `GET /api/workflows/{id}/runs/{runId}/history`: listar eventos de la ejecución
- `GET /api/workflows/{id}/runs/{runId}/history/export`: exportar un paquete de replay
- `GET /api/namespaces`, `POST /api/namespaces`, `GET|PUT /api/namespaces/{namespace}`: gestión de namespaces
- `GET /api/workers`, `GET|DELETE /api/workers/{id}`: gestión de la flota de workers
- `GET /api/task-queues`, `GET /api/task-queues/{taskQueue}`: tareas pendientes, sondeadores, leases y admisión de colas
- `GET|POST /api/schedules`, `GET|PUT|DELETE /api/schedules/{id}`, `POST /api/schedules/{id}/{pause|resume|trigger|backfill}`: gestión de programaciones
- `GET|POST|DELETE /api/search-attributes`: gestión de atributos de búsqueda
- `GET|POST|PUT|DELETE /api/service-endpoints...`: catálogo de servicios solo para administradores, servicios anidados, enlaces de operaciones y snapshots duraderos de llamadas
- `POST /api/system/repair/pass`, `POST /api/system/activity-timeouts/pass`, `POST /api/system/retention/pass`: pasadas del operador

Las respuestas del plano de control, incluidas las listas del historial, contienen metadatos anidados `control_plane` que identifican la operación y la versión del contrato de respuesta. La exportación de historial no usa esa envoltura: devuelve el paquete de replay sin cambios para que su suma de integridad y firma opcional cubran el artefacto exacto recibido.

Los errores de validación devuelven HTTP 422 con `reason: validation_failed`, `errors` y `validation_errors`. Las rutas de operaciones también reflejan esos datos en `control_plane.reason` y `control_plane.validation_errors`. Las rutas dirigidas a una ejecución concreta reflejan el `run_id` de la URL en la respuesta y en `control_plane.run_id`, para distinguir comandos de instancia de los dirigidos a una ejecución seleccionada.

La visibilidad de colas permite determinar si el retraso procede del crecimiento de tareas pendientes, slots no disponibles o límites de admisión. `GET /api/task-queues` devuelve un resumen por cola y `GET /api/task-queues/{taskQueue}` lo amplía con `pollers` y `current_leases`. Ambas rutas exponen `stats.approximate_backlog_count`, `stats.approximate_backlog_age_seconds` y contadores de disponibilidad y leases por tipo en `stats.workflow_tasks.*` / `stats.activity_tasks.*`. El detalle también incluye `admission` para separar presión de capacidad y restricciones de Server sobre colas o consultas. Las tasas de entrada y despacho globales están en `operator_metrics.backlog.tasks_added_last_minute` y `operator_metrics.backlog.tasks_dispatched_last_minute`. Las rutas de colas exponen `stats.tasks_added_last_minute` y `stats.tasks_dispatched_last_minute` para comparar una sola cola.

### Protocolo de workers {#worker-protocol}

Los workers se registran, sondean, envían heartbeats y completan tareas. Se requiere `X-Durable-Workflow-Protocol-Version: 1.0`.

Endpoints principales:
- `POST /api/worker/register`: registrar un worker
- `POST /api/worker/workflow-tasks/poll`: long polling de tareas de workflow
- `POST /api/worker/workflow-tasks/{id}/complete`: completar una tarea de workflow
- `POST /api/worker/query-tasks/poll`: long polling de consultas de workflow enrutadas por Server
- `POST /api/worker/query-tasks/{id}/complete`: completar una tarea de consulta de workflow
- `POST /api/worker/query-tasks/{id}/fail`: fallar o rechazar una tarea de consulta de workflow
- `POST /api/worker/activity-tasks/poll`: long polling de tareas de actividad
- `POST /api/worker/activity-tasks/{id}/complete`: completar una tarea de actividad

Consulte la referencia del [protocolo de workers](/docs/polyglot/worker-protocol) para más detalles.

### Descubrimiento sin versión {#discovery-unversioned}

Los únicos endpoints que **no** requieren `X-Durable-Workflow-Control-Plane-Version` son los de descubrimiento y las comprobaciones de salud:

- `GET /api/health`: comprobación de vida de la base de datos, sin autenticación
- `GET /api/ready`: condición de disponibilidad, sin autenticación
- `GET /api/cluster/info`: capacidades de Server, versiones de protocolo y el único codec de cargas Avro. Los clientes deben consultarlo primero para descubrir las versiones de plano de control y protocolo de workers admitidas.

## Resolución de problemas {#troubleshooting}

### Los workers no reciben tareas {#workers-not-receiving-tasks}

**Compruebe:**
1. ¿Se registraron los workers? `curl http://localhost:8080/api/workers -H "Authorization: Bearer $TOKEN" -H "X-Durable-Workflow-Control-Plane-Version: 2" -H "X-Namespace: default"`
2. ¿Sondean la cola correcta?
3. ¿Se inició el workflow con esa cola?

### Las conexiones de long polling vencen de inmediato {#long-poll-connections-timing-out-immediately}

**Compruebe:**
1. ¿El tiempo de espera del balanceador supera el de long polling, que es de 60 s por defecto?

### Errores de conexión a la base de datos {#database-connection-errors}

**Compruebe:**
1. ¿Son correctos el host y el puerto de la base de datos?
2. ¿Son válidas las credenciales?
3. ¿Existe la base de datos?
4. ¿Registra el Server `native_child_checkpoint_trigger_privilege_required`? Entonces
   MySQL necesita [un ajuste más](#published-image-mysql).
5. ¿Registra el Server un rechazo del esquema al arrancar? Rechaza las bases de datos
   que no conoce. Si es de Server 2.x, consulte
   [Trasladar cargas entre runtimes](./runtime-migration.md#php-server-2).

### Errores de autenticación {#auth-failures}

**Compruebe:**
1. ¿`DW_AUTH_DRIVER` coincide con el método del cliente?
2. ¿Coincide el token entre el Server y el cliente?
3. ¿Se envía la cabecera de autenticación `Authorization: Bearer $TOKEN`?

## Más información {#learn-more}

- [Referencia del protocolo de workers](/docs/polyglot/worker-protocol): contrato completo de los workers
- [Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/): trasladar a Server una aplicación Laravel integrada o v1
- [SDK de Python](/docs/polyglot/python): crear workers Python
- [CLI](/docs/polyglot/cli): interfaz de línea de comandos
- [Repositorio de Server](https://github.com/durable-workflow/server): código, incidencias y versiones
