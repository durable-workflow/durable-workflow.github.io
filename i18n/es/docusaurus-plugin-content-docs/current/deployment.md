---
sidebar_position: 13
title: Despliegues autogestionados
description: Elige una opción admitida de alojamiento propio de Durable Workflow y el artefacto del que partir.
---

# Despliegues autogestionados {#self-hosting-deployments}

Las ejecuciones existentes permanecen en el origen mientras se trasladan los nuevos inicios.

Durable Workflow admite varias topologías autogestionadas. Elige la más
sencilla que corresponda al entorno que operas y define explícitamente el
contrato de imagen, base de datos, caché, autenticación, disponibilidad y actualización.

Esta guía cubre la distribución del servidor independiente. Para llevar al Server
una aplicación que ejecuta la biblioteca Laravel integrada, sigue
[Llevar una aplicación Laravel al modo servicio](/docs/laravel-adoption/). No promete
replicación multirregión, conmutación regional automática ni retorno a la región original.

Server 3.52.1 y posteriores incluyen Waterline, la interfaz de operador. Está
desactivado de forma predeterminada; define `DW_WATERLINE_ENABLED=true` en
Server para servirlo en `/waterline`. Consulta [Waterline incorporado en Server](/docs/monitoring/#built-in-waterline).
La imagen de servicio separada `durableworkflow/waterline` está obsoleta y
recibe correcciones de seguridad hasta 2027-06-30; abandónala siguiendo la
[guía de migración](/docs/waterline-migration/).

El Server actual es el Server nativo 3.x (`%%artifact.serverDockerHubImage%%`).
Se ejecuta como un único proceso por nodo: crea y comprueba su propio esquema de
base de datos al arrancar y él mismo dispara temporizadores y programaciones y
ejecuta sus pasadas de mantenimiento, así que no hay tarea de inicialización,
worker de cola, programador ni Redis. PHP Server 2.x está congelado en la
versión 2.11.8 y no recibirá más publicaciones.

:::note Instalaciones existentes de PHP Server 2.x

PHP Server 2.11.8 está retirado y sin parche para los avisos de Laravel de noviembre. Esta guía cubre solo el Server nativo; ya no documenta la instalación ni la operación de la pila PHP 2.x. Hasta que un despliegue PHP fijado haya migrado, siga las [condiciones de exposición y medidas de ingress/enlaces firmados](./polyglot/server.md#retired-php-server-security).

Las instalaciones PHP 2.x existentes pueden pasar al Server nativo con `upgrade-takeover` siguiendo el [runbook de toma de control nativa](%%artifact.serverTakeoverRunbookUrl%%). Está cualificado en la imagen publicada 3.0.4 (arm64) para bases de datos escritas por PHP 2.11.8 en SQLite, MySQL 8.0 y PostgreSQL 17. MariaDB, amd64 y las bases de datos de otras versiones de PHP (esquemas 2.8.0–2.11.8) solo tienen cobertura de CI desde el código fuente. La toma de control es unidireccional, exige una copia de seguridad previa y requiere que PHP esté detenido. Rechaza las bases de datos y los estados que no puede trasladar; las [tablas de rechazos](%%artifact.serverTakeoverRunbookUrl%%#refusals) del runbook enumeran cada caso. Ensáyela primero en una copia restaurada de su copia de seguridad. No hay vuelta atrás a PHP después de la toma de control, y está previsto declararla obsoleta en la línea 3.1.x. En Kubernetes, una release de Helm que todavía ejecuta PHP pasa al Server nativo con el chart 5.x antes de actualizar al chart 6; consulte [Chart Helm para Kubernetes](#helm-chart-for-kubernetes).

:::

## Matriz de soporte de despliegue {#deployment-support-matrix}

| Opción | Punto de partida | Usos admitidos | Qué no promete | Cuándo empieza el soporte comercial |
| --- | --- | --- | --- | --- |
| Desarrollo local y entornos internos que no son de producción | [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) con `%%artifact.serverImageEnv%%` | Máquina de desarrollo, demostraciones en LAN, pruebas compartidas, integración de SDK y workers | Producción expuesta a Internet, garantías de copias duraderas, rotación estricta de secretos, conmutación multinodo | Necesitas convertir una instalación de desarrollo en procedimientos de producción |
| Producción en un solo nodo | [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) con archivo de entorno de producción, volúmenes de MySQL y de almacenamiento de Server, un token compartido robusto más tokens por rol, copias, TLS mediante proxy inverso e imágenes fijadas por etiqueta o resumen | VM, VPS o anfitrión Docker interno con estado de workflow persistente y operación sencilla | Alta disponibilidad del anfitrión, conmutación automática de base de datos, recuperación multirregión, cambios mayores de topología sin interrupción | El despliegue atiende tráfico de producción y quieres revisar copias, restauración, autenticación, TLS, actualización o reversión |
| Clúster pequeño | Dos o tres réplicas nativas de `%%artifact.serverDockerHubImage%%` detrás de un balanceador sin estado, como en el [contrato de clúster pequeño](https://github.com/durable-workflow/server/blob/main/docs/small-cluster-validation.md), con una base de datos MySQL o PostgreSQL externa compartida, un volumen compartido para los objetos de payload externos del Server y workers escalados de forma independiente | Capacidad horizontal de API y workers cuando un nodo ya no basta; sustitución de réplicas de una en una dentro de una línea menor nativa según el [contrato de actualización gradual](/docs/rolling-upgrades) | Clústeres SQLite, bases de datos activo/activo con varios escritores, actualizaciones graduales de esquema, conmutación regional autoalojada sin intervención, promesas amplias de SLA de «cinco nueves» o «sin interrupciones» y conmutación de alta disponibilidad en una región de forma autónoma hasta que pase su [control de evidencia de publicación](#release-evidence-status) | Necesita planificación de dimensionamiento, dominios de fallo, despliegue o recuperación en más de un host, o pretende afirmar el comportamiento de alta disponibilidad en una región sujeto al control. |
| Chart Helm para Kubernetes | [Chart de Server](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow) en `oci://ghcr.io/durable-workflow/charts/durable-workflow`, con tu base de datos MySQL o PostgreSQL externa, ingress y gestión de secretos | Instalación y actualización repetibles de producción para el Server nativo: un único Deployment de Server con servicio, sondas y políticas. El chart 6.0.0 eliminó `runtime=php`; una instalación PHP 2.x pasa primero al Server nativo con el chart 5.x | Persistencia incluida, infraestructura gestionada del proveedor, multirregión activo/activo, operadores personalizados ni conmutación autónoma de alta disponibilidad en una región hasta superar su [control de evidencia](#release-evidence-status) | Necesitas arquitectura, capacidad, recuperación o cambios específicos del proveedor fuera del contrato de valores publicado |
| Evaluación multirregión activo/pasivo | Un despliegue validado de un nodo o clúster pequeño por región, replicación asíncrona de base de datos de activo a reserva y procedimientos revisados de conmutación y retorno | Evaluación de arquitectura con soporte y ensayo específico de recuperación de desastres regionales | Contrato autónomo probado, multirregión activo/activo, conmutación automática o sin intervención, replicación síncrona entre regiones (RPO=0), visibilidad activa entre regiones o búsqueda federada, ni colas fijadas a región impuestas por el motor | Antes de depender en producción de replicación, conmutación, retorno, RPO o RTO entre regiones |
| Topologías con soporte | Un diseño revisado según su entorno | Multirregión activo/pasivo o activo/activo autoalojado, conmutación regional sin intervención, replicación RPO=0 entre escritores, seguridad y redes a medida, SLO privados, overlays personalizados, planificación de migraciones | Operación autónoma de copiar y pegar | La propia topología forma parte del riesgo del producto. |

La distribución pública está optimizada intencionadamente para el desarrollo local, la producción en un solo nodo y los clústeres pequeños. El chart de Helm es la vía de Kubernetes para equipos que ya operan Kubernetes. El material sobre multirregión activo/pasivo es una guía de evaluación con soporte (véase [Multirregión activo/pasivo](#activepassive-multi-region)), no un contrato autónomo probado. La conmutación de alta disponibilidad en una región —conmutación de la base de datos gestionada, pérdida de un nodo API, pérdida de un worker y reinicio de todos los nodos API dentro de una región— sigue requiriendo soporte mientras el control de evidencia de la publicación exacta permanezca cerrado (véase [Alta disponibilidad y conmutación en una región](#single-region-high-availability-and-failover)). Para despliegues de servidor autoalojados, el multirregión activo/activo, la conmutación regional automática y la validación de Kubernetes gestionado específica de cada proveedor siguen requiriendo soporte porque dependen de sus decisiones de base de datos, almacenamiento, red, seguridad, ejecución y actualización. El chart de Helm publicado es una vía de empaquetado autónoma dentro de esos mismos límites que gestiona el operador. Consulte el [alcance del soporte](/docs/support) para el modelo de soporte comercial.

## Entregables de recuperación para producción {#production-recovery-deliverables}

Llamar a una topología «lista para producción» exige publicar su paquete de
recuperación, además de iniciar contenedores. Conserva la evidencia actual en los
mismos procedimientos que los comandos de despliegue:

| Opción | Paquete mínimo de recuperación publicado |
| --- | --- |
| Producción en un nodo | Calendario de copias, imagen o resumen fijado, ubicación de instantánea de entorno/configuración, retraso máximo de restauración aceptado y fecha del último ensayo correcto de restauración con evidencia. |
| Clúster pequeño | El paquete de un solo nodo más el impacto esperado de perder un nodo API, un nodo worker, el volumen de payload compartido o la base de datos compartida; los pasos para volver a registrar workers tras una restauración; y la postura documentada de actualización gradual o con parada total para la versión actual. |
| Chart Helm para Kubernetes | Paquete del clúster más versión del chart, revisión de valores, resumen de imagen, responsables de ingress y secretos, y último ensayo de actualización/reversión del chart. |
| Evaluación de alta disponibilidad en una región (con soporte mientras el control de evidencia esté cerrado) | El paquete del clúster o de Helm más la evidencia de ensayo de conmutación de la base de datos gestionada, pérdida de un nodo API, pérdida de un worker y reinicio de todos los nodos API, cada uno completado dentro del objetivo de recuperación publicado en el [contrato de alta disponibilidad en una región](#single-region-high-availability-and-failover) sin pérdida de escrituras confirmadas. |
| Evaluación multirregión activo/pasivo (con soporte) | Paquete por región más diseño de replicación y aislamiento del escritor anterior, retraso medido, RPO/RTO a cargo del operador, procedimientos de promoción y retorno y evidencia del ensayo específico. |

Si no puedes producir ese paquete cuando se solicite, trata el entorno como
pruebas hasta documentar y ensayar la recuperación. El
[ámbito operativo del operador](/docs/operator-operating-envelope) define el orden
de restauración, verificación y cadencia de ensayos que deben seguir estos paquetes.

## Seguridad, datos y auditoría {#security-data-and-audit-posture}

Los despliegues autogestionados heredan la mayoría de controles de seguridad del
entorno operado. Publica estos datos junto a la etiqueta de imagen, plan de
migración y evidencia de recuperación:

| Área | Declaración honesta de publicación |
| --- | --- |
| Tratamiento de datos | Argumentos, resultados, historial, memos, atributos de búsqueda, etiquetas, contexto de comandos, auditoría, excepciones y notas pueden contener datos de la aplicación del cliente. Los [identificadores de workflow](./defining-workflows/workflow-id.md#ids-are-visible-metadata), atributos de búsqueda y etiquetas son metadatos visibles para operadores, no almacenes de secretos. Los identificadores siguen en texto claro y no los cubren los códecs de cargas. |
| Cifrado | Usa TLS en todas las interfaces HTTP de producción y configura [TLS de base de datos](./polyglot/server-config-reference.md#database-tls) en cada rol del Server, incluidas las migraciones. El cifrado en reposo corresponde a tu base de datos, almacenamiento de objetos, sistema de archivos, cola, caché y gestor de secretos. El paquete y Server no cifran automáticamente cada campo de carga. |
| Cumplimiento | El paquete abierto y Server autogestionado ofrecen controles y evidencia de auditoría, no una certificación. SOC 2, HIPAA, PCI, ISO o FedRAMP corresponden a tu programa. |
| Registros de auditoría | Comandos de workflow, eventos de auditoría de programaciones, metadatos de exportación y llamadas de servicio aportan evidencia duradera. No son un SIEM completo, DLP, registro externo inmutable ni sistema de conservación legal salvo que añadas esos componentes. |
| Soporte | Aquí se documentan credenciales por rol, TLS, copias, ensayos de restauración y topologías autónomas acotadas. Identidad avanzada, despliegue mTLS, redes privadas, motores de políticas propios, cumplimiento del proveedor y revisión a medida requieren soporte salvo documentación pública en contrario. |

Define explícitamente la seguridad de red:

- **Entrada de webhooks:** documenta endpoint público, autenticación, estrategia
  de reproducción o idempotencia, plazo, límite de carga, configuración de
  cabeceras de proxy confiables y rotación de secretos.
- **Tráfico de worker a backend:** usa verificación TLS, credenciales de worker
  por rol, cabeceras de namespace, redes privadas o mTLS al cruzar redes no
  fiables y rotación que no otorgue capacidades de operador a tokens de worker.
- **Interfaces de operador:** protege Waterline, API de operador, endpoints de
  automatización CLI y paneles propios con sesiones autenticadas o credenciales
  de servicio por rol, protección CSRF para sesiones de navegador y límites
  proxy/TLS documentados.

## Imágenes publicadas {#published-images}

Usa imágenes publicadas para desplegar Server autogestionado:

- Docker Hub: `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry: `%%artifact.serverGhcrImage%%`
- Fijación por resumen: `durableworkflow/server@sha256:...` o
  `ghcr.io/durable-workflow/server@sha256:...`

Usa etiquetas mutables solo en experimentos locales. En producción fija una
etiqueta de versión o resumen para auditar actualizaciones y reversiones.
Las versiones nativas son la versión mayor 3; las etiquetas móviles `3` y
`latest` avanzan con cada nueva versión nativa, y `2` permanece en la última
versión PHP 2.x.

## Desarrollo local y entornos internos que no son de producción {#local-development-and-internal-non-production}

Usa la receta Compose de imágenes publicadas para una instalación sin código
fuente: el Server nativo y MySQL. Descarga el archivo de la versión seleccionada
y fija la imagen con `DW_SERVER_IMAGE`:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

Compose se niega a arrancar hasta que se defina `DW_AUTH_TOKEN`. El archivo
publica la API solo en `127.0.0.1:8080` y no publica MySQL. Para acceso remoto,
asigna a `SERVER_BIND_ADDRESS` una interfaz privada protegida.

Verifica API, disponibilidad, descubrimiento del clúster y registro de workers:

```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/api/ready
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info

curl -X POST http://localhost:8080/api/worker/register \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -d '{"worker_id":"compose-worker","task_queue":"compose","runtime":"python"}'
```

Esta opción es segura para desarrollo y pruebas internas. No es un límite de
seguridad de producción: usa un token compartido, contraseñas
predeterminadas, volúmenes locales con nombre y ningún TLS.

## Producción en un solo nodo {#single-node-production}

Usa el mismo artefacto Compose con configuración de producción fuera del control de versiones:

```env
%%artifact.serverImageEnv%%
SERVER_PORT=8080
# Loopback by default. Use a protected private interface for the reverse proxy.
SERVER_BIND_ADDRESS=127.0.0.1

DB_DATABASE=durable_workflow
DB_USERNAME=workflow
DB_PASSWORD=replace-with-random-password
DB_ROOT_PASSWORD=replace-with-random-root-password

DW_AUTH_DRIVER=token
# Required. Native accepts the shared token for every role; keep it secret.
DW_AUTH_TOKEN=replace-with-random-shared-token
DW_WORKER_TOKEN=replace-with-worker-token
DW_OPERATOR_TOKEN=replace-with-operator-token
DW_ADMIN_TOKEN=replace-with-admin-token
```

El Server nativo requiere `DW_AUTH_TOKEN` y se niega a arrancar con
`DW_AUTH_BACKWARD_COMPATIBLE=false`, así que el token compartido no se puede
desactivar. Trátalo como el token de administrador y entrega a workers y
aplicaciones los tokens por rol, más restringidos.

Arranca con ese archivo de entorno:

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

Opera la máquina como servicio de producción:

- Coloca TLS, enrutamiento público, registros de peticiones y listas de IP
  permitidas en un proxy inverso delante del contenedor API.
- No expongas MySQL públicamente.
- Usa `DW_WORKER_TOKEN` para workers, `DW_OPERATOR_TOKEN` para tráfico de
  aplicación y operador y `DW_ADMIN_TOKEN` para namespaces y administración.
- Haz copia del volumen MySQL antes de cada actualización y regularmente; es la
  referencia duradera del historial. El volumen `server_storage` guarda los
  objetos de carga externa locales de Server: haz su copia junto con MySQL,
  porque un punto de recuperación necesita ambos. Consulta el
  [procedimiento de copia y restauración autogestionado](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md).
- Conserva juntos el archivo de entorno exacto, etiqueta o resumen de imagen y
  copia de base de datos para restaurar.

Orden de actualización:

1. Haz copia de MySQL y de `server_storage`, y registra la imagen actual.
2. Cambia solo `DW_SERVER_IMAGE`.
3. Descarga la imagen nueva con `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml pull`.
4. Ejecuta `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`.
5. Confirma `/api/ready`, `/api/cluster/info` y el registro de workers antes de
   redirigir tráfico externo.

El Server nativo comprueba su esquema al arrancar. Las versiones patch dentro
de una misma línea menor nativa conservan el esquema, así que basta con cambiar
la imagen. Una versión cuyas notas anuncien un cambio de esquema también
necesita el comando `schema-upgrade` de la imagen, ejecutado tras una copia de
la base de datos y con todos los Server detenidos. La referencia de Server
mantiene los comandos Compose actualizados en
[Imagen oficial + Compose](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#official-image--compose).

### Actualizar a Server 3.10.0 {#native-schema-upgrade-3-10}

El runtime nativo 3.10.0 requiere una actualización aditiva explícita del esquema desde 3.9.x.

| Backend | Transición de esquema desde 3.9.x |
|---|---|
| SQLite | 13 → 14 |
| PostgreSQL | 14 → 15 |
| MariaDB | 14 → 15 |
| MySQL | 15 → 16 |

Detenga todas las réplicas del Server, mantenga la base activa y haga una copia de la base y del almacenamiento de payloads externos. Seleccione la imagen 3.10.0 y ejecute su `schema-upgrade` una vez antes de reiniciar todas las réplicas con la misma versión. Verifique readiness, versión declarada y registro de workers. El inicio no actualiza esquemas antiguos automáticamente. Las versiones anteriores también requieren los pasos intermedios. Las [instrucciones publicadas de actualización a 3.10.0](https://github.com/durable-workflow/server/releases/tag/3.10.0#upgrade-and-rollback) incluyen los comandos Compose. El protocolo de workers 1.20 y el plano de control 2 no cambian.

El resumen nullable de la programación no se rellena a partir de arrays antiguos de acciones. Las programaciones existentes siguen no disponibles hasta que una transición responsable registre un resumen válido; vea la [autoridad del resumen de despacho](./polyglot/server-api-reference.md#schedule-dispatch-summary). MySQL y MariaDB reanudan actualizaciones interrumpidas; SQLite y PostgreSQL aplican el paso en una transacción. Volver a un binario anterior exige restaurar la copia previa de base y almacenamiento. No ejecute un binario antiguo contra el esquema nuevo.

### Actualizar a Server 3.9.2 {#native-schema-upgrade-3-9}

Actualizar desde native 3.8.x o anterior exige actualizar el esquema en todos los backends. Server 3.9.1 añade la tabla vacía `dw_command_intents`:

| Backend | Transición del esquema desde 3.8.x |
|---|---|
| SQLite | 12 → 13 |
| PostgreSQL | 13 → 14 |
| MariaDB | 13 → 14 |
| MySQL | 14 → 15 |

Detenga todas las réplicas del Server, mantenga la base de datos en ejecución, haga copia de la base de datos y del almacenamiento del Server, y seleccione y descargue la imagen 3.9.2. Ejecute una vez su `schema-upgrade` antes de reiniciar todas las réplicas con la misma versión. Server no actualiza un esquema existente al arrancar: rechaza el antiguo con `native_schema_upgrade_required`. Compruebe readiness, versión y registro del Worker después del reinicio. Las [instrucciones cualificadas de la versión 3.9.2](https://github.com/durable-workflow/server/releases/tag/3.9.2#upgrade-and-rollback) incluyen los comandos Compose sin checkout del código fuente.

MySQL y MariaDB reanudan las actualizaciones interrumpidas; SQLite y PostgreSQL aplican el paso en una transacción. Volver a 3.8.x requiere restaurar la copia: 3.8.0 rechaza la base actualizada con `native_schema_newer_than_binary`. Desde 3.9.0 o 3.9.1 no hace falta otro paso de esquema: detenga réplicas, haga una copia, seleccione la imagen nueva, reinicie y verifique readiness, versión y registro de workers. El esquema físico y las filas existentes de comandos/intenciones no cambian. Volver a 3.9.1 usa el mismo esquema, pero restaura los defectos de claves Unicode/metadatos de recibos y elimina el endurecimiento del propietario de observaciones. Desde versiones anteriores, `schema-upgrade` aplica también los pasos previos, incluida la [reconstrucción JSON de 3.7](#native-schema-upgrade-3-7) cuando corresponda. El protocolo de workers 1.20 y el plano de control 2 no cambian.

### Actualizar a Server 3.8.0 {#native-schema-upgrade-3-8}

Server 3.8.0 necesita una actualización de esquema native en todos los backends. Añade una tabla exclusiva de native, `dw_task_queue_pauses`, que se crea vacía:

| Backend    | Esquema |
|------------|---------|
| SQLite     | 11 → 12 |
| PostgreSQL | 12 → 13 |
| MariaDB    | 12 → 13 |
| MySQL      | 13 → 14 |

El paso solo crea la tabla; no reescribe ninguna fila y tarda segundos. Un Server nunca actualiza su esquema al arrancar: un Server 3.8.0 iniciado sobre el esquema anterior se niega a arrancar con `native_schema_upgrade_required`. Para el despliegue Compose de un solo nodo:

1. Detén el Server y deja MySQL en ejecución:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Haz copia de MySQL y de `server_storage`, y registra la referencia de la
   imagen actual. Esta copia es la única forma de volver a 3.7.x.
3. Cambia `DW_SERVER_IMAGE` a la imagen 3.8.0, descárgala y ejecuta
   `schema-upgrade` una vez:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   Desde 3.7.x en MySQL informa `"from_schema_version":13,"schema_version":14,"status":"upgraded"`. Si se ejecuta de nuevo sobre una base de datos actual, informa `"status":"current"`.
4. Inicia el Server con
   `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`
   y después confirma `/api/ready`, `/api/cluster/info` (`version` es `3.8.0`) y
   el registro de workers.

Con varios Server sobre una misma base de datos, detenlos todos antes del paso 3 e inícialos todos con 3.8.0 después. En MySQL y MariaDB, una actualización interrumpida se reanuda al volver a ejecutar `schema-upgrade`; SQLite y PostgreSQL se actualizan en una sola transacción. Volver a 3.7.x requiere la copia de seguridad: un Server 3.7.0 rechaza la base de datos actualizada con `native_schema_newer_than_binary`. El protocolo de workers se mantiene en `1.20` y el plano de control en la versión `2`.

Desde una versión anterior, el `schema-upgrade` de la imagen 3.8.0 aplica todos los pasos anteriores en la misma ejecución. En MySQL desde 3.5.x o 3.6.x (esquema 12), eso incluye la [reconstrucción JSON de 3.7.0](#native-schema-upgrade-3-7), con su tiempo de inactividad de unos 2 minutos por cada millón de filas de historial. Desde 3.4.x o anteriores, incluye el [paso de esquema de 3.5.0](#native-schema-upgrade-3-5).

En MySQL, MariaDB y PostgreSQL, cada conexión del pool almacena ahora en caché hasta 200 sentencias preparadas. En MySQL, las sentencias preparadas de todos los clientes cuentan para el límite global del servidor `max_prepared_stmt_count` (16382 por defecto). Un nodo native tiene 4 conexiones en el pool, así que mantén `nodes × 4 × 200` más las sentencias de los demás clientes dentro de ese límite; un servidor MySQL predeterminado admite unos 20 nodos native. Para más, aumenta `max_prepared_stmt_count` o reduce la caché con `DW_NATIVE_DB_STATEMENT_CACHE_CAPACITY` (o `statement-cache-capacity` en `DB_URL`), un número entero de 0 a 4095. Un Server con un valor no válido, o con dos valores distintos, se niega a arrancar. `Prepared_stmt_count` en `SHOW GLOBAL STATUS` informa del uso actual.

Server 3.8.0 también permite a un operador pausar y reanudar el despacho de actividades en una cola de tareas, anunciado como `capabilities.task_queue_activity_dispatch_pause` (consulta las [notas de la versión 3.8.0](https://github.com/durable-workflow/server/releases/tag/3.8.0)). El redrive native ahora reutiliza los efectos secundarios y los marcadores de versión registrados antes del paso fallido, con sus cargas útiles y tiempos originales.

### Actualizar a Server 3.7.0 {#native-schema-upgrade-3-7}

Server 3.7.0 almacena los documentos JSON de MySQL como texto exacto, así que los valores double conservan todos sus dígitos. Solo cambia MySQL: su esquema native pasa de 12 a 13, y sus 75 columnas `json` en 36 tablas pasan a ser `LONGTEXT` (`utf8mb4_bin`) con una restricción `json_valid` obligatoria, con un `ALTER TABLE` por tabla. Los documentos ya almacenados conservan la representación anterior de MySQL. Un Server 3.7.0 iniciado sobre el esquema 12 de MySQL se niega a arrancar con `native_schema_upgrade_required`.

MariaDB y PostgreSQL se mantienen en el esquema 12 y SQLite en el 11, así que una base de datos 3.5.0 o 3.6.0 sobre ellos funciona con 3.7.0 tal como está: cambia solo `DW_SERVER_IMAGE` y sigue el orden de actualización anterior. Volver a 3.6.0 es solo un cambio de imagen. Desde 3.4.x o anteriores, toda base de datos necesita además el [paso de esquema de 3.5.0](#native-schema-upgrade-3-5); ejecútalo con la imagen 3.7.0, cuyo `schema-upgrade` también aplica los pasos anteriores.

En MySQL el Server está detenido durante toda la actualización. Medido en MySQL 8.0 con 2 CPU y el buffer pool predeterminado, tarda unos 2 minutos por cada millón de filas de historial. Para el despliegue Compose de un solo nodo:

1. Detén el Server y deja MySQL en ejecución:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Haz copia de MySQL y de `server_storage`, y registra la referencia de la
   imagen actual. Esta copia es la única forma de volver a 3.6.0 en MySQL.
3. Cambia `DW_SERVER_IMAGE` a la imagen 3.7.0, descárgala y ejecuta
   `schema-upgrade` una vez:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   En MySQL muestra las versiones de esquema antes y después, por ejemplo `"from_schema_version":12,"schema_version":13,"status":"upgraded"`. Si se ejecuta de nuevo sobre una base de datos actual, informa `"status":"current"`.
4. Inicia el Server con
   `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`
   y después confirma `/api/ready`, `/api/cluster/info` (`version` es `3.7.0`) y
   el registro de workers.

Una actualización interrumpida se reanuda tabla por tabla al volver a ejecutar `schema-upgrade`. Volver a 3.6.0 en MySQL requiere la copia de seguridad: un Server 3.6.0 rechaza la base de datos actualizada con `native_schema_newer_than_binary`. El protocolo de workers se mantiene en `1.20` y el plano de control en la versión `2`.

Server 3.7.0 también cambia el redrive native (consulta las [notas de la versión 3.7.0](https://github.com/durable-workflow/server/releases/tag/3.7.0)): los memos y atributos de búsqueda establecidos al inicio pasan a la sucesora, y `describe` informa `actions.can_redrive` y `actions.redrive_blocked_reason`.

### Actualizar a Server 3.5.0 {#native-schema-upgrade-3-5}

Server 3.5.0 añade una tabla exclusiva de native, `dw_run_command_contracts`. El esquema native pasa de 11 a 12 en MySQL, MariaDB y PostgreSQL, y de 10 a 11 en SQLite. La actualización crea la tabla y su índice y no reescribe ninguna fila. Server 3.4.x tiene el mismo esquema que 3.3.x, así que este es el único paso de esquema desde 3.3.x o 3.4.x. Un Server 3.5.0 iniciado sobre el esquema anterior se niega a arrancar con `native_schema_upgrade_required`.

Para el despliegue Compose de un solo nodo:

1. Detén el Server y deja MySQL en ejecución:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Haz copia de MySQL y de `server_storage`, y registra la referencia de la
   imagen actual. Esta copia es la única forma de volver a 3.4.x.
3. Cambia `DW_SERVER_IMAGE` a la imagen 3.5.0, descárgala y ejecuta
   `schema-upgrade` una vez:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   Muestra las versiones de esquema antes y después, por ejemplo `"from_schema_version":11,"schema_version":12,"status":"upgraded"`. Si se ejecuta de nuevo sobre una base de datos actual, informa `"status":"current"`.
4. Inicia el Server con
   `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`
   y después confirma `/api/ready`, `/api/cluster/info` (`version` es `3.5.0`) y
   el registro de workers.

En MySQL y MariaDB, una actualización interrumpida se reanuda al volver a ejecutar `schema-upgrade`. Volver a 3.4.x requiere la copia de seguridad: un Server 3.4.x rechaza la base de datos actualizada con `native_schema_newer_than_binary`. Desde 3.0.x hasta 3.2.x, el mismo comando también aplica los pasos anteriores que describe la sección siguiente. El protocolo de workers se mantiene en `1.20` y el plano de control en la versión `2`.

Lo que cambia para los workflows en ejecución está en las [notas de la versión 3.5.0](https://github.com/durable-workflow/server/releases/tag/3.5.0): las actualizaciones de ejecuciones iniciadas antes de que su worker se registrara ahora vinculan el contrato de ese worker en lugar de rechazarse, ejecución sticky con sufijos de historial, y el bucle de mantenimiento elimina cada minuto las ejecuciones vencidas.

### Actualizar de Server 3.0.x a 3.3.2 {#native-schema-upgrade-3-0-to-3-3}

Estos son los pasos de esquema anteriores. Si pasa de 3.0.x directamente a 3.5.0, use la imagen 3.5.0 en el paso 3: su `schema-upgrade` aplica estos pasos y el de 3.5.0 a la vez, y las notas siguientes sobre la creación de índices en PostgreSQL y la reanudación en MySQL siguen vigentes.

Server 3.3.2 atraviesa tres versiones menores desde 3.0.x y cambia el esquema
nativo. En MySQL, MariaDB y PostgreSQL pasa de la versión 8 (3.0.x y 3.1.0)
por la 10 (3.2.0) hasta la 11 (de 3.3.0 a 3.3.2). En SQLite pasa de la 8 a la
10. Un Server nunca actualiza su esquema al arrancar: 3.3.2 iniciado sobre una
base de datos con la versión 8 se niega con `native_schema_upgrade_required`,
así que cambiar solo `DW_SERVER_IMAGE` deja el Server nuevo sin poder arrancar.
El comando `schema-upgrade` de la imagen 3.3.2 actualiza directamente una base
de datos con la versión 8. Las
[notas de actualización de 3.3.0](https://github.com/durable-workflow/server/blob/3.3.2/docs/releases/3.3.0.md#upgrade)
describen el paso, y las
[notas de Chart 1.1.0 / Server 3.3.2](%%artifact.helmChartUpgradeUrl%%#chart-110--server-332-native)
del chart de Helm enumeran los pasos de esquema y los cambios de runtime de
3.0.5 a 3.3.2.

Para el despliegue Compose de un solo nodo:

1. Detén el Server y deja MySQL en ejecución:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Haz copia de MySQL y de `server_storage`, y registra la referencia de la
   imagen actual. Esta copia es la única forma de volver a 3.0.x.
3. Cambia `DW_SERVER_IMAGE` a la imagen 3.3.2, descárgala y ejecuta
   `schema-upgrade` una vez:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   Muestra el backend y las versiones de esquema anterior y posterior, por
   ejemplo `"from_schema_version":8,"schema_version":11,"status":"upgraded"`.
   En una base de datos que ya está al día solo verifica el esquema.
4. Inicia el Server con
   `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`
   y después confirma `/api/ready`, `/api/cluster/info` (`version` es `3.3.2`) y
   el registro de workers.

- **PostgreSQL:** los pasos de las versiones 10 y 11 crean sus índices con un
  `CREATE INDEX` simple, que bloquea las escrituras en `workflow_tasks` hasta
  que termina la creación. Con una tabla `workflow_tasks` grande, planifica el
  tiempo de inactividad que esto supone.
- **MySQL y MariaDB:** allí el DDL se confirma por sí solo, así que la
  actualización marca la base de datos como en actualización hasta que termina,
  y mientras tanto todos los Server la rechazan con
  `native_schema_upgrade_incomplete`. Si se interrumpe una actualización,
  vuelve a ejecutar `schema-upgrade` para reanudarla.
- **La reversión necesita la copia.** No existe una reversión del esquema. Un
  Server 3.0.x rechaza una base de datos actualizada con
  `native_schema_newer_than_binary`. Para volver atrás, restaura la copia hecha
  en el paso 2, lo que descarta todo lo escrito después, y luego inicia la
  imagen 3.0.x.

El protocolo de workers se mantiene en `1.20` y el plano de control en la
versión `2`.

## Clústeres pequeños {#small-clustered-deployments}

Siga la [Lista de comprobación para varios nodos](./multi-node-checklist.md) antes de añadir un segundo nodo.

Un clúster pequeño es una extensión modesta del modelo de un solo nodo. Cada réplica nativa del Server ejecuta la API y su mantenimiento en un proceso, por lo que el clúster no tiene tarea de inicialización, worker de cola, programador ni Redis. El contrato autónomo es deliberadamente estrecho, y el repositorio del Server lo recoge, junto con su arnés de CI, en el [contrato de clúster pequeño](https://github.com/durable-workflow/server/blob/main/docs/small-cluster-validation.md):

- Ejecute 2-3 réplicas nativas del Server detrás de un balanceador L4 o L7 sin estado. La salud, la disponibilidad, el descubrimiento del clúster, el registro de workers, el sondeo de tareas de workflow y su finalización deben funcionar sin sesiones persistentes.
- Use una única base de datos MySQL o PostgreSQL externa compartida para el historial duradero. SQLite es solo para un nodo y no es un backend de persistencia para clústeres.
- Prepare el esquema una vez antes de que arranque la primera réplica con el comando `schema-bootstrap` de la imagen, como hace el servicio `schema-plan` de [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%). Las réplicas comprueban el esquema al arrancar y rechazan una base de datos que necesite una actualización.
- Dé a cada réplica el mismo volumen compartido en `/app/storage` para los objetos de payload externos y haga copia de seguridad de él junto con la base de datos.
- Escale los workers del SDK de forma independiente de los nodos API. Los workers pueden ejecutarse en hosts o procesos separados, pero deben hablar con el endpoint de API balanceado y no con un nodo fijo.
- Conecte el balanceador a `GET /api/ready`, no solo a `/api/health`.
- Elija una postura de despliegue para cada versión. Las versiones de parche dentro de una línea menor nativa conservan el esquema, de modo que puede sustituir las réplicas de una en una según el [contrato de actualización gradual](/docs/rolling-upgrades). Una versión cuyas notas anuncian un cambio de esquema necesita una actualización con parada total: detenga todas las réplicas, haga copia de seguridad de la base de datos y del volumen de payload, ejecute `schema-upgrade` una vez y arranque las réplicas con la nueva imagen.
- Trate la base de datos y el volumen de payload como los dominios de fallo principales. Los contenedores del Server son reemplazables; las capas de persistencia no.

Todas las réplicas deben usar los mismos tokens de autenticación, la misma imagen, la misma configuración de códecs de payload, la misma conexión de base de datos y el mismo volumen de payload. Asigne a cada réplica un `DW_SERVER_ID` único para que los registros y el descubrimiento de payloads puedan distinguir los nodos.

Los límites no admitidos son explícitos: los clústeres SQLite, las bases de datos activo/activo con varios escritores, las actualizaciones graduales de esquema, la conmutación regional autoalojada sin intervención y las promesas amplias de SLA de «cinco nueves» o «sin interrupciones» necesitan una validación aparte o un diseño con soporte antes de depender de ellos. La guía de multirregión activo/pasivo también es material de evaluación con soporte; véase [Multirregión activo/pasivo](#activepassive-multi-region) más abajo. La conmutación de alta disponibilidad en una región —conmutación de la base de datos gestionada, pérdida de un nodo API, pérdida de un worker y reinicio de todos los nodos API dentro de una región— es un contrato de evaluación con soporte hasta que pase el control de evidencia de publicación; consulte [Alta disponibilidad y conmutación en una región](#single-region-high-availability-and-failover) para los objetivos de recuperación del motor, las reglas de disponibilidad durante una conmutación y la evidencia necesaria para abrir ese control.

Esta vía es autónoma cuando su equipo ya tiene un modelo claro de VM, red, base de datos, almacenamiento compartido, copias de seguridad y balanceador. Pasa a requerir soporte cuando necesita ayuda para decidir esos límites, la capacidad, el orden del despliegue o los procedimientos de recuperación.

## Presupuestos de timeout para long polls de workers {#worker-long-poll-timeout-budgets}

Un poll sano puede permanecer en silencio hasta que termina la espera del servidor. Prevea ese silencio en el cliente HTTP del worker, el proxy de salida, la malla de servicios, el balanceador público, el ingress y cada proxy inverso anterior a la API. Los workers usan el ingress compartido de la API; un rol de matching separado no evita esos saltos.

| Presupuesto | Qué limita |
| --- | --- |
| Duración del poll en el servidor | La espera de trabajo antes de responder sin tarea. El `timeout_seconds` de la petición prevalece sobre `DW_WORKER_POLL_TIMEOUT`, que es el valor de reserva si se omite el campo, no un máximo para los SDK. El protocolo permite hasta 60 segundos. |
| Timeout de conexión / pool del cliente | Establecer una conexión u obtenerla del pool. Estas fases no necesitan durar todo el poll silencioso. |
| Timeout de lectura / total del cliente | Esperar bytes de respuesta o la operación completa si el transporte tiene un límite total. Añada a la espera del servidor margen para conexión, planificación y respuesta. Un timeout de lectura puede medir la inactividad entre bloques, no toda la petición. |
| Timeout idle / lectura upstream / petición de intermediarios | Todos los límites de petición activa de cada salto deben permitir el poll legítimo y su respuesta. El keepalive de una conexión entre peticiones es otro límite. |
| Apagado / plazo del llamador | El presupuesto de apagado del worker y la autoridad original del llamador o consulta siguen siendo límites estrictos. Cancele o drene dentro de ellos. No amplíe una consulta por un proxy o un reintento. |

Compruebe el cálculo del SDK instalado. En la versión de Python verificada abajo, un poll positivo solicita como máximo 60 segundos al servidor y recibe al menos cinco segundos adicionales de timeout por fase HTTP. El poll predeterminado del Worker es de 35 segundos, que normalmente selecciona 40 segundos para esas fases. Un intermediario con un límite de lectura de 30 segundos puede interrumpir un poll legítimo. PHP y Rust tienen sus propios valores y políticas; ni el margen de Python ni un ajuste gRPC keepalive sirven como regla universal. Consulte las guías de [PHP](https://php.durable-workflow.com/), [Python](https://python.durable-workflow.com/), [Rust](https://rust.durable-workflow.com/) y la [referencia de matching](./polyglot/task-matching-dispatch.md).

Las llamadas ordinarias de control con `Client` en PHP SDK **3.2.0** no proporcionan un plazo HTTP total predeterminado; véase el [defecto verificado PHP #203](https://github.com/durable-workflow/sdk-php/issues/203). Configure un cliente HTTP acotado para esas llamadas y conserve el plazo original del llamador. El timeout de polling del Worker no limita todas las peticiones del SDK.

PHP SDK **3.4.0 o posterior** añade un **plazo total predeterminado de 60 segundos** a las peticiones HTTP de control normales del transporte propio del SDK; configure un `requestTimeoutSeconds` finito de al menos `0.001` segundos. Estos timeouts del transporte propio del SDK llevan `reason=request_timeout` y `status=0`. El SDK realiza un intento: una mutación agotada puede haber sido aceptada; inspeccione su identidad/resultado original antes de reenviarla. Clientes/transportes inyectados conservan su política y no pueden combinarse con esta opción. El límite por petición no sustituye plazos de long-poll del worker, transferencias de payload ni workflow/llamador. Revise `composer.lock`: este mínimo no cambia la combinación seleccionada. Véanse la [configuración HTTP](https://php.durable-workflow.com/getting-started/client-setup/) y la [aceptación instalada 3.4.0](https://github.com/durable-workflow/sdk-php/issues/203#issuecomment-6363909756).

### Ejemplo verificado de poll corto {#verified-poll-timeout-example}

Una prueba aislada usó Python SDK **2.9.0**, PHP Server **2.11.0** y Nginx **1.30.5** publicados, con una cola vacía. Ambas celdas conservaron el poll de **3 segundos**, los timeouts connect/read/write/pool de HTTPX de **8 segundos** y el límite exterior del llamador de **10 segundos**. Solo cambió el timeout de lectura upstream de Nginx:

| Ajuste del intermediario | Respuesta observada |
| --- | --- |
| `proxy_read_timeout 1s` | Nginx devolvió HTTP **504** tras aproximadamente un segundo esperando la cabecera upstream. El SDK mostró `ServerError`. |
| `proxy_read_timeout 8s` | El poll silencioso terminó tras unos tres segundos con HTTP **200**, `task: null` y `poll_status: empty`. |

El valor de reserva del servidor fue deliberadamente de un segundo en ambas celdas; siguió prevaleciendo la espera explícita de tres segundos de la petición. Los reintentos HTTP se limitaron a un intento para mostrar el primer fallo. Es un ejemplo funcional, no un resultado de capacidad ni de dimensionamiento de producción. La [verificación de #267](https://github.com/durable-workflow/durable-workflow.github.io/issues/267) conserva imágenes exactas, peticiones y logs.

En Nginx, aplique el presupuesto upstream apropiado al location existente del poll del worker. Los ocho segundos siguientes pertenecen a este ejemplo de tres segundos:

```nginx
proxy_connect_timeout 2s;
proxy_read_timeout 8s;
```

[Nginx mide `proxy_read_timeout` entre lecturas upstream](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_read_timeout). [HTTPX distingue timeouts de conexión, lectura, escritura y pool](https://www.python-httpx.org/advanced/timeouts/); ocho segundos por fase no son un plazo total de ocho segundos. Mantenga un plazo exterior explícito cuando sea necesario. Otros proxies y proveedores usan nombres y semánticas diferentes. Compruebe el camino completo con el SDK real: ampliar un límite del ingress no corrige otro más corto en otro salto.

### Diagnosticar la respuesta antes de reiniciar workers {#diagnose-poll-disconnects}

- **Poll vacío normal:** respuesta correcta del runtime sin tarea. En la versión verificada, la respuesta sin procesar incluye `poll_status: empty`. Continúe el polling normalmente.
- **Desconexión del intermediario:** una excepción de transporte, un reset o un 502/504 del proxy puede llegar antes de que termine la espera legítima. Correlacione error y duración con logs del proxy/upstream. Un readiness sano y un polling posterior correcto no descartan una mala configuración.
- **Runtime no disponible:** examine la razón estructurada y los checks de readiness de base de datos, caché y admisión. Una página HTML del gateway no es una negativa tipada del runtime.
- **Negativa de admisión del namespace o poll:** examine razón, namespace/cola y demora de reintento, incluido HTTP 429. Aumentar el timeout idle no da capacidad ni corrige autorización.

Que un worker vuelva a conectarse no demuestra que la configuración anterior fuera sana. Verifique que el polling y la finalización de tareas continúan; conserve clase de error, cola, hora y frecuencia si persisten. Una desconexión esporádica no justifica reiniciar el proceso. El cliente Python también puede sintetizar `poll_status: timeout` tras reintentos por timeout HTTP; ese valor por sí solo no prueba que una respuesta vacía del runtime atravesara el proxy. Separe reintentos de transporte, reintentos de actividad, plazos de runs y autoridad de consultas.

## Presupuestos de conexiones SQL {#sql-connection-budgets}

Calcula las sesiones de base de datos antes de añadir réplicas API o solapar
procesos antiguos y nuevos durante una
[actualización gradual](/docs/rolling-upgrades). La base puede alcanzar el
límite de conexiones aunque quede CPU disponible. Este límite es distinto de
la latencia de escritura/commit, la capacidad HTTP y el crecimiento de los
datos conservados.

### Cuenta todos los procesos que usan SQL {#count-every-sql-owning-process}

Un proceso del Server nativo 3.x abre como máximo cuatro conexiones de base de datos, y un comando `schema-bootstrap`, `schema-upgrade` o de toma de control abre una más mientras se ejecuta. Presupueste cuatro sesiones por réplica nativa del Server con el mayor número de réplicas, incluida cualquier réplica que un despliegue añada antes de retirar una antigua, más estos clientes:

| Rol | Qué contar |
| --- | --- |
| Réplicas del Server | Cuatro sesiones por réplica en ejecución, antigua y nueva, durante el mayor solapamiento previsto. |
| Herramientas de esquema y operación | `schema-bootstrap`, `schema-upgrade`, toma de control, copias de seguridad, monitorización y clientes SQL interactivos que puedan coincidir con el despliegue. Cuente por separado los comandos concurrentes deliberados. |
| Clientes y workers del SDK | Normalmente ninguna sesión directa con la base de datos del Server, porque los SDK de Go, PHP, Python, Rust y TypeScript en modo servicio usan HTTP. Añada conexiones solo si su código de actividades u otro código de la aplicación se conecta realmente a esa base de datos. |

### Ejemplo conservador de actualización gradual {#a-conservative-rolling-upgrade-example}

Este es un ejemplo de planificación, **no una capacidad medida**. Suponga un límite de base de datos de 120 sesiones de cliente, diez sesiones para otras aplicaciones y quince reservadas para acceso de recuperación y administración. Quedan 95 para este despliegue.

| Solapamiento máximo | Cálculo | Sesiones previstas |
| --- | --- | ---: |
| Réplicas del Server, incluida una réplica extra del despliegue | `(3 + 1) × 4` | 16 |
| Comando de esquema | `1 × 1` | 1 |
| Copias de seguridad, monitorización y otras herramientas aprobadas | Asignación explícita | 4 |
| **Subtotal del despliegue** | | **21** |
| Margen del despliegue sin asignar | `95 − 21` | 74 |

El pool fijo mantiene bajo el número de sesiones del Server nativo, por lo que el límite rara vez lo marca el número de réplicas en sí. Vuelva a calcular el presupuesto al cambiar el número de réplicas, el excedente del despliegue o las herramientas que comparten la base de datos, y recuerde que otras aplicaciones del mismo servidor de base de datos cuentan contra el mismo límite. Aumentar `max_connections` también requiere revisar la memoria y la carga de la base de datos.

### Observa y aplica el presupuesto {#observe-and-enforce-the-budget}

1. Registre el límite efectivo de conexiones de la base de datos, los clientes ajenos y el acceso de recuperación reservado. Fije máximos explícitos de réplicas y procesos de API y el excedente del despliegue. Incluya generaciones de réplicas solapadas y herramientas.
2. En una copia aislada con su imagen publicada y configuración exactas, mida las sesiones en reposo, durante polls retenidos, al completar trabajo real y durante un solapamiento acotado entre lo antiguo y lo nuevo. Incluya las sesiones inactivas y el propio monitor. PostgreSQL expone `pg_stat_activity`; MySQL expone `information_schema.PROCESSLIST`. Use un rol de monitorización con el alcance adecuado y evite exportar texto SQL o payloads.
3. Compare las sesiones observadas por usuario de aplicación y base de datos con la asignación declarada por proceso. Una muestra breve valida los supuestos de ese entorno, no un límite de saturación ni una garantía para cualquier carga.
4. Vigile el margen de sesiones junto con los rechazos de conexión, la latencia de transacciones y commits, las esperas de bloqueos, las peticiones HTTP retenidas y el crecimiento del almacenamiento. La disponibilidad por sí sola no demuestra que un despliegue tenga capacidad libre.
5. Cerca del límite, reduzca el excedente o drene y retire un grupo antiguo de API o workers antes de arrancar su reemplazo. Mantenga disponible el acceso de recuperación y ejecute los comandos de esquema solo en la ventana de actualización planificada. Si no cabe un solapamiento seguro, use la actualización documentada con parada total.

El Server nativo no arranca si hay límites de admisión de colas de tareas configurados. `DW_WORKER_LONG_POLL_MAX_CONCURRENT` y `DW_QUERY_TASK_POLL_MAX_CONCURRENT` limitan los polls que retiene cada nodo. Su pool fijo de cuatro conexiones por proceso acota sus sesiones SQL; dimensione las ranuras de workers del SDK y el número de workers según la concurrencia de tareas, y reserve capacidad para finalizaciones, heartbeats, peticiones de operador y comprobaciones de salud.

Use un endpoint de base de datos directo y escribible como referencia. Un proxy de conexiones debe cualificarse con la versión exacta del Server, el modo de pool y la configuración de sentencias preparadas, límites de transacción, estado de sesión y bloqueos. La aceptación publicada de PgBouncer cubre solo PHP Server 2.9.8; cualifique su versión nativa, la versión de PgBouncer y el modo de pool antes de depender de un proxy. Antes de admitir tráfico, deje que el Server nativo compruebe su esquema al arrancar a través del endpoint elegido.

`GET /api/ready` ejecuta una lectura de base de datos con parámetros vinculados (`bound_read_query`) y las comprobaciones de disponibilidad configuradas; deja explícitamente sin verificar la capacidad de escritura. Una conexión TCP, una migración o una respuesta de disponibilidad correctas no demuestran cada operación SQL del workflow ni la capacidad de commit. Las réplicas de lectura no deben sustituir al escritor autoritativo usado para reclamaciones y transiciones duraderas.

## Chart Helm para Kubernetes {#helm-chart-for-kubernetes}

El repositorio Server mantiene el
[código del chart y sus instrucciones de publicación](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow).
Instala el chart publicado desde el registro OCI:

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

El chart ejecuta el Server nativo: un único Deployment de Server, sin worker, programador, Job de migración ni Redis. El archivo de valores debe apuntar a una base de datos MySQL, MariaDB o PostgreSQL externa, proporcionar `DW_AUTH_TOKEN` y los tokens por rol mediante Kubernetes Secrets existentes y configurar ingress/TLS para su entorno. El chart se niega a generar manifiestos sin el `DW_AUTH_TOKEN` compartido y rechaza SQLite. Una instalación nativa ejecuta una réplica de forma predeterminada; más de una réplica, o el autoescalado, requiere que `native.storage.existingClaim` indique un volumen ReadWriteMany para los objetos de carga externa. El chart no crea almacenamiento persistente ni infraestructura administrada por el proveedor. Fije la imagen del Server por digest para un despliegue reproducible.

El chart 6.0.0 eliminó el runtime PHP 2.x. `runtime: php` y las etiquetas de imagen 2.x se niegan a generarse, y una actualización con `runtime` vacío rechaza una versión que todavía ejecuta PHP. Una versión que ya ejecuta el Server nativo pasa a 6.0.0 quitando `runtime` de sus valores o definiéndolo como `native`. Una versión que todavía ejecuta PHP se queda en el chart 5.x (5.12.0 es el último chart con `runtime: php`) hasta pasar al Server nativo: siga la [guía de migración de PHP al Server nativo](./polyglot/server.md) y el [runbook de toma de control nativa](%%artifact.serverTakeoverRunbookUrl%%), defina `runtime: native` y después actualice al chart 6.0.0. Consulte las [notas del chart 6.0.0](%%artifact.helmChartUpgradeUrl%%#chart-600--server-3530-native).

El chart 1.1.0 cambia la imagen predeterminada de Server 3.0.5 a 3.3.2, que necesita la [actualización del esquema nativo](#native-schema-upgrade-3-0-to-3-3) de 8 a 11. Un `helm upgrade` ordinario desde el chart 1.0.x solo cambia la imagen, y los pods nuevos se niegan a arrancar con `native_schema_upgrade_required`. Siga los [pasos de Chart 1.1.0 / Server 3.3.2](%%artifact.helmChartUpgradeUrl%%#chart-110--server-332-native) del chart: escale el Server a cero con el autoescalado desactivado, haga una copia de seguridad de la base de datos y después actualice al chart 1.1.0 con `native.schemaUpgrade.enabled=true`. Su hook `pre-upgrade` ejecuta `schema-upgrade` una vez antes de que arranquen los pods nuevos, y solo cuando el `lookup` de Helm muestra todos los Server detenidos. Los manifiestos generados por Argo CD, Flux y `helm template` rechazan el hook; use en su lugar el Job manual del README del chart. Un `helm rollback` a una revisión del chart 1.0.x no recupera el Server, porque 3.0.x rechaza la base de datos actualizada: restaure la copia de seguridad en su lugar.

El chart 1.2.0 cambia la imagen predeterminada a Server 3.4.0 sin cambio de esquema, así que desde el chart 1.1.0 basta con un `helm upgrade` normal. Los pods native también incorporan una pausa `preStop` (`native.preStopSleepSeconds`, 5 por defecto) y un periodo de gracia de terminación de 70 segundos. El chart 1.3.0 cambia la imagen predeterminada a Server 3.5.0, que necesita la [actualización de esquema de 11 a 12](#native-schema-upgrade-3-5): escale el Server a cero, haga una copia de seguridad de la base de datos y ejecute `helm upgrade` con `native.schemaUpgrade.enabled=true` (o el Job manual), y luego vuelva a escalar. Consulte las [notas de Chart 1.3.0 / Server 3.5.0](%%artifact.helmChartUpgradeUrl%%#chart-130--server-350-native) del chart. Volver al chart 1.2.0 implica restaurar esa copia. Chart 1.4.0 cambia la imagen predeterminada a Server 3.6.0 sin cambio de esquema, así que basta con un `helm upgrade` normal desde el chart 1.3.0, y volver a 1.3.0 es solo un cambio de imagen. Consulte las [notas de Chart 1.4.0 / Server 3.6.0](%%artifact.helmChartUpgradeUrl%%#chart-140--server-360-native) del chart. Chart 1.5.0 cambia la imagen predeterminada a Server 3.7.0. En MySQL necesita la [actualización de esquema de 12 a 13](#native-schema-upgrade-3-7): escale el Server a cero, haga una copia de seguridad de la base de datos y ejecute `helm upgrade` con `native.schemaUpgrade.enabled=true` (o el Job manual), y luego vuelva a escalar. Volver al chart 1.4.0 en MySQL implica restaurar esa copia. En MariaDB y PostgreSQL basta con un `helm upgrade` normal, y volver atrás es solo un cambio de imagen. Consulte las [notas de Chart 1.5.0 / Server 3.7.0](%%artifact.helmChartUpgradeUrl%%#chart-150--server-370-native) del chart. Chart 1.6.0 cambia la imagen predeterminada a Server 3.8.0, que necesita la [actualización de esquema](#native-schema-upgrade-3-8) en todos los backends: escale el Server a cero, haga una copia de seguridad de la base de datos y ejecute `helm upgrade` con `native.schemaUpgrade.enabled=true` (o el Job manual), y luego vuelva a escalar. Volver al chart 1.5.0 implica restaurar esa copia. El chart fija la imagen por etiqueta. Para instalaciones con control de cambios, configure también `image.digest` con el índice multiarquitectura de 3.8.0, `sha256:7988a23525d9e50e997a9f6f02e801300ed4f626de3cf6977033657ae7e9f58e`, al que resuelven tanto `durableworkflow/server:3.8.0` como `ghcr.io/durable-workflow/server:3.8.0`. Consulte las [notas de Chart 1.6.0 / Server 3.8.0](%%artifact.helmChartUpgradeUrl%%#chart-160--server-380-native) del chart.

### Elegir una versión del chart {#helm-chart-selection}

Cada versión del chart registra en `appVersion` de `Chart.yaml` la imagen del Server con la que se probó; el chart y el Server tienen números de versión independientes. La [combinación compatible seleccionada](./compatibility.md#last-qualified-reproducible-tuple) empareja el chart **%%artifact.helmChartVersion%%** con Server **%%artifact.helmChartAppVersion%%**, usando los mismos metadatos de versiones que la tabla y el comando de instalación. La [verificación OCI/del paquete publicado](%%artifact.helmChartQualificationUrl%%) comprueba ese par, no una instalación nueva de Kubernetes.

Para otra versión del Server, inspeccione el `Chart.yaml` del chart publicado candidato (el [código del chart seleccionado](%%artifact.helmChartSourceUrl%%) es un ejemplo) y seleccione una versión exacta cuyo `appVersion` coincida con el Server deseado. Lea las [notas UPGRADING](%%artifact.helmChartUpgradeUrl%%) de la versión seleccionada, incluidas todas las versiones del chart que atraviese. No deduzca la versión del chart a partir de la del Server ni seleccione un chart sin publicar del código actual.

Sustituir `image.tag` cambia la imagen sin cambiar el `appVersion` registrado del chart. Eso produce una combinación personalizada hasta que se valide por separado con sus manifiestos generados, bootstrap, despliegue y runtime. Mantenga las copias de seguridad habituales y los límites de reversión en el plan de actualización; generar correctamente los manifiestos no demuestra que el despliegue funcione.

El historial publicado contiene una excepción: el chart 0.2.2 cruzó una versión menor del Server bajo un número patch del chart. La [corrección publicada posterior](https://github.com/durable-workflow/server/blob/2.11.0/k8s/helm/durable-workflow/docs/UPGRADING.md#chart-022--server-210) reconoce la excepción y retoma la política declarada de versiones menores. Las versiones históricas permanecen intactas; esta nota no selecciona la combinación posterior del Server/chart.

## Ejecutar workers de SDK en Kubernetes {#sdk-workers-on-kubernetes}

Despliegue los workers de su aplicación por separado del Server. Construya una imagen con sus handlers registrados de Go, PHP, Python, Rust o TypeScript y las dependencias bloqueadas del SDK. Use un entrypoint en forma exec para que el proceso del worker reciba `SIGTERM`. Sustituya la imagen de abajo por el digest inmutable de esa compilación.

Para workers dentro del mismo clúster, use el nombre, el namespace y el puerto reales del Service del Server. La release de Helm del comando de instalación anterior, `durable-workflow` en el namespace `durable-workflow`, sirve `http://durable-workflow-server.durable-workflow.svc.cluster.local:8080`; otro nombre de release cambia el nombre del Service. Los workers fuera del clúster necesitan la URL HTTPS accesible del ingress o del balanceador con la verificación normal de certificados. Mantenga los presupuestos de long poll y de transporte alineados con [la guía de timeouts](#worker-long-poll-timeout-budgets).

Crea un Secret en el namespace de Kubernetes del Pod del worker con su credencial existente. Mantén el token fuera del manifiesto y de la imagen. El namespace del Server es un límite del producto distinto del namespace de Kubernetes.

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

Guarda esto como `orders-worker.yaml`. La URL del Server, el namespace, la cola de tareas y el token usan los [nombres de variables de entorno compartidos por todos los SDK](./polyglot/sdk-environment.md). `Client.from_env()` de Python y las integraciones con frameworks los leen directamente. En los demás casos, tu entrypoint los pasa al cliente del SDK y al Worker. Asigna a cada proceso activo un worker ID propio y registra los manejadores de la cola configurada.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: orders-worker
  namespace: durable-workflow
spec:
  replicas: 2
  selector:
    matchLabels:
      app: orders-worker
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  template:
    metadata:
      labels:
        app: orders-worker
    spec:
      automountServiceAccountToken: false
      terminationGracePeriodSeconds: 75
      containers:
        - name: worker
          image: registry.example.com/acme/orders-worker:release-id
          env:
            - name: DURABLE_WORKFLOW_SERVER_URL
              value: http://durable-workflow-server.durable-workflow.svc.cluster.local:8080
            - name: DURABLE_WORKFLOW_NAMESPACE
              value: default
            - name: DURABLE_WORKFLOW_TASK_QUEUE
              value: orders
            - name: DURABLE_WORKFLOW_WORKER_ID
              valueFrom:
                fieldRef:
                  fieldPath: metadata.uid
            - name: DURABLE_WORKFLOW_WORKER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: orders-worker-auth
                  key: token
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
            limits:
              cpu: "1"
              memory: 512Mi
```

Aplica el Deployment y espera a que termine el despliegue:

```bash
kubectl apply -f orders-worker.yaml
kubectl -n durable-workflow rollout status deployment/orders-worker
```

Las réplicas y los recursos son ejemplos iniciales, no garantías de capacidad. Ajústalos según la duración real de las tareas, la memoria, los límites de servicios dependientes y los [presupuestos de admisión del worker](./polyglot/task-queue-admission.md). Un Deployment disponible no demuestra que el SDK se haya registrado ni que procese trabajo útil. Comprueba registros recientes y la compilación y cola esperadas; después inicia y completa un workflow representativo. Ejecutarse en Kubernetes no proporciona automáticamente un endpoint HTTP de salud al worker del SDK. Usa una sonda de la aplicación cuando exista y no uses la salud del Server como sonda de actividad del worker.

### Escalar workers del SDK desde cero {#sdk-workers-from-zero}

El Server nativo 3.14.0 o posterior permite activar un Deployment de workers desde cero réplicas. Comprueba que `/api/cluster/info` anuncie `capabilities.prometheus_text_metrics`. Proporciona a Prometheus un token dedicado de solo lectura mediante `DW_METRICS_TOKEN` desde un Secret de Kubernetes. Consulta `/metrics?namespace=default` y aplica un `ScaledObject` de KEDA a tu Deployment de workers del SDK. Configura `minReplicaCount: 0`, `activationThreshold: "0"` y un umbral acorde con las ranuras de tareas por réplica. [Manifiestos para Prometheus y KEDA](https://github.com/durable-workflow/server/tree/3.19.0/k8s/helm/examples/autoscaling)

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

La consulta usa un destino de recolección saludable para ese namespace y devuelve cero cuando la cola está vacía. Ajusta el namespace, la cola de tareas y el selector `up` al despliegue. Las tareas con lease mantienen activos los workers. Las actividades en pausa esperan hasta que se reanude su despacho. Revisa las tareas pendientes de cada cohorte antes de reducir un build de workers. [Guía de despliegue por build ID](./polyglot/worker-build-id-rollout.md#pending-workflow-tasks-by-cohort)

### Entregar SIGTERM y esperar la limpieza {#sdk-worker-pod-shutdown}

| SDK | Cierre del proceso worker |
| --- | --- |
| Go | Pasa a `Worker.Run(ctx)` un contexto de `signal.NotifyContext(ctx, syscall.SIGTERM)` y espera a que termine. El worker deja de sondear, concede a las actividades en curso `ShutdownTimeout` (20 segundos por defecto) antes de cancelarlas con `worker.ErrWorkerShutdown`, espera sus informes y elimina su registro. Consulta el [worker del SDK de Go](/docs/polyglot/go/#worker). |
| PHP | Usa el bucle administrado `Worker::run()` con `pcntl` instalado. Su manejador de señales solicita el cierre; la tarea síncrona activa alcanza un límite antes de la limpieza y eliminación del registro administradas. Un bucle propio sobre `tick()` no proporciona ese ciclo de vida. Consulta el [cierre ordenado de PHP](https://php.durable-workflow.com/operate/graceful-shutdown/). |
| Python | Conecta `SIGTERM` al cierre del mismo Worker y espera tanto `Worker.stop()` como su tarea de ejecución. Configura `shutdown_timeout` explícitamente. El trabajo aceptado comparte ese plazo de drenaje. Cancelar un await no puede detener por la fuerza un hilo síncrono activo; una detención sin confirmar sigue siendo un error. Usa el [ejemplo de procesos separados y señales](https://python.durable-workflow.com/guides/separate-workers/) y el [contrato del ciclo de vida](https://python.durable-workflow.com/reference/worker/). |
| Rust | Pasa a `Worker::run_until(...)` un future que se resuelva con Unix `SIGTERM` y espera su resultado. Un future que solo maneje Ctrl-C no procesa la señal de terminación del Pod. Los manejadores asíncronos deben ceder el control; limita el trabajo bloqueante por separado. Consulta [Worker::run_until](https://rust.durable-workflow.com/durable_workflow/struct.Worker.html#method.run_until). |
| TypeScript | Pasa a `worker.run({ signal })` un `AbortSignal` que se cancele con `SIGTERM` y espera a que termine. El worker deja de hacer poll, da a las actividades en ejecución `activityShutdownGraceMs` (10 segundos de forma predeterminada) antes de que su `ctx.signal` se cancele con `worker_shutdown`, y cancela su registro. Consulta [Worker del SDK TypeScript](/docs/polyglot/typescript/#worker). |

Da a `terminationGracePeriodSeconds` tiempo suficiente para el poll, el cierre de tareas aceptadas y la limpieza de HTTP, sesiones y registro del SDK instalado. Comprueba los 75 segundos del ejemplo frente a los límites reales de tu aplicación. Kubernetes incluye cualquier hook `preStop` en ese mismo período de gracia y fuerza la detención de los procesos restantes al agotarse. Un hook que solo duerme no solicita al SDK que drene ni amplía su plazo. Consulta el [flujo de terminación de Pods de Kubernetes](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination-flow).

Ensaya la terminación en reposo y durante trabajo con duración acotada. Considera los errores de limpieza, un registro retenido o una terminación forzada como un cierre incompleto. Un worker de reemplazo continúa el trabajo durable según sus leases, reintentos y plazos registrados. Una actividad interrumpida por el cierre ha consumido un intento, así que sin una [política de reintentos](./polyglot/activity-options.md#default-attempts) falla. Detener un Pod no cancela un workflow ni revierte un efecto externo. Antes de cambiar de compilación, sigue el [despliegue por build ID del worker](./polyglot/worker-build-id-rollout.md) y conserva sus comprobaciones de compatibilidad, replay y reversión.

## Alta disponibilidad y conmutación en una región {#single-region-high-availability-and-failover}

La conmutación de alta disponibilidad en una región es actualmente un contrato candidato **no verificado y con soporte**, apoyado en la forma de clúster pequeño y en el chart de Helm. Se dirige a los modos de fallo que el motor está diseñado para soportar **dentro de una región**: conmutación de la base de datos gestionada (RDS Multi-AZ, conmutación de clúster Aurora, Cloud SQL HA, promoción con Patroni, etc.), pérdida de un nodo API, pérdida de un worker y reinicio de todos los nodos API. La recuperación activo/pasivo entre regiones es una evaluación distinta con soporte; véase [Multirregión activo/pasivo](#activepassive-multi-region) más abajo.

El contrato previsto —comportamiento del motor, reglas de disponibilidad, objetivos de recuperación por evento, reglas contra el split-brain y la prueba de aceptación del ensayo— está en la biblioteca de workflow en [`docs/deployment/ha-failover.md`](https://github.com/durable-workflow/workflow/blob/main/docs/deployment/ha-failover.md) y en el servidor independiente en [`docs/ha-failover-validation.md`](https://github.com/durable-workflow/server/blob/main/docs/ha-failover-validation.md). Esta sección es la cara pública de esos documentos.

### Estado de la evidencia de publicación {#release-evidence-status}

No hay ningún resultado aprobado de una versión exacta enlazado para ninguna versión pública del servidor. El repositorio del Server publica un ejecutor de ensayo nativo y su CI lo ejecuta contra imágenes publicadas, pero todavía no se ha enlazado aquí ningún resultado como evidencia de publicación. El `GET /api/cluster/info` nativo informa `single_region_failover_contract: false`. No trate la presencia del ejecutor, su manifiesto de escenarios ni un ensayo específico de un despliegue como evidencia de que la imagen publicada ha superado la matriz completa. Por tanto, la alta disponibilidad en una región sigue requiriendo soporte.

La redacción autónoma solo se autoriza después de que una ejecución sin código fuente use la versión exacta documentada del servidor para la imagen, el ejecutor y la topología de Compose y publique un `single-region-failover-result.json` con `outcome: "pass"`, `runner_blocked: false`, cada entrada de `phase_outcomes` con `status: "pass"`, todos los veredictos de límites de recuperación aprobados y evidencia de cada escenario requerido en el [manifiesto público de escenarios de conmutación en una región](/platform-conformance/single-region-failover-scenarios.json). Ese resultado público aprobado debe enlazarse desde esta sección de estado y debe nombrar la misma imagen de servidor que `%%artifact.serverDockerHubImage%%`. Hasta que se cumplan todas esas condiciones, los límites de recuperación de abajo son objetivos de evaluación y no afirmaciones de validación de la imagen publicada.

### Topología candidata {#candidate-topology}

El contrato de alta disponibilidad previsto se aplica cuando el despliegue coincide con la forma de clúster pequeño o con el chart de Helm y el operador mantiene tres reglas:

- **Siempre un único endpoint escribible de la base de datos de workflow.** Se permite la conmutación gestionada (RDS Multi-AZ, conmutación de clúster Aurora, Cloud SQL HA, Patroni, etc.) siempre que el primario anterior quede aislado —revocando el usuario de escritura, degradándolo con `read_only=on`, cortando la replicación o restaurando desde una instantánea conocida— antes de que pueda volver a conectarse. Un proxy de conexiones debe conservar la semántica de base de datos que usa el Server y superar la cualificación de la versión exacta para su modo y configuración. Consulte [Presupuestos de conexiones SQL](#sql-connection-budgets).
- **Un único volumen de payload compartido.** Todas las réplicas montan el mismo almacenamiento para los objetos de payload externos, y su punto de recuperación acompaña al de la base de datos.
- **Todas las réplicas ejecutan la misma versión.** Cada réplica ejecuta la API y sus pasadas de mantenimiento; no hay un programador separado que mantener como instancia única, y la base de datos impide que una programación se dispare dos veces cuando varias réplicas ejecutan el mantenimiento.

### Comportamiento y objetivos de recuperación por evento {#per-event-behavior-and-recovery-targets}

El contrato previsto del motor define objetivos de recuperación acotados para cada clase de evento. No son garantías de la imagen publicada mientras el control de evidencia esté cerrado. El tiempo real de recuperación que observa el operador es el objetivo del motor más la latencia de promoción propia del servicio gestionado.

| Evento | Comportamiento candidato del motor | Objetivo de recuperación (cuando el sustrato o un nodo vuelve) |
| --- | --- | --- |
| Conmutación de la base de datos gestionada | Las escrituras devuelven errores y no se almacenan en búfer en silencio. Las lecturas devuelven errores. `/api/ready` falla en todos los nodos API. No se pierde trabajo confirmado. | Una reconexión del pool de conexiones, más un ciclo de `task_repair` (3 s por defecto), más un timeout de long poll (30 s por defecto, 60 s como máximo) para los pollers en curso. |
| Pérdida de un nodo API (1 de N) | El balanceador retira el nodo caído dentro de su intervalo de disponibilidad. Las peticiones en curso hacia él fallan en el balanceador y el cliente las reintenta. | Intervalo de disponibilidad del balanceador (controlado por el operador, normalmente 5–10 s). |
| Pérdida de un worker | Las tareas retenidas por el worker caído se pausan hasta que expira su lease. Después, las tareas de workflow se vuelven a ofrecer, y las actividades reciben otro intento si su [política de reintentos](./polyglot/activity-options.md#default-attempts) lo permite. Los demás workers siguen reclamando sus propias tareas. | Expiración del lease (5 min para tareas de actividad), más un ciclo de `task_repair`. |
| Reinicio de todos los nodos API | Los disparos de programaciones, la aplicación de timeouts de actividad y la depuración del historial se pausan mientras no se ejecuta ningún nodo. Se reanudan desde el estado duradero cuando vuelve un nodo, y una programación conserva su número exacto de ejecuciones. | Latencia de reinicio del orquestador, más un ciclo de mantenimiento. |

### Reglas de balanceador, disponibilidad y tráfico {#load-balancer-readiness-and-traffic-shift-rules}

El balanceador delante de los nodos API es el único punto de decisión para admitir tráfico durante una conmutación:

- Conecte el balanceador a **`GET /api/ready`**, no solo a `/api/health`. `/api/health` solo demuestra que el proceso sirve HTTP; `/api/ready` informa de la conectividad con la base de datos y de las comprobaciones de disponibilidad configuradas. No ejercita cada operación SQL del workflow ni verifica la capacidad de escritura. Durante una caída de la base de datos, `/api/ready` falla correctamente en todos los nodos: el balanceador DEBE tolerar el estado en que todos están caídos en lugar de volver a una lista obsoleta de «último estado bueno conocido».
- Use un intervalo de comprobación de 5–10 segundos y un umbral de retirada de 2–3 fallos consecutivos.
- No exija sesiones persistentes; la prueba de humo de clúster pequeño demuestra que un worker externo puede sondear en `server-a` y completar en `server-b`.

Tras recuperar el sustrato, la secuencia de verificación recomendada es esperar a que `/api/ready` devuelva 200 en al menos un nodo, consultar `/api/cluster/info` a través del balanceador con un token de administrador para confirmar la identidad de compilación, emitir `POST /api/worker/register` para un worker de prueba a través del endpoint balanceado y reanudar el tráfico externo.

### Ensayo con artefactos exactos {#run-the-exact-artifact-rehearsal}

El ensayo nativo del repositorio del Server ejercita la matriz de fallos sin compilar código del producto desde un checkout. Su topología de Compose ejecuta dos nodos API nativos detrás de un endpoint nginx sobre una base de datos MySQL. El ejecutor y la topología de Compose deben proceder de la misma etiqueta de versión que la imagen del servidor; no combine un checkout móvil de la rama por defecto con una imagen arbitraria. En un host limpio con Docker Engine, Docker Compose v2, Docker Buildx, Python 3.11 o posterior, una GitHub CLI compatible con `gh attestation verify` y acceso a registros públicos, ejecute:

<!-- docs-example id="single-region-failover-exact-release" -->
```bash
export DW_SERVER_RELEASE=%%artifact.serverGitTag%%
git clone --depth 1 --single-branch --branch "$DW_SERVER_RELEASE" \
  https://github.com/durable-workflow/server.git "server-$DW_SERVER_RELEASE"
cd "server-$DW_SERVER_RELEASE"
export DW_SERVER_IMAGE="durableworkflow/server:%%artifact.serverVersion%%"
scripts/conformance/single-region-failover-published-artifacts.sh \
  --result-dir ./failover-result
```

El ejecutor exige una etiqueta o un digest público concreto del servidor, verifica la procedencia firmada de la imagen contra la etiqueta de versión, descarga cada imagen auxiliar, resuelve todas las imágenes de ejecución a digests de repositorio y rechaza secciones build de Compose, montajes del código fuente del producto, referencias de servidor locales o móviles e imágenes de PHP Server 2.x.

El `single-region-failover-result.json` resultante usa el esquema `durable-workflow.v2.single-region-failover.result`. Registra las versiones exactas de artefactos y herramientas, la topología normalizada, las transiciones de disponibilidad, los tiempos de recuperación medidos y los veredictos de límites, las identidades de workflow, ejecución, tarea y programación, y las aserciones de duplicados y pérdidas para la finalización entre nodos, la pérdida de un nodo API, la interrupción de la base de datos, la pérdida del lease de un worker y la continuidad de las programaciones tras reiniciar todos los nodos API.

Un resultado valida la interrupción y la recuperación visibles para el motor frente a la imagen publicada solo cuando supera el control de evidencia de publicación anterior. Un resultado fallido, parcial o bloqueado por el ejecutor es evidencia de diagnóstico, no validación. Ni siquiera una referencia aprobada convierte el reinicio de un contenedor MySQL local en evidencia del mecanismo de promoción de un proveedor en la nube. Conserve la evidencia propia del proveedor sobre promoción, aislamiento, RPO y tiempo transcurrido junto al resultado de referencia antes de afirmar alta disponibilidad de un servicio gestionado.

### Ampliaciones del paquete de recuperación {#recovery-packet-additions}

Un despliegue de clúster pequeño o de Helm que afirme este contrato DEBE ampliar su paquete de recuperación (según el [Operator Operating Envelope](/docs/operator-operating-envelope)) con evidencia de ensayo para cada clase de evento:

- una conmutación de la base de datos gestionada que se completa sin pérdida de escrituras confirmadas y dentro del tiempo de recuperación acotado anterior;
- una pérdida de un nodo API que el balanceador absorbe dentro del intervalo de disponibilidad configurado, sin pérdida de escrituras confirmadas;
- una pérdida de un worker que conserva la ejecución duradera hasta que expira el lease, la reclama tras el límite de reparación configurado y la completa exactamente una vez;
- un reinicio de todos los nodos API que no dispara programaciones duplicadas ni deja ninguna programación sin evaluar más allá de su `next_fire_at` más un ciclo.

Mientras el control de evidencia de publicación esté cerrado, todo despliegue sigue requiriendo soporte aunque su propio ensayo sea correcto. Después de que un resultado público con todas las fases aprobadas abra el control, un despliegue pasa a ser autónomo bajo este contrato solo cuando su evidencia de ensayo específica del entorno queda registrada en el paquete de recuperación del operador y se renueva con la cadencia que publica el Operator Operating Envelope.

### Límites de afirmaciones de alta disponibilidad no admitidas {#boundary-against-unsupported-ha-claims}

El contrato de alta disponibilidad en una región es deliberadamente estrecho. Lo siguiente queda **fuera** y sigue requiriendo un diseño con soporte; la propia topología forma parte del riesgo del producto:

- topologías de base de datos activo/activo con varios escritores;
- multirregión activo/pasivo y conmutación regional automática o sin intervención para topologías autoalojadas (la [siguiente sección](#activepassive-multi-region) conserva la guía de evaluación);
- replicación síncrona de bases de datos entre regiones (RPO=0);
- colas de tareas fijadas a una región y aplicadas por el motor como eje de enrutamiento;
- validación de Kubernetes gestionado específica de cada proveedor más allá del contrato de empaquetado del chart publicado;
- promesas amplias de SLA de «cinco nueves» o «sin interrupciones» más allá de los tiempos de recuperación acotados anteriores.

El contrato es *recuperación acotada durante eventos nombrados*, no una promesa de disponibilidad que dependa de las decisiones de base de datos, red y orquestador del operador. El lenguaje comercial o de SLA para despliegues autoalojados NO DEBE cruzar esa línea sin una validación específica.

## Multirregión activo/pasivo {#activepassive-multi-region}

El multirregión activo/pasivo es una **guía de evaluación con soporte**, no un contrato autónomo probado dentro del marco operativo admitido. Use esta sección para revisar una arquitectura candidata y preparar con soporte un ensayo específico de su entorno antes de depender de ella en producción. Cada región sigue partiendo de una vía documentada de un solo nodo, clúster pequeño o chart de Helm, pero esos contratos de una región no establecen la replicación entre regiones, la conmutación, la reversión, el RPO, el RTO ni el comportamiento ante split-brain. El material de diseño más profundo —autoridad de los datos, supuestos de replicación, comportamiento de namespaces, colas de tareas y workers, el runbook de conmutación y reversión, el aislamiento y los compromisos de consistencia y latencia— está en la biblioteca de workflow en [`docs/deployment/multi-region.md`](https://github.com/durable-workflow/workflow/blob/main/docs/deployment/multi-region.md) y en el servidor independiente en [`docs/multi-region-validation.md`](https://github.com/durable-workflow/server/blob/main/docs/multi-region-validation.md). Todavía no se ha publicado ningún ensayo multirregión nativo.

La forma candidata que se debe evaluar:

- Una **región activa** que ejecuta el contrato validado de un solo nodo o de clúster pequeño: réplicas nativas del Server detrás de un balanceador, MySQL o PostgreSQL externo compartido como base de datos duradera escribible, el volumen de payload compartido y workers externos.
- Una **región en espera** con una réplica en espera, replicada de forma asíncrona, de la base de datos de workflow y del volumen de payload, sin ningún Server en ejecución y con cero o más contenedores de Server y workers preparados que permanecen detenidos hasta la promoción.
- Una **conmutación regional** que es trabajo explícito del operador: detener el tráfico de escritura hacia la región caída, confirmar el estado de la replicación frente al RPO publicado, promover la base de datos en espera, ejecutar en el nuevo primario cualquier `schema-upgrade` que exija la versión, arrancar las réplicas del Server en la nueva región activa, cambiar los endpoints de los workers, cambiar el tráfico externo y reconstruir las proyecciones derivadas. No hay conmutación automática entre regiones.
- Una **reversión** que ejecuta la misma secuencia a la inversa cuando la región original vuelve a estar en servicio, con el primario recuperado aislado (revocando el usuario de escritura, degradándolo con `read_only=on`, cortando la replicación o restaurando desde una instantánea conocida) antes de volver a conectarse como réplica en espera.

Autoridad de los datos y supuestos de replicación:

- La base de datos de workflow es la única fuente de verdad duradera y está ligada a una región: en cada momento escribe en ella exactamente una región. La base de datos de la región en espera es una réplica de lectura hasta la promoción. El objetivo de punto de recuperación (RPO) es el retraso de la replicación asíncrona; el objetivo de tiempo de recuperación (RTO) es el tiempo de ejecución del runbook del operador.
- Los objetos de payload externos residen en el volumen de payload de la región. Replíquelo junto con la base de datos y trate un objeto de payload ausente tras la promoción como pérdida de datos dentro del RPO.
- La visibilidad la sirve la base de datos de la región activa. Primero se promueve y después se lee.

Comportamiento de namespaces, colas de tareas y registro de workers:

- Los namespaces y las colas de tareas se almacenan en la base de datos de workflow y sobreviven a la promoción exactamente como estaban en el último commit replicado. El motor no los particiona por región.
- Los workers de la nueva región activa se registran en el endpoint de API local después de la promoción. Los registros previos de la región caída permanecen en la base de datos y caducan por la vía normal de expiración de workers.
- Los despliegues por ID de compilación y el estado del ciclo de vida de despliegues sobreviven a la conmutación porque residen en la base de datos de workflow.

Compromisos de consistencia y latencia en régimen normal:

- Los inicios de workflow, las señales y las actualizaciones se confirman contra la base de datos de la región activa; su latencia es la latencia de commit de esa región, y se rechazan mientras se retira la autoridad durante una conmutación.
- La entrega de tareas de workflow y de actividad sigue el contrato de una región dentro de la región activa.
- Las programaciones se disparan desde las réplicas del Server de la región activa y se pausan mientras no se ejecuta ninguna réplica; los disparos se reanudan desde las filas duraderas de programación tras la promoción.
- Las lecturas de visibilidad son read-after-write solo dentro de la región activa; el motor no ofrece read-your-writes entre regiones ni RPO=0.

El límite de recuperación ante desastres es explícito: este diseño candidato no sustituye las copias de seguridad ni la evidencia. Sigue siendo obligatorio el paquete de recuperación documentado en el [Operator Operating Envelope](/docs/operator-operating-envelope), ampliado con el SLO del retraso de replicación, la latencia del runbook de promoción, la fecha del último ensayo de conmutación correcto y el procedimiento de aislamiento del primario recuperado.

Para despliegues autoalojados, el multirregión activo/pasivo y activo/activo, la conmutación regional automática, la replicación síncrona entre regiones (RPO=0), la visibilidad activa entre regiones y las colas de tareas fijadas a una región como eje de enrutamiento aplicado por el motor siguen [requiriendo soporte](/docs/support), porque la propia topología forma parte del riesgo del producto.

## Contrato de disponibilidad {#readiness-contract}

Usa comprobaciones de salud y disponibilidad:

- `GET /api/health` demuestra que el proceso sirve HTTP.
- `GET /api/ready` informa de las comprobaciones de dependencias configuradas,
  incluidas conectividad, migraciones y disponibilidad del namespace
  predeterminado. No prueba todas las operaciones SQL de workflows ni la
  capacidad de escritura disponible.
- `GET /api/cluster/info` demuestra que un cliente autenticado descubre la
  identidad, protocolos de control y workers, códecs y capacidades.
- `POST /api/worker/register` demuestra que los workers se autentican en el
  namespace y cola esperados.

No redirijas tráfico basándote solo en `/api/health`.
