---
title: "Trasladar cargas entre runtimes"
description: "Drene las ejecuciones existentes y dirija los nuevos inicios a otro despliegue autogestionado de Server."
tags:
  - migration
  - operations
  - polyglot
---

# Trasladar cargas entre runtimes {#moving-between-runtimes}

Dirija nuevos inicios al destino mientras las ejecuciones existentes terminan en su origen. Este procedimiento cubre runtimes independientes de modo servicio. Exportar el historial conserva evidencia, pero no transfiere una ejecución activa originada en Server. La [importación de embedded v2](./embedded-to-server.md#phase-e-import-eligible-embedded-v2-runs) admite solo orígenes embedded elegibles.

## Elegir el destino {#paths}

| Traslado | Preparación del destino |
| --- | --- |
| Server autogestionado a otro Server autogestionado | Despliegue el destino con su propia base de datos autoritativa, almacenamiento de payloads y credenciales. Siga la [guía de despliegue](../deployment.md). |
| De PHP Server 2.x al Server actual | [Migrar desde PHP Server 2.x](#php-server-2). |

## Migrar desde PHP Server 2.x {#php-server-2}

PHP Server 2.x terminó con la versión 2.11.8 y no recibe correcciones de
seguridad. Su imagen contiene una versión de Laravel con vulnerabilidades
conocidas. Hasta que haya migrado, bloquee delante de él todas las solicitudes a
`/storage/*` y lea el
[aviso de seguridad](https://github.com/durable-workflow/server/blob/3f21b754418ffea5e786f2bd48481a35c92ab1a2/docs/security/retired-php-server-2026-11-13.md).

Hay dos caminos:

- **Dejar que termine lo que está en curso.** Inicie el Server actual junto al
  antiguo, envíe allí los workflows nuevos y detenga el antiguo cuando haya
  terminado su última ejecución. El resto de esta página describe este camino.
- **Tomar el control de su base de datos.** `upgrade-takeover` convierte la base de
  datos de PHP Server 2.11.8 en una para el Server actual. Funciona con SQLite,
  MySQL 8.0 y PostgreSQL 17. Antes, detenga todos los procesos PHP y haga una copia
  de seguridad, porque la única vuelta atrás es restaurarla. Ensáyelo con una copia.
  La [guía de toma de control](%%artifact.serverTakeoverRunbookUrl%%) contiene los
  comandos y enumera lo que se rechaza.

El Server actual no tiene Redis, worker de cola, planificador ni comando de
inicialización, y no acepta firmas HMAC. En su lugar, dé a sus clientes y workers
un [token](./server.md#authentication).

### Ajustes de Server 2.x que impiden el arranque {#settings-that-stop-the-start}

Quite estos ajustes del entorno antes de iniciar el Server actual. Si alguno tiene
un valor distinto del predeterminado, el Server se niega a arrancar e indica cuál.
La [referencia del Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#settings-native-refuses)
enumera los valores aceptados.

| Área | Ajustes |
| --- | --- |
| Roles de proceso | `DW_MODE`, `DW_SERVER_PROCESS_CLASS`, `DW_SERVER_TOPOLOGY_SHAPE`, `DW_TASK_DISPATCH_MODE`, `DW_V2_MULTI_NODE` |
| Inicio de sesión | `DW_AUTH_DRIVER=signature`, `DW_AUTH_PROVIDER`, `DW_PRINCIPAL_TOKENS`, `DW_AUTH_BACKWARD_COMPATIBLE=false`, `DW_TRUST_FORWARDED_ATTRIBUTION_HEADERS` |
| Namespaces y protocolo | `DW_DEFAULT_NAMESPACE`, `DW_WORKER_PROTOCOL_VERSION` |
| Asignaciones de manejadores de actividades | `DW_EXTERNAL_EXECUTOR_CONFIG_PATH`, `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` |
| Límites de tareas | `DW_WORKFLOW_TASK_MAX_*`, `DW_ACTIVITY_TASK_MAX_*`, `DW_TASK_QUEUE_ADMISSION_OVERRIDES`, `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE` |
| Límites de namespace | `DW_NAMESPACE_MAX_*`, `DW_NAMESPACE_HARD_MAX_*`, `DW_NAMESPACE_ADMISSION_OVERRIDES`, `DW_NAMESPACE_DURABLE_*` |
| Límites de servicio | `DW_SERVICE_BOUNDARY_*`, `DW_MAX_NEXUS_OPERATIONS_PER_CALLER`, `DW_MAX_OPERATION_NAME_LENGTH` |
| Almacenamiento | `DW_EXTERNAL_PAYLOAD_S3_BUCKET`, `DW_STORAGE_CONNECTION`, `DW_SERIALIZER`, `DW_V2_LEGACY_SCHEDULE_STORAGE_TIMEZONE`, `DW_WORKFLOW_MEMO_MIGRATION_RECOVERY` |
| Compatibilidad de workers | `DW_V2_NAMESPACE`, `DW_V2_CURRENT_COMPATIBILITY`, `DW_V2_SUPPORTED_COMPATIBILITIES`, `DW_V2_COMPATIBILITY_*`, `DW_V2_PIN_TO_RECORDED_FINGERPRINT`, `DW_V2_FLEET_VALIDATION_MODE` |
| Motor y métricas | `DW_V1_ENABLED`, `DW_V2_LIMIT_COMMAND_BATCH_SIZE`, `DW_V2_TASK_REPAIR_REDISPATCH_AFTER_SECONDS`, `DW_V2_TASK_REPAIR_SCAN_LIMIT`, `DW_V2_TASK_REPAIR_FAILURE_BACKOFF_MAX_SECONDS`, `DW_METRICS_PROMETHEUS_*`, `DW_METRICS_WORKFLOW_TASK_FAILURE_TYPE_LIMIT`, `DW_EXPOSE_PACKAGE_PROVENANCE` |

### Migrar una asignación de PHP Server 2.x {#moving-a-php-server-2x-mapping}

Quite `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` y
`DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` antes de iniciar el Server nativo. Para
conservar el endpoint HTTPS, páselo a un transportador de llamadas de servicio:

- Copie el transportador en el archivo de transportadores. Los transportadores y
  `auth_refs` usan los mismos nombres de campo que en
  `durable-workflow.external-executor.config`. Añada `namespaces` y defina
  `auth_ref` en el propio transportador, porque el archivo de transportadores no
  tiene `defaults`, `mappings` ni overlays.
- Use una referencia de autenticación `env`, `token_file` o `hmac_sha256`. El
  Server nativo rechaza `profile`, `mtls` y `signed_headers`.
- Publique una operación de servicio por cada asignación anterior. Ponga el
  `handler` de la asignación en el `handler_binding` de la operación y, desde el
  workflow, llame a la operación en lugar de programar una actividad.

El endpoint sigue recibiendo un sobre `external-task-input` y devolviendo un sobre
`external-task-result`.

### Migrar una instalación de Helm {#moving-a-helm-release}

El chart 5.12.0 es el último que puede ejecutar PHP Server 2.x con
`runtime: php`. Pase primero la instalación al Server actual con el chart 5.x y
actualice después al chart 6.

## Preparar ambos runtimes {#prepare}

Registre cada endpoint de origen, namespace, ID de instancia y ejecución, cola de tareas, tipos de workflow/activity y dependencias del almacén de payloads. Conserve una vía de recuperación probada para el almacenamiento autogestionado. Verifique la versión y capacidades reales del destino, credenciales por rol, registros de workers y tipos anunciados.

## Cambiar nuevos inicios en grupos pequeños {#cutover}

1. Ejecute el destino y sus workers junto al origen. Complete un canario con identidad única, actividades representativas y resultados. Aísle sus efectos del trabajo empresarial real.
2. Inventaríe todos los productores de inicios: llamadas de aplicación, programaciones, adaptadores webhook/bridge y llamadas de servicio. Elija un punto de corte para una familia de workflows. Coordine las pausas de programaciones y el registro del destino para que ambos runtimes no inicien la misma ocurrencia.
3. Dirija los nuevos inicios de esa familia al destino. Mantenga en la aplicación un registro del endpoint y namespace que aceptaron cada workflow. Reutilizar una clave de negocio en otro runtime no ofrece deduplicación entre runtimes.
4. Mantenga señales, aprobaciones, actualizaciones, consultas, cancelación y lecturas de resultados/historial en el runtime propietario. Conserve workers, colas, temporizadores, credenciales y acceso a payloads del origen. Cambiar la URL del cliente no mueve trabajo aceptado ni sus leases de actividad.
5. Compruebe resultados y fallos antes de trasladar la siguiente familia. Si el resultado de un inicio es incierto por el transporte, resuélvalo en el runtime original antes de enviarlo a otro. Una ejecución de larga duración que nunca alcanza un estado terminal no se ha drenado.

## Conservar evidencia antes de retirar el origen {#preserve-evidence}

Exporte el historial que deba conservar, incluida cada ejecución de continuación necesaria, los bytes originales de payload y los codecs. Compruebe integridad y completitud con un consumidor compatible y conserve la identidad exacta del productor. La [guía de exportación y replay](../testing.md#service-sdk-replay) explica las comprobaciones separadas. Los archivos de auditoría no habilitan la importación activa de ejecuciones originadas en Server.

Use el productor que realmente sirve la exportación. Siga la [calificación independiente del productor HTTP y la imagen de Server](https://github.com/durable-workflow/server/issues/692). Los paquetes antiguos con pérdida siguen siendo inválidos. No cambie números ni checksums para forzar su aceptación, ni destruya el origen autoritativo mientras la evidencia necesaria no esté disponible o no pueda verificarse.

## Retirar el origen al final {#retire-source}

Confirme que no quedan ejecuciones no terminales del origen en todos los namespaces relevantes y todas las páginas de listas. Incluya padres/hijos en espera y ejecuciones creadas por productores restantes. Un endpoint sano, una primera página vacía o métricas no disponibles no prueban que no haya trabajo abierto. Confirme que ningún cliente, callback o worker depende del origen y que los archivos necesarios se pueden leer.

Desaprovisionar elimina datos activos y credenciales; no es pausar y reanudar.

## Revertir el enrutamiento sin trasladar ejecuciones {#rollback}

Devuelva los inicios futuros únicamente a un origen sano y compatible. Las ejecuciones ya aceptadas por el destino siguen siendo suyas y necesitan sus workers y su enrutamiento de comandos hasta terminar. Conserve ambos registros de propiedad y evite inicios duplicados. No restaure almacenamiento antiguo sobre estado aceptado más reciente ni reactive una segunda copia de una ejecución.
