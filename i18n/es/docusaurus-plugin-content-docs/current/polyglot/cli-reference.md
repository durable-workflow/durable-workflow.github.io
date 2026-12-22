---
sidebar_position: 4
title: Referencia de comandos de CLI
description: Referencia de comandos de la CLI de Durable Workflow, modos de salida estables, opciones comunes y comportamiento de fallos.
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - referencia de comandos dw
  - salida de CLI
  - puente webhook
  - comando de workflow
---

# Referencia de comandos de CLI {#cli-command-reference}

Esta página documenta los comandos v2 de `dw` como contrato para operadores y automatización. Utiliza la [guía de CLI](/docs/polyglot/cli) para instalación y perfiles; utiliza esta referencia al conectar scripts, trabajos de CI, procedimientos o agentes de IA a sintaxis exactas.

Todos los comandos respaldados por servidor utilizan la versión `2` del protocolo del plano de control del servidor independiente. La CLI valida los manifiestos publicados por el servidor antes de confiar en campos canónicos de solicitudes y respuestas.

## Opciones globales {#global-options}

Los comandos respaldados por servidor aceptan estas opciones salvo que se indique lo contrario.

| Opción | Significado |
| --- | --- |
| `--server`, `-s` | URL base del servidor. Sustituye perfiles y variables de entorno para esta invocación. |
| `--namespace` | Espacio de nombres de destino. Sustituye el del perfil. |
| `--token` | Token bearer de esta invocación. Para automatización guardada, prefiere perfiles con `--token-env`. |
| `--env` | Perfil de entorno de CLI con nombre. Los nombres desconocidos fallan, sin recurrir a otro perfil. |
| `--output=table\|json\|jsonl` | Contrato de salida. `table` es legible por personas, `json` es un documento y `jsonl` es un objeto por línea para comandos de listado. |
| `--json` | Alias local de salida JSON en los comandos que lo ofrecen. |

Los comandos que aceptan cargas del usuario comparten un contrato de entrada:

| Opción | Significado |
| --- | --- |
| `--input`, `-i` | Documento de entrada en línea. |
| `--input-file` | Leer un archivo, o `-` para stdin. Excluyente con `--input`. |
| `--input-encoding=json\|raw\|base64` | Decodificar JSON, pasar texto sin procesar como un argumento o decodificar base64 como un argumento. Predeterminado: `json`. |

La entrada JSON de inicios de workflow, señales, consultas, actualizaciones, programaciones y finalizaciones de actividad representa el array de argumentos posicionales v2. Raw y base64 se convierten en un argumento posicional para que el servidor siga recibiendo el array canónico `input`.

## Conexión y diagnóstico {#connection-and-diagnostics}

| Comando | Finalidad | Opciones importantes |
| --- | --- | --- |
| `dw --version` | Imprimir la identidad de compilación de CLI. Si `DW_ENV` o `DURABLE_WORKFLOW_SERVER_URL` selecciona un destino, también realiza una comprobación breve de compatibilidad. | `-V`, `--version` |
| `dw server:health` | Comprobar salud del servidor y acceso autenticado. | opciones globales, `--json` |
| `dw server:info` | Mostrar versión, manifiesto de topología, manifiestos de protocolo, contrato de solicitudes, protocolo de workers, datos de flota y metadatos de compatibilidad. | opciones globales, `--json` |
| `dw doctor` | Explicar perfil/servidor/token/TLS resueltos, advertencias remotas de compatibilidad y siguientes pasos. | opciones globales, `--json` |
| `dw debug workflow <workflow-id>` | Capturar diagnósticos de una ejecución atascada: estado, tareas pendientes, cola, fallos y compatibilidad. | `--run-id`, opciones globales, `--json` |
| `dw server:start-dev` | Ejecutar un Server de desarrollo local integrado en `dw`, con SQLite incluido. No necesita PHP, Docker ni una instalación de Server aparte. | `--port` (predeterminado `8080`; `0` elige un puerto libre), `--host` (solo loopback, predeterminado `127.0.0.1`), `--data-dir`, `--token-file`, `--token`, `--db=sqlite` |
| `dw scaffold worker`, `dw scaffold client` | Escribir un [script en bash o Python que no necesita SDK](#scaffold). | `--lang=bash\|python`, `--kind=activity\|workflow`, `--type`, `--queue`, `--out`, `--force` |
| `dw watch workflow <workflow-id>` | Sondear hasta estado terminal o un límite configurado de sondeos. | `--run-id`, `--interval`, `--max-polls`, opciones globales |
| `dw upgrade` | Reemplazar el binario independiente actual de `dw` por otra publicación posterior o fijada. Rechaza modificar Composer vendor y Homebrew cellar. | `--tag`, `--dry-run`, `--force`, `--output=table\|json` |

Utiliza `server:info` para validar estructuras de contrato, `doctor` para explicar por qué la CLI no se conecta y `debug workflow` si soporte necesita una captura de ejecución legible por máquinas.

### Server de desarrollo local {#local-development-server}

`dw server:start-dev` ejecuta un Durable Workflow Server y una base de datos SQLite incluida, compilados dentro de `dw`. Inícialo desde cualquier directorio; no se necesitan PHP, Docker, Redis, una instalación de Server aparte ni descargas de runtime. Crea su esquema y el namespace `default`, y ejecuta sus propios temporizadores y tareas de mantenimiento. Tus workers del SDK siguen ejecutando el código de workflows y actividades por separado. Úsalo solo para desarrollo local; para cualquier entorno compartido, ejecuta un Server publicado.

```bash
dw server:start-dev
dw server:start-dev --port=9000 --data-dir=./workflow-data
```

| Opción | Predeterminado | Comportamiento |
| --- | --- | --- |
| `--host` | `127.0.0.1` | Dirección de escucha. Solo se aceptan `127.0.0.1`, `::1` y `localhost`. |
| `--port`, `-p` | `8080` | Puerto de escucha. `--port=0` elige un puerto libre. |
| `--data-dir` | `dev-server` junto al archivo de configuración de la CLI | Directorio que contiene la base de datos SQLite y el almacenamiento de payloads. |
| `--token-file` | ninguno | Lee un token bearer propio desde un archivo privado, o desde stdin canalizado con `--token-file=-`. |
| `--token` | `dev-token` | Token bearer propio en la línea de comandos. Otros usuarios locales pueden leerlo en la lista de procesos, así que es preferible `--token-file`. |
| `--db` | `sqlite` | Controlador de base de datos incluido. `sqlite` es el único valor. |

Al iniciarse, el comando muestra la dirección en la que escucha, por ejemplo `Durable Workflow development Server listening on http://127.0.0.1:8080`, y el directorio de datos. Con `--port=0`, esa línea muestra el puerto elegido. Con el token predeterminado, también muestra un comando `dw env:set` listo para ejecutar con esa dirección. Conéctate desde otra terminal:

```bash
dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default
dw doctor
```

Los datos se conservan entre ejecuciones. Con la ubicación predeterminada de los perfiles, el directorio de datos es `~/.config/dw/dev-server`; sigue `XDG_CONFIG_HOME` y `DW_CONFIG_HOME` igual que el archivo de perfiles. Solo un Server de desarrollo puede usar un directorio de datos a la vez. Un directorio de datos de un `dw` anterior se actualiza en el sitio en el primer inicio, y uno escrito por un `dw` más reciente se rechaza. Ctrl+C o SIGTERM detiene el Server y conserva los datos.

La autenticación está siempre activa. El token predeterminado es `dev-token`. Un token propio de `--token` o `--token-file` nunca se muestra, y los errores nombran el archivo de token pero no su contenido. Crea el archivo de token con permisos solo para el propietario:

```bash
(umask 077; printf '%s\n' "$DEV_TOKEN" > ./dev.token)
dw server:start-dev --port=0 --token-file=./dev.token
printf '%s\n' "$DEV_TOKEN" | dw server:start-dev --token-file=-
```

El archivo de token contiene solo el token en una línea, como texto UTF-8; se ignora un salto de línea final. Escribe la forma para stdin como `--token-file=-`, porque `--token-file -` se interpreta como un valor ausente.

El comando se niega a iniciarse, con el código de salida 2, cuando:

- `--host` no es una dirección loopback, o `--db` no es `sqlite`;
- se indican `--token` y `--token-file` a la vez, o el token está vacío;
- se usa `--token-file=-` mientras stdin es una terminal, que mostraría el token;
- el archivo de token no es un archivo normal o, en Unix, pertenece a otro usuario o tiene algún bit de permiso de grupo u otros (usa `chmod 600`);
- el archivo de token no es UTF-8 válido, empieza con una marca de orden de bytes, supera los 4096 bytes, o contiene más de una línea o espacios alrededor.

Los problemas del token se rechazan antes de crear cualquier directorio de datos o base de datos. También rechaza un directorio de datos que esté usando otro Server de desarrollo, o uno compartido, enlazado o reemplazado. Las [notas de la versión 2.15.0 de la CLI](https://github.com/durable-workflow/cli/releases/tag/2.15.0) enumeran todas las reglas del archivo de token.

Las versiones de `dw` anteriores a 2.9.0 tienen un `server:start-dev` distinto: ejecuta `php artisan serve` en un proyecto Laravel existente y configurado, y necesita PHP en `PATH`. Actualiza `dw` con la [guía de la CLI](/docs/polyglot/cli) para usar el Server de desarrollo descrito aquí.

Para Durable Workflow Server independiente con imágenes publicadas, sigue el [inicio rápido del servicio](/docs/quickstart).

### Información del servidor y topología de roles {#server-info-and-role-topology}

`dw server:info` es la interfaz CLI de `GET /api/cluster/info`. En modo tabla incluye una sección `Topology:` que resume el contrato publicado para el nodo que responde:

- `Supported Shapes` y `Current Shape` identifican las formas válidas y la que atiende este nodo.
- `Current Process Class` y `Current Roles` identifican la clase de proceso y el conjunto de roles del nodo.
- `Matching Role`, `Matching Partitions` y `Matching Backpressure` muestran la forma del rol de asignación, responsable de avisos, modo de despacho y primitivas de particionado que determinan cómo se reclama trabajo listo.
- `Matching Discovery Limits` resume el contrato numérico fijo: `poll_batch_cap`, `availability_ceiling_seconds`, `wake_signal_ttl_seconds`, `workflow_task_lease_seconds` y `activity_task_lease_seconds`, para verificar el despliegue sin buscar en el código.
- `Current Write Boundaries` enumera las superficies de escritura duradera de los roles del nodo.
- `Scaling Boundaries` y `Failure Domains` indican el factor de carga o la primera señal de fallo esperados por rol.

Utiliza `--output=json` si los scripts necesitan el manifiesto original. `topology.schema` y `topology.version` fijan la revisión para detectar cambios de estructura; `topology.execution_mode` informa del modo de despacho del nodo. Los campos estables se sitúan bajo `topology`: `supported_shapes`, `current_shape`, `current_process_class`, `current_roles`, `matching_role`, `role_catalog`, `authority_boundaries`, `authority_surfaces`, `supported_topologies`, `scaling_boundaries` y `failure_domains`. `topology.matching_role` también publica `partition_primitives` y `backpressure_model` para comprobar los ejes usados al descubrir tareas listas sin analizar texto. `topology.matching_role.discovery_limits` expone el contrato numérico fijo (`poll_batch_cap`, `availability_ceiling_seconds`, `wake_signal_ttl_seconds`, `workflow_task_lease_seconds` y `activity_task_lease_seconds`) para fijar los valores del paquete Workflow sin extraerlos de una sección para personas.

```bash
dw server:info --output=json \
  | jq '.topology | {current_shape, current_process_class, current_roles, matching_role, scaling_boundaries, failure_domains}'
```

Para el significado de estos campos, consulta [Topología de roles de Server](/docs/polyglot/server-role-topology).

### Información del servidor y salud de coordinación {#server-info-and-coordination-health}

`dw server:info` también publica el dictamen de seguridad de despliegue de todos los espacios de nombres para consultar la salud de coordinación sin otra interfaz de salud. En tabla muestra `Coordination Health:` bajo `Topology:`. Con `--output=json`, los mismos datos están bajo `coordination_health`, con campos estables:

- `coordination_health.schema` y `coordination_health.version` fijan la revisión del contrato.
- `coordination_health.namespace_scope` indica si el dictamen cubre un espacio de nombres o toda la flota.
- `coordination_health.status` y `coordination_health.http_status` informan del dictamen general y del estado HTTP aplicado a la preparación.
- `coordination_health.generated_at` registra la hora de la instantánea.
- `coordination_health.categories` resume recuentos por categoría (como `correctness`, `safety` y `routing`).
- `coordination_health.warning_checks` y `coordination_health.error_checks` enumeran las comprobaciones que causaron advertencia o error para que los scripts decidan según la interfaz afectada.
- `coordination_health.checks[]` contiene detalles por comprobación, con `name`, `status`, `category` y `message` para explicar una degradación. El inventario fijo siempre incluye `worker_compatibility`, `task_transport`, `routing_health`, `durable_resume_paths`, comprobaciones de proyección/planificador y `activity_path`. Esta última es la contraparte de actividad de `task_transport`: muestra ejecuciones cuyos plazos de programación a inicio, inicio a cierre, programación a cierre o latido vencieron sin aplicarse y el trabajo acumulado sostenido de reintentos. Renombrar `activity_path` cambia el protocolo.

```bash
dw server:info --output=json \
  | jq '.coordination_health | {status, http_status, namespace_scope, warning_checks, error_checks}'
```

Para el contrato de preparación de estos campos, consulta la [referencia de la API del servidor](/docs/polyglot/server-api-reference).

### Actualización del propio binario {#self-upgrade}

`dw upgrade` descarga el artefacto de plataforma correspondiente desde la publicación GitHub de `durable-workflow/cli`, lo verifica con `SHA256SUMS` y reemplaza el binario solo si coincide el checksum. Utiliza `--tag` para fijar una etiqueta, `--dry-run` para resolver el destino e imprimir las URL de artefacto sin descargar y `--force` para descargar y reemplazar aunque coincidan las versiones actual y de destino.

El comando rechaza modificar instalaciones gestionadas por otra herramienta. La salida JSON utiliza `status` estable para decidir sin analizar texto:

| `status` | Significado |
| --- | --- |
| `upgraded` | Binario reemplazado por `target_version`. |
| `noop` | `current_version` ya coincide con `target_version`; `--force` evita esta omisión. |
| `dry-run` | `--dry-run` resolvió `target_version`, `asset_url` y `checksum_url` sin descargar. |
| `refused` | La instalación no es un binario independiente (Composer vendor o Homebrew cellar), o no hay artefacto publicado para la plataforma. |
| `permission-denied` | No se puede escribir en el directorio de instalación; la carga incluye `hint` con el paso recomendado. |
| `error` | Fallo al obtener el catálogo, checksum no coincidente o error del sistema de archivos. |

En rechazos, `installation.kind` identifica la herramienta gestora (`composer-vendor`, `homebrew`, `binary` o `unknown`) y `reason` indica el responsable correcto. Solo un PHAR 2.x, al ejecutar su propio código 2.x, informa `phar`. Para automatización pública sin código fuente, reinstala una publicación fijada mediante `https://durable-workflow.com/install.sh`; para Homebrew por tap, utiliza `brew upgrade durable-workflow/tap/dw`.

## Perfiles de entorno {#environment-profiles}

Los perfiles están en `~/.config/dw/config.json`, o `$XDG_CONFIG_HOME/dw/config.json` si está definido. Fija `DW_CONFIG_HOME` para aislar un directorio de perfiles de pruebas o CI.

| Comando | Finalidad | Opciones importantes |
| --- | --- | --- |
| `dw env:set <name>` | Crear o actualizar un perfil con nombre. | `--server`, `--namespace`, `--token-env`, `--token`, `--tls-verify=true\|false`, `--profile-output=table\|json\|jsonl`, `--make-default`, `--json` |
| `dw env:list` | Listar perfiles con tokens literales censurados por defecto. | `--show-token`, `--json`, `--output=jsonl` |
| `dw env:show [name]` | Mostrar un perfil; por defecto, el actual. | `--show-token`, `--json` |
| `dw env:use <name>` | Seleccionar el perfil predeterminado. Los nombres desconocidos fallan. | `--json` |
| `dw env:delete <name>` | Eliminar un perfil. | `--json` |

Prefiere `--token-env=NAME` en producción para mantener secretos en el entorno del runtime y no en el archivo de perfil.

## Comandos de workflow {#workflow-commands}

| Comando | Finalidad | Opciones importantes |
| --- | --- | --- |
| `dw workflow:start` | Iniciar un workflow mediante el plano de control. | `--type`, `--workflow-id`, `--business-key`, `--task-queue`, `--duplicate-policy`, `--memo`, `--search-attr key=value`, `--execution-timeout`, `--run-timeout`, `--wait`, opciones de entrada, `--json` |
| `dw workflow:list` | Listar instancias de workflow. | `--type`, `--status`, `--query`, `--limit`, opciones globales de salida |
| `dw workflow:describe <workflow-id>` | Describir la ejecución actual o seleccionada. | `--run-id`, `--follow`, `--json` |
| `dw workflow:list-runs <workflow-id>` | Listar ejecuciones de una instancia. | `--json` |
| `dw workflow:show-run <workflow-id> <run-id>` | Mostrar una ejecución. | `--follow`, `--json` |
| `dw workflow:history <workflow-id> <run-id>` | Leer eventos del historial. | `--follow`, `--page-size`, `--json` |
| `dw workflow:history-export <workflow-id> <run-id>` | Exportar el paquete del historial de la ejecución. Las cargas externas siguen siendo referencias. | `--output-file`, opciones globales |
| `dw workflow:history-archive <workflow-id> <run-id> <directory>` | Escribir un archivo autosuficiente verificado de una ejecución cerrada, con los bytes de cada carga externa (Server native). | `--hold-ttl`, `--json`, opciones globales |
| `dw workflow:history-archive-check <directory>` | Verificar un archivo de historial solo a partir de sus ficheros. | `--json` |
| `dw workflow:signal <workflow-id> <signal-name>` | Enviar una señal. | `--request-id`, `--run-id`, opciones de entrada, `--json` |
| `dw workflow:query <workflow-id> <query-name>` | Ejecutar una consulta de solo lectura. | `--run-id`, opciones de entrada, `--json` |
| `dw workflow:update <workflow-id> <update-name>` | Enviar o ejecutar una actualización. | `--wait=accepted\|completed`, `--request-id`, `--run-id`, opciones de entrada, `--json` |
| `dw workflow:update-outcome <workflow-id> <update-id>` | Leer el resultado guardado de una actualización sin volver a enviarla. | `--wait=accepted\|completed`, `--wait-timeout`, `--json` |
| `dw workflow:cancel [workflow-id]` | Cerrar un workflow o lote seleccionado como cancelado; no ejecuta limpieza del código. | `--reason`, `--run-id`, `--all-matching`, `--type`, `--status`, `--limit`, `--yes`, `--json` |
| `dw workflow:terminate <workflow-id>` | Terminar un workflow por la fuerza. | `--reason`, `--run-id`, `--json` |
| `dw workflow:repair <workflow-id>` | Solicitar reparación de una ejecución atascada o reintentable. | `--json` |
| `dw workflow:redrive <workflow-id> <run-id>` | Continuar una ejecución fallida en una nueva ejecución que reutiliza sus pasos completados. Consulte [Hacer redrive de una ejecución fallida](../failures-and-recovery.md#redrive). | `--request-id`, `--json` |
| `dw workflow:archive <workflow-id>` | Archivar una ejecución cerrada. | `--reason`, `--json` |

Ejemplos:

```bash
dw workflow:start \
  --type=App\\Workflows\\ProcessOrder \
  --workflow-id=order-123 \
  --task-queue=payments \
  --input='["order-123"]' \
  --json

dw workflow:update order-123 approve --wait=completed --input='["manager"]'
dw workflow:cancel --all-matching='WorkflowType = "ImportJob"' --limit=25 --yes
```

`workflow:start`, `workflow:signal`, `workflow:query` y `workflow:update` validan campos canónicos contra el contrato publicado por el servidor. Los alias heredados no canónicos se rechazan antes de enviar la solicitud.

### Reintentar una señal o actualización {#retry-a-signal-or-update}

`workflow:signal` y `workflow:update` envían una clave de comando como `request_id` en el cuerpo: el valor de `--request-id` o una clave `cli-signal-…` o `cli-update-…` generada por invocación. La CLI envía cada comando una vez y nunca lo reenvía. Tras perder una respuesta, la clave usada se imprime y aparece en el campo `request_id` del sobre de error JSON. Repite el mismo comando con el mismo `--request-id`, nombre, entrada y `--run-id`:

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

En el Server nativo 3.9.2 y posteriores, el reintento devuelve el recibo original (`Retained: yes`) y no registra nada. Con CLI 2.11.0 y posteriores:

- La misma clave con otro nombre, otra entrada u otra ejecución de destino sale con `9` (`request_id_conflict`).
- Una clave que coincide con una identidad heredada ambigua sale con `10` (`request_id_ambiguous`).
- Un recibo heredado imprime `Intent Verified: no (legacy receipt; ...)`. Es la admisión original, no una prueba de que la entrada del reintento coincida con ella.

Ningún rechazo registra nada; no lo repitas sin cambios. CLI 2.10.0 y anteriores salen con `2` para ambos rechazos. Las claves tienen de 1 a 255 caracteres Unicode y se comparan exactamente. Consulta [claves de comando de señales y actualizaciones](./server-api-reference.md#command-keys) para el contrato del Server.

### Leer el resultado de una actualización {#read-update-outcome}

CLI 2.8 y posteriores pueden leer una actualización aceptada mediante su
`update_id` cuando el Server anuncia `capabilities.update_outcome_reads`
(nativo 3.6.0 o posterior). Use el ID del recibo de aceptación:

```bash
dw workflow:update-outcome order-123 "$UPDATE_ID"
dw workflow:update-outcome order-123 "$UPDATE_ID" --wait=completed --wait-timeout=30
```

El valor predeterminado `--wait=accepted` responde de inmediato. Una
actualización aceptada que no ha terminado sigue pendiente, incluso si vence
la espera. Una actualización completada puede tener un resultado null.
`--json` devuelve el recibo validado. Use su `update_status` para distinguir
estos casos. Cada invocación realiza una lectura y nunca vuelve a enviar la
actualización.

`--wait-timeout` requiere `--wait=completed` y un entero de al menos un segundo.
Una actualización fallida sale con código 2. Un ID desconocido o eliminado
sale con 5, lo que no demuestra que la actualización nunca fuera aceptada.
Un Server sin la capacidad, incluido PHP Server 2.x, produce el código 8 antes
de enviar una solicitud de resultado.

### Archivos de historial {#history-archives}

`dw workflow:history-archive` (dw 2.13.0 o posterior, Server native
3.0.3 o posterior, credencial de administrador) escribe una ejecución
cerrada en un directorio. Usa las rutas del Server de exportación del
historial, obtención de cargas externas y bloqueo de copia de seguridad. El directorio contiene la exportación del historial
del Server, los bytes exactos de cada carga externa que la exportación
referencia, un `manifest.json` con el codec, la longitud y el SHA-256 de cada
objeto, y un `receipt.json`.

La copia funciona así:

1. dw adquiere el bloqueo de copia de seguridad de cargas externas del Server,
   para que no se libere ninguna carga durante la copia.
2. dw obtiene cada objeto una vez y comprueba su longitud y su resumen.
3. dw verifica todo el directorio desde el disco.
4. dw confirma que el bloqueo nunca caducó.
5. Solo entonces dw escribe el recibo.

El bloqueo se libera en todos los casos. Eso incluye Ctrl-C (código de salida
130) y, en Unix, SIGTERM (código de salida 143). Tras una señal no se escribe
ningún recibo.

`--hold-ttl` fija la duración del bloqueo en segundos: 900 por defecto, de 60 a
3600. Cada objeto debe llegar dentro de la mitad de esa duración, así que
aumente el valor para objetos grandes.

El comando informa uno de tres resultados:

| Resultado | Código de salida | Significado |
| --- | --- | --- |
| `verified` | 0 | El archivo está completo. |
| `incomplete` | 1 | No se escribió ningún recibo. Ejecute de nuevo el mismo comando para reanudar. |
| `refused` | 2 | No se copió nada. La ejecución está abierta, depurada u ocultada, su historial tiene un hueco de secuencia, o contiene una referencia que el transporte del runtime no puede obtener. |

Otras copias de seguridad usan el mismo bloqueo, así que una copia se rechaza
con HTTP 409 (código de salida 2) mientras otra lo mantiene; vuelva a
intentarlo más tarde. Un token sin permisos de administrador recibe HTTP 403
(código de salida 4) y no se copia nada. Un Server sin la ruta del bloqueo de
copia de seguridad, o un `--hold-ttl` no válido, termina con el código 1. Los
demás errores de conexión, autenticación y Server conservan sus códigos de
salida habituales.

`dw workflow:history-archive-check <directory>` no necesita un Server. Vuelve a
leer cada fichero e informa `verified`, `incomplete` con un hallazgo codificado
por cada comprobación fallida, o `refused`.

Server native 3.30.0 solo añade un verificador sin conexión,
`durable-workflow-server history-archive verify <directory>`, que
`dw workflow:history-archive` no necesita. El verificador solo
lee el directorio, imprime el informe JSON y termina con 0 solo cuando el
resultado es `verified`.

Un archivo cubre solo la ejecución seleccionada. No es una copia de seguridad
de la base de datos. Se escribe sin cifrar y su vida útil es responsabilidad de
la aplicación. El formato, el alcance y los códigos de hallazgo están en la
[guía de archivos de historial](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md)
del Server.

## Inspección de llamadas a servicios {#service-call-inspection}

Utiliza `dw service-call:describe <endpoint> <service> <operation> <call-id>` para inspeccionar una llamada Nexus duradera en el espacio del endpoint. Por ejemplo, `dw service-call:describe billing invoices create call-42 --namespace=shared --json` devuelve la respuesta completa de Server.

La respuesta conserva el llamante original y el destino vinculado, plazo, estado, resultado, registros de intentos, fallo tipado y referencias retenidas de cargas. Los resultados satisfactorios siguen siendo valores Avro sin pérdida `result_envelope`. Una llamada aceptada o iniciada sigue pendiente; no equivale a un resultado completado satisfactorio.

El comando realiza una única solicitud GET. No pide reintentos, cancelación ni descarga de objetos externos. Server puede conciliar la llamada con el resultado terminal del workflow vinculado al atender la lectura. Se aplican la autorización del espacio y todos los selectores de endpoint, servicio, operación y llamada.

## Comandos de adaptadores puente {#bridge-adapter-commands}

Los comandos puente son herramientas acotadas de entrada y traspaso de eventos de integración. Llaman a los adaptadores del servidor y devuelven la estructura `durable-workflow.v2.bridge-adapter-outcome.contract` en JSON. No ejecutan código de workflow ni gestionan sus transiciones.

| Comando | Finalidad | Opciones importantes |
| --- | --- | --- |
| `dw bridge:webhook <adapter>` | Enviar un evento webhook que inicia, señaliza o actualiza un workflow mediante el plano de control. | `--action=start_workflow\|signal_workflow\|update_workflow`, `--idempotency-key`, `--target`, opciones de entrada, `--correlation`, `--json` |

Ejemplos:

```bash
dw bridge:webhook stripe \
  --action=start_workflow \
  --idempotency-key=stripe-event-1001 \
  --target='{"workflow_type":"orders.fulfillment","task_queue":"external-workflows","business_key":"order-1001"}' \
  --input='{"order_id":"order-1001"}' \
  --json

dw bridge:webhook pagerduty \
  --action=signal_workflow \
  --idempotency-key=pd-event-3003 \
  --target='{"workflow_id":"wf-remediation-42","signal_name":"incident_escalated"}' \
  --input='{"severity":"critical"}'
```

Utiliza los campos de resultado del puente en lugar de inferir comportamiento solo del estado HTTP. `outcome`, `reason`, `control_plane_outcome`, `idempotency_key` y el resumen censurado `target` son el contrato de automatización para duplicados, fallos de enrutamiento, cargas malformadas y traspasos aceptados.

## Comandos de programaciones {#schedule-commands}

| Comando | Finalidad | Opciones importantes |
| --- | --- | --- |
| `dw schedule:create` | Crear una programación. | `--schedule-id`, `--workflow-type`, `--cron`, `--interval`, `--task-queue`, `--timezone`, `--execution-timeout`, `--run-timeout`, `--overlap-policy`, `--jitter`, `--max-runs`, `--paused`, `--note`, opciones de entrada, `--json` |
| `dw schedule:list` | Listar programaciones. | `--status`, `--type`, `--query`, `--limit`, `--next-page-token`, `--json` |
| `dw schedule:describe <schedule-id>` | Describir una programación. | `--json` |
| `dw schedule:update <schedule-id>` | Actualizar especificación o entrada de workflow. | opciones de creación, opciones de entrada, `--json` |
| `dw schedule:pause <schedule-id>` | Pausar una programación. | `--note`, `--json` |
| `dw schedule:resume <schedule-id>` | Reanudar una programación. | `--note`, `--json` |
| `dw schedule:trigger <schedule-id>` | Disparar inmediatamente una programación. | `--overlap-policy`, `--json` |
| `dw schedule:backfill <schedule-id>` | Ejecutar retroactivamente una ventana temporal. | `--start-time`, `--end-time`, `--overlap-policy`, `--json` |
| `dw schedule:delete <schedule-id>` | Eliminar una programación. | `--json` |

Utiliza `--cron` o `--interval` al crear programaciones basadas en intervalos. Utiliza `--paused` para registrar durante el despliegue sin iniciar trabajo todavía.

### Filtrar y paginar programaciones {#schedule-list-filters}

`dw schedule:list` devuelve una página filtrada en el espacio de nombres resuelto. Si se omite `--namespace`, se selecciona el espacio predeterminado resuelto, no todos los espacios. El estado, el tipo de workflow y los predicados de visibilidad se combinan con `AND`. La [verificación de los artefactos publicados normales de CLI y PHP Server](https://github.com/durable-workflow/durable-workflow.github.io/issues/402#issuecomment-6370122227) confirma estas opciones.

| Opción de CLI | Parámetro de consulta de Server | Significado |
| --- | --- | --- |
| `--status` | `status` | `active` o `paused`. |
| `--type` | `workflow_type` | Tipo exacto de workflow. |
| `--query` | `query` | Expresión de visibilidad de programaciones. |
| `--limit` | `page_size` | Tamaño de página de 1 a 200, 50 por defecto. |
| `--next-page-token` | `next_page_token` | Token opaco de continuación de la respuesta anterior. |

En un espacio `production` existente con el atributo keyword `Region` registrado, liste las programaciones pausadas de `orders.rollup` en la región `eu` y la cola de tareas `orders`:

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json
```

Lea `next_page_token` en la respuesta JSON y asigne su valor a `NEXT_PAGE_TOKEN`. Repita el mismo espacio de nombres y los mismos filtros para la página siguiente:

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json \
  --next-page-token="$NEXT_PAGE_TOKEN"
```

Los tokens pertenecen al espacio de nombres y a la selección de filtros. Empiece de nuevo sin token tras cambiar filtros o recibir un rechazo por cursor obsoleto. Cada llamada lee una página actual, no una instantánea fija. Consulte las [restricciones y motivos de rechazo de la API de listas de programaciones](/docs/polyglot/server-api-reference#schedule-list-filters) para conocer la gramática admitida y los campos de respuesta.

## Comandos de workers y colas {#worker-and-task-queue-commands}

| Comando | Finalidad | Opciones importantes |
| --- | --- | --- |
| `dw worker:register [worker-id]` | Registrar un worker con capacidad y compatibilidad, e imprimir su [token de registro](#worker-registration-token). | `--task-queue`, `--runtime`, `--sdk-version`, `--build-id`, `--workflow-type`, `--activity-type`, `--max-workflow-tasks`, `--max-activity-tasks`, `--capability`, `--json` |
| `dw worker:list` | Listar workers. | `--task-queue`, `--status`, opciones globales de salida |
| `dw worker:describe <worker-id>` | Describir un worker. | `--json` |
| `dw worker:heartbeat <worker-id>` | Informar de que un worker registrado sigue activo para que no quede obsoleto, una vez o cada `--interval` segundos hasta que se interrumpa. | `--interval`, `--registration-token`, `--json` |
| `dw worker:deregister <worker-id>` | Dar de baja un worker. | `--json` |
| `dw task-queue:list` | Listar colas activas y estado de admisión. | opciones globales de salida |
| `dw task-queue:describe <queue>` | Describir capacidad, leases, presupuestos de despacho y capacidad pendiente de consultas. | `--json` |
| `dw task-queue:build-ids <queue>` | Inspeccionar estado de cohortes por build id y despliegue de una cola. | `--json` |
| `dw task-queue:drain <queue>` | Marcar una cohorte como drenando para que deje de reclamar tareas nuevas. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:resume <queue>` | Borrar un drenaje anterior para volver a reclamar tareas. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retirement <queue>` | Muestra qué bloquea todavía la retirada de una cohorte de compilación o de toda la cola, con recuentos, muestras y pasos de recuperación. Solo lectura. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retire <queue>` | Retira una cohorte de compilación o toda la cola solo cuando nada depende de ella; un rechazo no cambia nada. | `--build-id <value>`, `--unversioned`, `--expected-revision <revision>`, `--json` |
| `dw task-queue:pause-activities <queue>` | Retener el despacho de nuevas actividades en una cola de tareas hasta reanudarlo. | `--reason <text>`, `--json` |
| `dw task-queue:resume-activities <queue>` | Reanudar el despacho de actividades en una cola de tareas pausada. | `--json` |
| `dw task-queue:activity-dispatch <queue>` | Mostrar si el despacho de actividades está pausado, y quién lo pausó o reanudó, cuándo y por qué. | `--json` |

Los comandos de cola son la vista operativa preferida para diagnosticar limitación, capacidad y ausencia de workers. Consulta [Admisión en colas de tareas](/docs/polyglot/task-queue-admission) para la política del servidor y [Despliegue de workers por build id](/docs/polyglot/worker-build-id-rollout) para transición de sin versión a versionado, canary, drenaje y reversión.

`dw task-queue:drain` y `dw task-queue:resume` requieren `--build-id <value>` para una cohorte concreta o `--unversioned` para workers registrados sin `build_id`. Combinarlos falla de inmediato por opción no válida. Ambos son idempotentes: repetir el drenaje no desplaza `drained_at` y reanudar una cohorte ya activa no cambia nada.

`dw task-queue:retirement` y `dw task-queue:retire` (CLI 2.12.0 y posteriores) inspeccionan y retiran una cohorte de compilación (`--build-id <value>` o `--unversioned`) o, sin ninguna de las dos opciones, todas las cohortes de la cola:

```bash
dw task-queue:retirement orders --build-id build-2026.04.20-a3f
dw task-queue:retire orders --build-id build-2026.04.20-a3f --expected-revision=sha256:...
```

La inspección es de solo lectura. Cuando el destino se puede retirar, imprime el comando `dw task-queue:retire` correspondiente, vinculado a la revisión de inventario inspeccionada. El servidor repite la comprobación al retirar. Una retirada rechazada es HTTP 409 y no cambia nada: `dw` muestra cada bloqueo con su paso de recuperación y termina con el código `2`. Ambos comandos necesitan un servidor que anuncie `capabilities.worker_build_retirement` (servidor nativo 3.14.0 o posterior); con cualquier otro servidor, `dw` termina con el código `8` antes de enviar la solicitud. Consulta [Retirar una compilación o una cola](/docs/polyglot/worker-build-id-rollout#retire-a-build-or-queue) para el recorrido completo.

`dw task-queue:pause-activities`, `dw task-queue:resume-activities` y `dw task-queue:activity-dispatch` (CLI 2.7.0 y posteriores) pausan, reanudan y muestran el despacho de actividades en una cola de tareas del namespace seleccionado, por ejemplo durante una caída de un servicio externo:

```bash
dw task-queue:pause-activities orders --reason='payments vendor outage'
dw task-queue:activity-dispatch orders
dw task-queue:resume-activities orders
```

Mientras una cola está pausada, no se concede ningún lease de tarea de actividad en ella. Las tareas listas siguen listas y conservan su número de intentos, las actividades que ya se ejecutan terminan y los plazos de actividad siguen corriendo, así que un timeout schedule-to-start o schedule-to-close sigue disparándose. Las tareas de workflow, señales, consultas y updates se entregan como antes. `--reason` admite hasta 1000 caracteres. Pausar y reanudar son idempotentes: `--json` devuelve el `outcome` del Server (`paused`, `already_paused`, `resumed` o `not_paused`) con el estado `activity_dispatch`. Una pausa no es un drenaje de build-id: para detener los workers de un build, use `dw task-queue:drain`.

Los tres comandos necesitan un Server que anuncie `capabilities.task_queue_activity_dispatch_pause` (Server nativo 3.8.0 o posterior). Con cualquier otro Server, incluido el Server PHP 2.x publicado, `dw` termina con el código `8` antes de enviar la solicitud. `dw task-queue:describe` y `dw task-queue:list` muestran el estado del despacho de actividades cuando el Server lo informa.

## Workers y clientes sin SDK {#scaffold}

`dw scaffold` escribe un worker o un cliente pequeño para un lugar donde no encaja un SDK, como un trabajo de cron, un paso de CI o un contenedor mínimo. Necesita `dw` 2.39.0 o posterior:

```bash
# A worker for the activity type greet
dw scaffold worker --kind=activity --type=greet --queue=demo

# A worker for the workflow type greeting, which runs greet and returns its result
dw scaffold worker --kind=workflow --type=greeting --queue=demo

# A script that starts greeting, reads its result, and sends signals, updates and messages
dw scaffold client --type=greeting --queue=demo
```

Inicia los dos workers y después ejecuta el workflow:

```bash
dw server:start-dev            # in its own terminal
./greet-activity-worker.sh     # in its own terminal
./greeting-workflow-worker.sh  # in its own terminal

./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

| Opción | Significado |
| --- | --- |
| `--lang` | `bash` (predeterminado) o `python`. Los nombres de los archivos de Python usan guiones bajos, como `greet_activity_worker.py`. |
| `--kind` | Lo que ejecuta un worker: `activity` o `workflow`. |
| `--type` | El tipo de actividad o de workflow. Un cliente inicia este tipo de workflow, `greeting` de forma predeterminada. |
| `--queue` | La cola de tareas, `default` de forma predeterminada. |
| `--out` | El directorio en el que se escribe, el actual de forma predeterminada. |
| `--force` | Reemplazar los archivos que hayas modificado. Sin esta opción, `dw` no los toca y termina con el código de salida 2. |

Cada script lee `avro_json.sh` o `avro_json.py`, que se escribe junto a él, así que copia los dos juntos. Los workers de ambos lenguajes pueden atender un mismo workflow.

**Requisitos.** Los scripts de bash necesitan curl y jq 1.7 o posterior. Los scripts de Python necesitan Python 3.9 o posterior y nada más instalado. Ambos necesitan el Server nativo 3.74.0 o posterior, y un worker que encuentra uno anterior lo indica y se detiene. Se conectan con `DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_AUTH_TOKEN` y `DURABLE_WORKFLOW_NAMESPACE` y, sin estas variables, a `dw server:start-dev`.

**Ajustes del Server.** `dw server:start-dev` tiene activados los ajustes de Avro JSON. En cualquier otro Server están desactivados hasta que [los actives](/docs/polyglot/avro-json-workers/#switches-and-capabilities). Un worker de actividad necesita los tres ajustes de actividad; un worker de workflow, los tres ajustes de workflow; y `signal`, `update` y `message` del cliente, un ajuste de [entrada de clientes](/docs/polyglot/avro-json-workers/#client-input) cada uno. Un script nombra cualquier ajuste que le falte.

**La función que editas.** El `handle()` de un worker de actividad recibe los argumentos de la actividad y devuelve su resultado. En bash los recibe como un array JSON en `$1` e imprime el resultado como JSON, y la actividad falla cuando falla un comando, con stderr como mensaje. En Python recibe y devuelve valores de Python, y la actividad falla cuando lanza una excepción. El `handle()` de un worker de workflow recibe los argumentos y los resultados obtenidos hasta el momento, y devuelve el paso siguiente: una actividad, un resultado o un fallo.

**Reintentos.** El workflow decide cuántas veces se intenta una actividad, no el worker. Sin una `retry_policy`, una actividad tiene un solo intento, así que una actividad falla si se mata su worker. El worker de workflow generado muestra cómo permitir más. Mientras se ejecuta `handle()`, el worker renueva su lease de la actividad. Ctrl+C o SIGTERM le permite terminar e informar antes de detenerse.

**Tipos de valores.** Los valores conservan su tipo, y los mapas, el orden de sus miembros. Python usa `int`, `float`, `str` y `bytes`. En bash, y en las líneas de comandos de ambos clientes:

- `7` es un número entero y `7.0`, uno decimal. jq elimina el `.0` cuando calcula, así que `14 / 2` es el número entero `7`. Usa la función `double` de `avro_json.sh` para que un resultado siga siendo decimal: `jq "$AVRO_JSON .[0] / 2 | double"`.
- Los bytes se escriben como `{"$type": "bytes", "base64": "AP8="}`.

El `start` de un cliente envía JSON simple. No puede llevar bytes, y un objeto vacío, `{}`, llega al workflow como un array vacío.

**Cuándo usar un SDK en su lugar.** Un worker de workflow generado sirve para una serie fija de actividades. No reproduce código de workflow, así que las señales, los temporizadores, los pasos en paralelo, los workflows hijos y los cambios versionados necesitan un SDK. También lo necesitan los valores que superan el umbral de [almacenamiento externo de payloads](/docs/features/external-payload-storage/) del espacio de nombres, que estos scripts no pueden leer. Se detienen con un mensaje cuando encuentran uno.

## Comandos del protocolo de workers {#worker-protocol-commands}

Son herramientas de protocolo de bajo nivel para diagnóstico, pruebas básicas y experimentos sin SDK. Los workers normales deben utilizar el bucle de worker de su SDK o un script de [`dw scaffold`](#scaffold).

| Comando | Finalidad | Opciones importantes |
| --- | --- | --- |
| `dw workflow-task:poll <worker-id>` | Sondear una tarea de workflow. | `--task-queue`, `--build-id`, `--poll-request-id`, `--history-page-size`, `--accept-history-encoding`, `--registration-token`, `--json` |
| `dw workflow-task:history <task-id> <page-token>` | Obtener la siguiente página de historial de una tarea con lease. | `--lease-owner`, `--attempt`, `--registration-token`, `--json` |
| `dw workflow-task:complete <task-id> <attempt>` | Completar una tarea de workflow con un resultado JSON o cargas de comandos, enviados como payloads Avro. | `--lease-owner`, `--complete-result`, `--command`, `--registration-token`, `--json` |
| `dw workflow-task:fail <task-id> <attempt>` | Informar de un fallo de ejecución de tarea para reintento o diagnóstico. Distinto de completar con `fail_workflow`. | `--lease-owner`, `--message`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw query-task:poll <worker-id>` | Sondear y obtener lease de una consulta enrutada. | `--task-queue`, `--json` |
| `dw query-task:complete <query-task-id> <attempt>` | Completar una consulta con lease con resultado JSON y sobre coincidente. | `--lease-owner`, `--result`, `--registration-token`, `--json` |
| `dw query-task:fail <query-task-id> <attempt>` | Informar de fallo de consulta con lease y motivo legible por máquinas. | `--lease-owner`, `--message`, `--reason`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw activity-task:poll <worker-id>` | Sondear y obtener lease de una tarea de actividad. | `--task-queue`, `--build-id`, `--poll-request-id`, `--registration-token`, `--json` |
| `dw activity:complete <task-id> <attempt-id>` | Completar un intento de actividad con lease con un resultado JSON, enviado como payload Avro. | `--lease-owner`, opciones de entrada, `--registration-token`, `--json` |
| `dw activity:fail <task-id> <attempt-id>` | Fallar un intento de actividad con lease. | `--lease-owner`, `--message`, `--type`, `--non-retryable`, `--details`, `--registration-token`, `--json` |

Utiliza `workflow-task:fail` para fallos del worker como divergencias de reproducción o errores de deserialización; se dirige a `POST /worker/workflow-tasks/{taskId}/fail`. Completar una tarea con un comando que falle el workflow es otra operación y utiliza `workflow-task:complete` con la carga correspondiente.

`query-task:poll`, `query-task:complete` y `query-task:fail` operan sobre consultas enrutadas en `/worker/query-tasks/…`. Los workers normales obtienen consultas mediante su manejador SDK; la CLI sirve para diagnóstico, paridad CLI/SDK y experimentos sin SDK. Los fallos usan por defecto `--reason=query_rejected`; utiliza un motivo estable como `unknown_query`, `decode_failure` o un identificador del runtime para distinguir rechazos esperados de errores de runtime. El Server native enruta las consultas solo a workers que registran la capacidad `query_tasks`, así que registra un worker de CLI con `--capability=query_tasks` antes de que sondee consultas.

### Token de registro del worker {#worker-registration-token}

El Server native 3.50.0 y posteriores rechazan una solicitud de lease que no lleve el token de registro de worker vigente del propietario del lease. Esto incluye el Server de desarrollo que ejecuta `dw server:start-dev`. Los comandos que envían solicitudes de lease son `workflow-task:complete`, `workflow-task:fail`, `workflow-task:history`, `activity:complete`, `activity:fail`, `query-task:complete` y `query-task:fail`; `worker:heartbeat` también lo necesita. Sin el token, el Server responde `409 lease_credential_mismatch`. La CLI 2.17.1 y posteriores lo envían desde `--registration-token` o, si falta la opción, desde la variable de entorno `DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN`. `workflow-task:poll` y `activity-task:poll` también lo envían.

El token es el `registration_token` que devuelve `worker:register`. La salida legible por personas lo imprime y `--json` lo incluye:

```bash
export DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN=$(dw worker:register cli-worker \
  --task-queue=orders --workflow-type=orders.Checkout --capability=query_tasks \
  --json | jq -r .registration_token)
dw workflow-task:poll cli-worker --task-queue=orders --json
```

Registrar de nuevo el mismo ID de worker reemplaza el token, y el anterior deja de funcionar. Da a cada worker en ejecución su propio ID. El Server deja de ofrecer tareas a un registro que no ha informado durante 30 segundos. Desde la CLI 2.18.0, `dw worker:heartbeat` informa de que el worker sigue activo; con `--interval` se repite hasta que se interrumpe o se rechaza un heartbeat. Mantén uno en ejecución en segundo plano mientras manejas el worker a mano:

```bash
dw worker:heartbeat cli-worker --interval=10 &
```

Los resultados de workflow, los argumentos y resultados de actividad, los detalles de fallo y los resultados de consulta son payloads Avro. Desde la CLI 2.18.0, `dw` los acepta como JSON y codifica cada uno en un sobre `{"codec":"avro","blob":"..."}` con el codec del SDK de Rust, como hacen los SDK. Esto abarca `--complete-result`, los campos de payload de cada `--command`, la entrada de `activity:complete`, `activity:fail --details` y `query-task:complete --result`. Una tarea de workflow completada sin resultado devuelve null. Un sobre explícito, como el sobre `arguments` de una tarea con lease, se envía sin cambios:

```bash
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker \
  --command='{"type":"schedule_activity","activity_type":"orders.charge","arguments":["order-42"],"queue":"orders"}'
dw activity:complete TASK_ID ATTEMPT_ID --lease-owner=cli-worker --input='{"charged":true}'
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker --complete-result='{"total":42}'
```

### Páginas de historial de tareas de workflow {#workflow-task-history-pages}

`workflow-task:history` envuelve para diagnóstico el endpoint de páginas del plano de workers. Utilízalo solo tras recibir una tarea con lease y `next_history_page_token` desde `workflow-task:poll`; los workers normales deben dejar las páginas adicionales a su SDK.

<!-- docs-example id="cli.workflow-task-history.command" -->
```bash
dw workflow-task:history workflow-task-01 history-page-2 \
  --lease-owner=python-worker-1 \
  --attempt=2 \
  --json
```

La salida JSON es la respuesta del servidor sin renombrar campos:

<!-- docs-example id="cli.workflow-task-history.response" -->
```json
{
  "history_events": [
    {"event_id": 2, "event_type": "ActivityScheduled", "payload": {}}
  ],
  "total_history_events": 4,
  "next_history_page_token": "history-page-3"
}
```

La automatización debe leer `history_events`, `total_history_events` y `next_history_page_token`. El endpoint de historial de workers no utiliza los campos `events` ni `next_page_token` del historial de ejecuciones del plano de control.

## Comandos de espacios de nombres y atributos de búsqueda {#namespace-and-search-attribute-commands}

| Comando | Finalidad | Opciones importantes |
| --- | --- | --- |
| `dw namespace:list` | Listar espacios de nombres. | opciones globales de salida |
| `dw namespace:create <name>` | Crear un espacio. | `--description`, `--retention`, `--json` |
| `dw namespace:describe <name>` | Describir un espacio. | `--json` |
| `dw namespace:update <name>` | Actualizar sus metadatos. | `--description`, `--retention`, `--json` |
| `dw namespace:set-storage-driver <name> <driver>` | Configurar la política de almacenamiento externo para cargas codificadas que superen el umbral. | `--threshold-bytes`, `--uri`, `--disable`, `--json` |
| `dw storage:test` | Probar ida y vuelta de una carga pequeña en línea y otra grande externa mediante la política seleccionada o un controlador alternativo. | `--driver=local`, `--small-bytes`, `--large-bytes`, opciones globales, `--json` |
| `dw search-attribute:list` | Listar atributos de búsqueda. | opciones globales de salida |
| `dw search-attribute:create <name> <type>` | Registrar un atributo de búsqueda. | `--json` |
| `dw search-attribute:delete <name>` | Eliminar un atributo de búsqueda. | `--json` |

Los tipos de atributos son valores compatibles con el servidor como `keyword`, `text`, `int`, `double`, `bool`, `datetime` y `keyword_list`.

Los comandos de almacenamiento externo llaman a la API de almacenamiento del espacio de nombres. El Server solo almacena cargas externas con el controlador `local`, en un directorio del sistema de archivos que `--uri` indica como URI `file://`. Sin `--uri`, el Server usa `storage/app/external-payloads/<namespace>` dentro de su directorio de trabajo. En un despliegue de varios nodos, monta un único directorio compartido en la misma ruta en cada proceso del Server. Usa `--disable` para conservar la política e impedir nuevas externalizaciones de cargas.

`dw` solo acepta `local` como controlador de `namespace:set-storage-driver` y `storage:test --driver`. Desde la CLI 2.35.0 rechaza cualquier otro controlador, incluidos `s3`, `gcs` y `azure`, con `driver must be one of: local.`, y rechaza un valor para `--disk`, `--bucket`, `--prefix`, `--region`, `--endpoint` o `--auth-profile`. Ambos rechazos terminan con código de salida 1 y no envían ninguna solicitud. Las versiones anteriores de la CLI los enviaban: el Server rechaza una política que indique otro controlador con `422 development_external_storage_driver_unqualified`, conserva solo `--uri` de una política `local` y responde a `storage:test --driver` con `storage_driver_unavailable` para cualquier controlador distinto del del espacio de nombres.

Ejemplos:

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=2097152 \
  --json

dw storage:test --namespace=billing --large-bytes=2097152 --json
dw storage:test --namespace=billing --driver=local --small-bytes=128 --large-bytes=3145728 --json
```

En JSON, `namespace:set-storage-driver` devuelve la carga del espacio con su política `external_payload_storage`. `storage:test` devuelve estado diagnóstico y objetos `small_payload` y `large_payload`; la automatización debe decidir según esos campos, no según la tabla.

Este diagnóstico es también la comprobación más rápida del contrato de sobres de referencia. Un resultado satisfactorio de carga grande demuestra que la política puede escribir bytes codificados, devolver una referencia `durable-workflow.v2.external-payload-reference.v1`, leer el objeto y verificar `size_bytes` y `sha256`. Trata un fallo como problema de política de almacenamiento antes de permitir que los workflows externalicen cargas en ese espacio.

## Comandos del sistema {#system-commands}

Exponen pasadas de mantenimiento como operaciones explícitas automatizables.

| Comando | Finalidad | Opciones importantes |
| --- | --- | --- |
| `dw system:repair-status` | Mostrar estado/trabajo pendiente de reparación. | `--json` |
| `dw system:repair-pass` | Ejecutar una pasada de reparación. | `--run-id`, `--limit`, `--json` |
| `dw system:activity-timeout-status` | Mostrar estado/trabajo pendiente de vencimientos de actividad. | `--json` |
| `dw system:activity-timeout-pass` | Ejecutar una pasada de vencimientos de actividad. | `--task-id`, `--limit`, `--json` |
| `dw system:retention-status` | Mostrar estado/trabajo pendiente de retención. | `--json` |
| `dw system:retention-pass` | Ejecutar una pasada de limpieza por retención. | `--run-id`, `--limit`, `--json` |

En procedimientos, consulta el estado antes de ejecutar pasadas para ver el alcance pendiente antes de modificar el servidor.

## Comandos de esquemas {#schema-commands}

| Comando | Finalidad | Opciones importantes |
| --- | --- | --- |
| `dw schema:list` | Listar esquemas publicados legibles por máquinas. | sin conexión al servidor |
| `dw schema:show <command-name>` | Mostrar el JSON Schema incluido para la salida de un comando. | `--output=json\|jsonl`; sin conexión al servidor |
| `dw schema:manifest` | Mostrar el manifiesto de esquemas. | sin conexión al servidor |

Son útiles si un cliente IA o trabajo CI necesita el contrato actual del plano de control, respuesta o salida sin extraer texto de documentación. El [manifiesto v4 actual](https://durable-workflow.github.io/cli-json-envelopes/v4/manifest.json) vincula todos los sobres JSON y esquemas JSONL por registro mediante resolutor público y resumen criptográfico. Los campos de cargas de inicio/ejecución y consulta/actualización solo aceptan `avro`. Los [manifiestos v3](https://durable-workflow.github.io/cli-json-envelopes/v3/manifest.json) y [v2](https://durable-workflow.github.io/cli-json-envelopes/v2/manifest.json) conservan sus bytes originales para consumidores fijados a esas revisiones.

## Contrato de salida y códigos de salida {#output-and-exit-contract}

Utiliza `--output=json` para un objeto y `--output=jsonl` si un listado alimenta un procesador de flujos. Las tablas para personas pueden mejorar con el tiempo; los nombres de campos JSON son el contrato de automatización.

Todos los comandos utilizan la política estable documentada en la [guía de CLI](/docs/polyglot/cli#exit-codes):

| Código | Significado |
| --- | --- |
| `0` | Éxito. |
| `1` | El comando se ejecutó pero falló genéricamente. |
| `2` | Uso local o validación no válidos. |
| `3` | Fallo de red o transporte. |
| `4` | Fallo de autenticación o autorización. |
| `5` | Recurso no encontrado. |
| `6` | Fallo `5xx` del servidor. |
| `7` | Tiempo de espera agotado. |
| `8` | Fallo de compatibilidad: el comando se negó antes de enviar la solicitud. |
| `9` | Una clave de comando de señal o actualización ya identifica otro comando (`request_id_conflict`, CLI 2.11.0+). |
| `10` | Una clave de comando de señal o actualización coincide con una identidad heredada ambigua (`request_id_ambiguous`, CLI 2.11.0+). |

Para paquetes de soporte, recopila `dw doctor --output=json`, `dw server:info --output=json` y `dw debug workflow <workflow-id> --output=json`.

## Guías relacionadas {#related-guides}

- [CLI](./cli.mdx) cubre instalación, perfiles y códigos de salida.
- [Servidor](./server.md) documenta el plano de control HTTP que llaman los comandos.
- [Capacidades de clientes y workers](./cli-python-parity.md) compara las interfaces de cliente y worker de CLI, Go, PHP, Python, Rust y TypeScript.
