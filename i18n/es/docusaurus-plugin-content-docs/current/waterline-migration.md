---
sidebar_position: 14
title: Migrar a Waterline incorporado en Server
description: Pasa de la imagen de servicio obsoleta de Waterline a la interfaz de operador incorporada en Server, con cada ajuste WATERLINE_* asignado a su sustituto.
tags:
  - Waterline
  - operations
  - migration
keywords:
  - migración de Waterline
  - obsolescencia de la imagen de servicio de Waterline
  - DW_WATERLINE_ENABLED
  - interfaz de operador incorporada
  - ajustes WATERLINE_
---

# Migrar a Waterline incorporado en Server {#moving-to-the-servers-built-in-waterline}

A partir de Server 3.52.1, Server sirve Waterline, la interfaz de operador,
desde su propio puerto. Ya no hace falta ejecutar un contenedor de Waterline
aparte junto a Server. Esta guía traslada un despliegue de la imagen de
servicio de Waterline a la interfaz incorporada.

| Distribución | Estado | Soporte |
| --- | --- | --- |
| Waterline incorporado en Server (3.52.1 y posteriores) | Actual | Mantenido con cada versión de Server. |
| Imagen de servicio `durableworkflow/waterline` (última versión 2.25.12) | **Obsoleta** desde Server 3.52.1. Anunciado el 2026-12-11. | Correcciones de seguridad hasta el **2027-06-30**. Sin soporte después de esa fecha. |
| Paquete Composer `durable-workflow/waterline` 2.x (Laravel integrado) | Congelado | Mantenido. Siguen las correcciones de seguridad. No hay funciones nuevas y no se elimina nada para los usuarios existentes. |

Solo la imagen de servicio está obsoleta. Si instalas el paquete Composer en
una aplicación Laravel, nada de esta guía es obligatorio: el paquete sigue
funcionando como hasta ahora. Esto incluye el adaptador de servicio del
paquete alojado en Laravel (`WATERLINE_BACKEND=service` dentro de tu propia
aplicación Laravel), que puedes trasladar a la interfaz incorporada de la misma
forma cuando estés listo.

La obsolescencia da a los usuarios existentes seis meses, hasta el 2027-06-30,
para migrar. Puedes ejecutar la imagen y la interfaz incorporada en paralelo
durante la migración, porque la imagen solo accede a Server mediante su API
pública.

Hasta que hayas migrado, usa la imagen 2.16.0 o posterior. Las versiones 2.14.0 y
2.15.0 contienen una versión de Symfony con vulnerabilidades conocidas
(CVE-2026-118514 y CVE-2026-118516).

## Qué cambia {#what-changes}

- **Un solo proceso.** La interfaz está compilada en el binario de Server. No
  hay contenedor de Waterline, base de datos, volumen `/data`, `APP_KEY` ni
  salto a través del SDK PHP. Incorporar la interfaz añade unos 283 KiB al
  binario de Server.
- **Desactivado de forma predeterminada.** Un solo ajuste lo activa:
  `DW_WATERLINE_ENABLED=true`. Se sirve en `/waterline` salvo que definas
  `DW_WATERLINE_PATH`.
- **Inicio de sesión personal.** Cada persona inicia sesión con su propio token
  de Server. Server lo intercambia por una cookie de sesión `HttpOnly` y nunca
  almacena el token. No hay token compartido del despliegue ni acceso anónimo.
- **Roles de Server.** Un token `viewer` lee todas las páginas y ejecuta
  consultas de workflows. Un token `operator` o `admin` también puede enviar
  señales, actualizar, cancelar, terminar, reparar, reenviar, archivar y
  modificar programaciones. La interfaz oculta los controles que la sesión no
  puede usar, y Server comprueba cada petición.
- **Namespaces en la interfaz.** Eliges el namespace en la interfaz en lugar de
  fijar uno con `WATERLINE_NAMESPACE`.
- **Vistas guardadas y preferencias locales del navegador.** Se guardan en el
  almacenamiento local del navegador y nunca contienen un token. Las vistas
  guardadas en la base de datos de la imagen no se trasladan; una vista es ahora
  la URL de la lista, así que comparte el enlace.
- **Paginación por cursor.** Las listas de ejecuciones y programaciones se
  recorren con Siguiente y Anterior. Desaparecen las páginas numeradas de la
  imagen, su límite de 100 páginas y el rechazo
  `504 page_replay_budget_exceeded`. Una lista puede mostrar un recuento acotado
  de coincidencias de hasta 10 000 ejecuciones.
- **Solo en inglés.** La interfaz incorporada no tiene otros idiomas.
- **Autocontenida.** No carga nada de una CDN ni de ningún otro host, así que
  funciona en redes aisladas, y no envía telemetría. Cada respuesta bajo la ruta
  lleva una Content-Security-Policy estricta.
- **Mismas páginas, mismos marcadores.** El panel, workers y colas,
  programaciones, servicios, uso de versiones, las listas de ejecuciones y el
  detalle de ejecución conservan sus rutas bajo la ruta base, por ejemplo
  `/waterline/flows/instances/{id}`.

## Migrar un despliegue {#move-a-deployment}

1. **Actualiza Server a 3.52.1 o posterior.** 3.52.1 añade la tabla
   `dw_waterline_sessions`, así que ejecuta primero el `schema-upgrade` de la
   nueva imagen, como describen sus notas de versión.
2. **Activa la interfaz.** Añade `DW_WATERLINE_ENABLED=true` al entorno de
   Server. Define `DW_WATERLINE_PATH` solo para servirla en una ruta distinta de
   `/waterline`. Conserva el distintivo de entorno con `DW_WATERLINE_ENV_NAME` y
   `DW_WATERLINE_ENV_COLOR`.
3. **Entrega tokens a las personas.** Usa `DW_VIEWER_TOKEN` donde la imagen se
   ejecutaba con `WATERLINE_ACCESS_MODE=read_only`. Los operadores inician sesión
   con `DW_OPERATOR_TOKEN` o `DW_ADMIN_TOKEN`. Para dar a cada persona su propia
   credencial, habilita las credenciales de runtime y emite una por persona con
   el rol `viewer` u `operator`.
4. **Dirige el navegador a Server.** Apunta a Server el nombre de host que se
   usaba para la imagen, preferiblemente en un origen propio. Consulta
   [proxies inversos y ruta base](#reverse-proxy-and-base-path).
5. **Inicia sesión y revisa las páginas** que usas, en cada namespace que uses.
6. **Vuelve a crear las vistas guardadas** abriendo cada lista filtrada y
   añadiéndola a marcadores o guardándola en el navegador.
7. **Retira la imagen.** Detén el contenedor de Waterline, elimina su volumen
   `/data` o su base de datos y quita todos los ajustes `WATERLINE_*`. Quita
   también cualquier nombre `DW_WATERLINE_DB_*` o `DW_WV_WATERLINE_DB_*` del
   entorno de Server: Server no los lee, advierte de ellos como nombres `DW_*`
   desconocidos y se niega a arrancar con ellos cuando `DW_ENV_AUDIT_STRICT=1`.

## Docker Compose {#docker-compose}

Antes, con la
[definición de servicio Compose](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)
de la imagen:

```yaml
services:
  waterline:
    image: durableworkflow/waterline:2.25.12
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    environment:
      APP_URL: https://waterline.example.com
      WATERLINE_SERVER_ENDPOINT: https://workflow.example.com
      WATERLINE_SERVER_TOKEN: ${DURABLE_WORKFLOW_SERVER_TOKEN}
      WATERLINE_NAMESPACE: orders
      WATERLINE_ACCESS_MODE: read_only
      WATERLINE_ALLOW_UNAUTHENTICATED: "true"
      WATERLINE_ENV_NAME: production
      WATERLINE_ENV_COLOR: "#dc3545"
      DB_CONNECTION: sqlite
      DB_DATABASE: /data/waterline.sqlite
    volumes:
      - waterline-data:/data

volumes:
  waterline-data:
```

Después, el servicio `waterline` y su volumen desaparecen, y el servicio de
Server recibe estos ajustes:

```yaml
services:
  server:
    image: durableworkflow/server:3.52.1
    environment:
      # ...the Server's existing settings...
      DW_WATERLINE_ENABLED: "true"
      DW_WATERLINE_ENV_NAME: production
      DW_WATERLINE_ENV_COLOR: red
      DW_VIEWER_TOKEN: ${DW_VIEWER_TOKEN}
      DW_OPERATOR_TOKEN: ${DW_OPERATOR_TOKEN}
```

Abre `https://<server>/waterline/` e inicia sesión con uno de esos tokens. Si lo
pruebas en una máquina de desarrollo mediante `http://` sin cifrar, define
también `DW_WATERLINE_COOKIE_SECURE: "false"`; mantenlo en `true` detrás de
HTTPS.

## Kubernetes {#kubernetes}

Antes, un Deployment de la imagen con su propio Service y almacenamiento:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: waterline
spec:
  replicas: 1
  selector:
    matchLabels:
      app: waterline
  template:
    metadata:
      labels:
        app: waterline
    spec:
      containers:
        - name: waterline
          image: durableworkflow/waterline:2.25.12
          ports:
            - containerPort: 8080
          env:
            - name: WATERLINE_SERVER_ENDPOINT
              value: http://durable-workflow-server:8080
            - name: WATERLINE_SERVER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: waterline
                  key: server-token
            - name: WATERLINE_NAMESPACE
              value: orders
            - name: WATERLINE_ACCESS_MODE
              value: read_only
          volumeMounts:
            - name: data
              mountPath: /data
      volumes:
        - name: data
          persistentVolumeClaim:
            claimName: waterline-data
```

Después, elimina ese Deployment, su Service, su PersistentVolumeClaim y su
Secret, y añade los ajustes a Server.

Con el chart de Helm de Server, usa una versión del chart que ejecute Server
3.52.1 o posterior. El chart no necesita valores propios de Waterline:
`config.extraEnv` llega a todos los pods de Server mediante el ConfigMap
compartido, y `auth.extra` añade entradas al Secret del chart. Con
`auth.existingSecret`, añade en su lugar una clave `DW_VIEWER_TOKEN` a tu propio
Secret.

```yaml
config:
  extraEnv:
    DW_WATERLINE_ENABLED: "true"
    DW_WATERLINE_ENV_NAME: production
    DW_WATERLINE_ENV_COLOR: red
auth:
  extra:
    DW_VIEWER_TOKEN: replace-with-a-long-random-token
server:
  ingress:
    enabled: true
    hosts:
      # Keep your existing API host entries next to this one.
      - host: waterline.example.com
        paths:
          - path: /waterline
            pathType: Prefix
    tls:
      - secretName: waterline-tls
        hosts:
          - waterline.example.com
```

Sin el chart, añade las mismas variables al `env` del contenedor de Server o al
ConfigMap y al Secret que lee:

```yaml
env:
  - name: DW_WATERLINE_ENABLED
    value: "true"
  - name: DW_VIEWER_TOKEN
    valueFrom:
      secretKeyRef:
        name: durable-workflow
        key: DW_VIEWER_TOKEN
```

Las sesiones se guardan en la base de datos de Server, así que cada réplica
acepta una sesión creada por otra réplica. Las comprobaciones de liveness y
readiness siguen en `/api/health` y `/api/ready` de Server; la ruta `/up` de la
imagen desaparece.

## Proxy inverso y ruta base {#reverse-proxy-and-base-path}

- **Formato de la ruta.** `DW_WATERLINE_PATH` es una ruta absoluta con barra
  inicial y sin barra final, como `/waterline` o `/ops/waterline`. El
  `WATERLINE_PATH` de la imagen no llevaba barra inicial (`waterline`). La ruta
  no puede estar bajo `/api` ni `/metrics`.
- **No elimines el prefijo.** Server escribe la ruta en la página, en las URL de
  los recursos y en el `Path` de la cookie. Para servir Waterline en
  `https://ops.example.com/ops/waterline/`, define
  `DW_WATERLINE_PATH=/ops/waterline` y reenvía esa ruta sin cambios:

  ```nginx
  location /ops/waterline/ {
      proxy_pass http://durable-workflow-server:8080;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-Proto $scheme;
  }
  ```

  Con Traefik, enruta `PathPrefix(/ops/waterline)` sin un middleware de
  eliminación de prefijo.
- **Un nombre de host propio.** `WATERLINE_DOMAIN` desaparece. Da a la interfaz
  su propio nombre de host con una regla de proxy o de ingress que envíe ese
  host a Server. Prefiere un origen dedicado (esquema, host y puerto) para
  Waterline, no uno compartido con otras aplicaciones web: cualquier página del
  mismo origen puede usar la cookie de sesión del navegador.
- **TLS en el proxy.** Server no termina TLS. Mantén
  `DW_WATERLINE_COOKIE_SECURE=true` (el valor predeterminado) detrás de un proxy
  HTTPS.
- **Solo la ruta de la interfaz.** La interfaz solo llama a `{path}/session` y
  `{path}/api/*`. El proxy no necesita exponer a los navegadores la `/api` de
  Server para ella.
- **Conserva la política.** Un proxy puede añadir cabeceras como
  `Strict-Transport-Security`, pero no debe relajar la
  Content-Security-Policy que envía Server.

La [referencia de Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
describe todo lo que se sirve bajo la ruta.

## Inicio de sesión y roles {#sign-in-and-roles}

La imagen llamaba a Server con un único `WATERLINE_SERVER_TOKEN` compartido y
restringía ella misma las escrituras con `WATERLINE_ACCESS_MODE`. La interfaz
incorporada prescinde de ambos:

- Cada persona pega un token de Server en la página de inicio de sesión: un
  token `viewer`, `operator` o `admin`, una credencial de runtime con uno de esos
  roles, o `DW_AUTH_TOKEN`. Las credenciales de workers y de métricas no pueden
  iniciar sesión.
- Server intercambia el token por una cookie de sesión
  (`__Secure-dw_waterline_session`, `HttpOnly`, `SameSite=Strict`). Solo guarda
  un hash del identificador de sesión en `dw_waterline_sessions`. El navegador
  nunca conserva el token.
- "Read only for this session" en la página de inicio de sesión inicia sesión
  como viewer sea cual sea el rol del token, como hacía
  `WATERLINE_ACCESS_MODE=read_only`.
- Un viewer puede ejecutar consultas de workflows, como permitía el modo de solo
  lectura de la imagen.
- Una sesión termina tras `DW_WATERLINE_SESSION_TTL_SECONDS` (8 horas por
  defecto), tras `DW_WATERLINE_SESSION_IDLE_SECONDS` sin uso (30 minutos por
  defecto), al cerrar sesión o cuando cambia la credencial con la que se inició.
  Rotar `DW_OPERATOR_TOKEN` o revocar una credencial de runtime termina sus
  sesiones en su siguiente petición.
- Una credencial de runtime vinculada a un tenant solo ve su propio namespace.
  Úsala para fijar a las personas a un namespace, como hacía
  `WATERLINE_NAMESPACE`. Esa credencial no ve el panel ni las páginas de salud,
  que leen rutas de sistema de todo Server; esas requieren un token de rol
  estático como `DW_VIEWER_TOKEN`.
- Las peticiones que cambian algo necesitan el token CSRF de la sesión, que la
  interfaz envía. Las peticiones entre sitios se rechazan.

`WATERLINE_ALLOW_UNAUTHENTICATED` no tiene sustituto. Si un proxy de
autenticación protegía la imagen, mantenlo también delante de Server; detrás de
él, las personas siguen iniciando sesión con un token de Server.

## Ajustes {#settings}

La imagen de servicio, su archivo Compose y la configuración del paquete que
contiene leen 44 ajustes `WATERLINE_*`. Cuatro tienen un sustituto en Server.
Los otros 40 desaparecen, la mayoría porque el proceso, la base de datos o el
modo integrado que configuraban ya no existe.

| Ajuste | Sustituto | Motivo |
| --- | --- | --- |
| `WATERLINE_PATH` | `DW_WATERLINE_PATH` (por defecto `/waterline`) | Mismo propósito. Añade la barra inicial. También necesita `DW_WATERLINE_ENABLED=true`. |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` | Mismo distintivo, de 64 caracteres como máximo. El nombre antiguo se sigue leyendo, con una advertencia, cuando el nuevo no está definido. |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR` | Acepta un nombre de color, no un valor hexadecimal; consulta [colores del distintivo de entorno](#environment-badge-colors). El nombre antiguo se sigue leyendo, con una advertencia. |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` | Server decide cuándo un worker está obsoleto. La imagen ya ignoraba este ajuste en modo servicio. |
| `WATERLINE_BACKEND` | Desaparece | Server sirve la interfaz él mismo; no hay adaptador de backend que elegir. |
| `WATERLINE_SERVER_ENDPOINT` | Desaparece | La interfaz la sirve el mismo Server que lee, en el mismo origen. |
| `WATERLINE_SERVER_TOKEN` | Desaparece | No hay token compartido. Cada persona inicia sesión con su propio `DW_VIEWER_TOKEN`, `DW_OPERATOR_TOKEN`, `DW_ADMIN_TOKEN` o credencial de runtime. |
| `WATERLINE_NAMESPACE` | Desaparece | Se elige en la interfaz para cada sesión. Una credencial de runtime vinculada a un tenant fija un namespace. |
| `WATERLINE_ACCESS_MODE` | Desaparece | Decide el rol del token. Usa un token `viewer`, o "Read only for this session", para `read_only`; un token `operator` o `admin` para `operator`. |
| `WATERLINE_ALLOW_UNAUTHENTICATED` | Desaparece | No hay acceso anónimo. |
| `WATERLINE_READ_ONLY` | Desaparece | Ajuste del host integrado. Usa un token `viewer`. |
| `WATERLINE_DOMAIN` | Desaparece | La interfaz se sirve en el host de Server. Usa un proxy para un nombre de host distinto. |
| `WATERLINE_LOCALE` | Desaparece | La interfaz incorporada solo está en inglés. |
| `WATERLINE_SERVER_REQUEST_TIMEOUT` | Desaparece | No hay salto de PHP a Server. |
| `WATERLINE_BROWSER_REQUEST_TIMEOUT` | Desaparece | La interfaz usa un presupuesto de petición fijo. Una espera de actualización usa su propio `wait_timeout_seconds` más un margen. |
| `WATERLINE_MIGRATION_TIMEOUT_SECONDS` | Desaparece | No hay base de datos de Waterline que migrar. Las sesiones usan la base de datos de Server y su `schema-upgrade`. |
| `WATERLINE_RUNTIME_ENVIRONMENT_OVERRIDES` | Desaparece | Comportamiento de la caché de configuración de Laravel. |
| `WATERLINE_ENGINE_SOURCE` | Desaparece | Elección integrada entre las tablas de Workflow 1 y 2. Importa el historial de Workflow 1 en Server con `POST /api/workflows/import/waterline-v1`. |
| `WATERLINE_HYBRID_MIGRATION_VIEW` | Desaparece | Lista integrada combinada de Workflow 1 y 2. |
| `WATERLINE_WORKFLOW_SORT_COLUMN` | Desaparece | Orden de la lista integrada de Workflow 1. Server ordena las ejecuciones por hora de inicio y después por ID. |
| `WATERLINE_HEALTH_TASK_DISPATCH_MODE` | Desaparece | Disponibilidad de la cola Laravel integrada. |
| `WATERLINE_SOURCE_CONTEXT` | Desaparece | Fragmentos de código fuente de excepciones del modo integrado, que se eliminaron. |
| `WATERLINE_SAVED_VIEWS_ENABLED` | Desaparece | Las vistas guardadas siempre están disponibles y se guardan en el navegador. |
| `WATERLINE_SAVED_VIEW_SCOPE` | Desaparece | Las vistas guardadas son por navegador. |
| `WATERLINE_PREFERENCES_SCOPE` | Desaparece | Las preferencias son por navegador. |
| `WATERLINE_RUN_DIAGNOSTICS_ACTIVITY_FAILURE_REPEAT_THRESHOLD` | Desaparece | Fijado en 3 repeticiones en la interfaz. |
| `WATERLINE_RUN_DIAGNOSTICS_WORKFLOW_TASK_FAILURE_ATTEMPT_THRESHOLD` | Desaparece | Fijado en 3 intentos en la interfaz. |
| `WATERLINE_RUN_DIAGNOSTICS_HISTORY_BUDGET_WARNING_RATIO` | Desaparece | Server informa de la presión sobre el presupuesto del historial. Sus umbrales siguen `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` y `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`. |
| `WATERLINE_RUN_DIAGNOSTICS_CONDITION_WAIT_SLA_SECONDS` | Desaparece | Fijado en 300 segundos en la interfaz. |
| `WATERLINE_CAPACITY_EVIDENCE_TENANT` | Desaparece | El endpoint de evidencia de capacidad se eliminó. |
| `WATERLINE_CAPACITY_PLAN_VERSION` | Desaparece | El endpoint de evidencia de capacidad se eliminó. |
| `WATERLINE_WORKFLOW_STORAGE_CONNECTION` | Desaparece | Conexión de la base de datos de workflows del modo integrado. Server usa sus propios ajustes de base de datos. |
| `WATERLINE_WORKFLOW_DB_CONNECTION`, `WATERLINE_WORKFLOW_DB_DRIVER`, `WATERLINE_WORKFLOW_DB_HOST`, `WATERLINE_WORKFLOW_DB_PORT`, `WATERLINE_WORKFLOW_DB_DATABASE`, `WATERLINE_WORKFLOW_DB_USERNAME`, `WATERLINE_WORKFLOW_DB_PASSWORD`, `WATERLINE_WORKFLOW_DB_SOCKET` (8 ajustes) | Desaparece | Conexión de la base de datos de workflows del modo integrado, como la anterior. Sus alias `DW_WATERLINE_DB_*` y `DW_WV_WATERLINE_DB_*` también desaparecen; quítalos del entorno de Server. |
| `WATERLINE_IMAGE`, `WATERLINE_PORT`, `WATERLINE_APP_URL` | Desaparece | Entradas del archivo Compose para la imagen. La interfaz viene con la imagen y el puerto de Server. |
| `WATERLINE_VERSION` | Desaparece | Argumento de compilación de la imagen. La versión de Server identifica la interfaz. |

Las demás entradas de la imagen también desaparecen:

- `APP_URL`, `APP_KEY` y los demás ajustes de Laravel (`APP_*`, `CACHE_*`,
  `LOG_*`, `SESSION_*`).
- `DATABASE_URL`, `DB_CONNECTION` y `DB_*` de la base de datos propia de
  Waterline, y el volumen `/data`. No los confundas con los ajustes `DB_*`
  propios de Server, que se mantienen.
- `PORT`. La interfaz escucha en el puerto de Server.
- `DURABLE_WORKFLOW_SERVER_ENDPOINT`, `DURABLE_WORKFLOW_SERVER_TOKEN` y
  `DURABLE_WORKFLOW_NAMESPACE` del archivo Compose.
- Claves de configuración sin variable de entorno: `middleware`,
  `api_middleware`, `authorization.gates.*`, `observability.workflow_types`,
  `source_context.additional_roots` y `capacity_evidence.*`.

Ajustes nuevos de Server sin equivalente en la imagen:

| Ajuste | Valor predeterminado | Significado |
| --- | --- | --- |
| `DW_WATERLINE_ENABLED` | `false` | Sirve la interfaz. |
| `DW_WATERLINE_COOKIE_SECURE` | `true` | Marca la cookie de sesión como `Secure`. Define `false` solo para HTTP sin cifrar en una máquina de desarrollo. |
| `DW_WATERLINE_SESSION_TTL_SECONDS` | `28800` | Duración absoluta de una sesión, de 300 a 86400 segundos. |
| `DW_WATERLINE_SESSION_IDLE_SECONDS` | `1800` | Tiempo que una sesión puede pasar sin uso, desde 60 segundos hasta su duración absoluta. |
| `DW_VIEWER_TOKEN` | sin definir | Un token de solo lectura para quienes solo consultan. Debe ser distinto de todos los demás tokens. |

### Colores del distintivo de entorno {#environment-badge-colors}

La imagen aceptaba valores hexadecimales y mostraba en gris neutro cualquier
valor que no reconociera. Server solo acepta estos nombres y se niega a arrancar
cuando la interfaz está activada y el color es otro. Eso incluye un valor
hexadecimal que haya quedado en `WATERLINE_ENV_COLOR`, que Server sigue leyendo.
Conviértelo:

| Valor de la imagen | Valor de Server |
| --- | --- |
| `#0d6efd` o `#2563eb` | `blue` |
| `#198754` o `#28a745` | `green` |
| `#6f42c1` o `#7746ec` | `purple` |
| `#dc3545` | `red` |
| `#fd7e14` | `orange` |
| `#ffc107` | `yellow` |
| Cualquier otro valor | `neutral` (el predeterminado) |

Un color también necesita un nombre: Server rechaza `DW_WATERLINE_ENV_COLOR` sin
`DW_WATERLINE_ENV_NAME`.

## Qué se eliminó {#what-was-dropped}

Estas capacidades de la imagen no están en la interfaz incorporada:

| Capacidad | Motivo |
| --- | --- |
| Idiomas de interfaz distintos del inglés | La interfaz incorporada solo está en inglés. |
| Fragmentos de código fuente de excepciones | Leían código fuente PHP del host Laravel integrado. Server no tiene código fuente de la aplicación. |
| Excepciones y registros de Workflow 1 serializados en PHP | Solo tablas integradas de Workflow 1. La imagen siempre los mostraba vacíos. |
| Contexto de aplicación y enlaces a entidades por tipo de workflow | Solo se configuraban en la configuración PHP del host, sin variable de entorno. Los atributos de búsqueda siguen visibles en la página de la ejecución. |
| Grupos de clasificación de workflows con nombre | Procedían de la configuración PHP del host. Filtra por el tipo exacto de workflow en su lugar. |
| Filtros integrados de "etiquetas" y "metadatos indexados" | Solo en modo integrado. Filtra con atributos de búsqueda en el lenguaje de consulta de Server. |
| Panel de rechazos por ámbito de namespace | Solo tenía sentido para una lista de namespaces permitidos por aplicación en modo integrado. Server rechaza un namespace incorrecto en cada petición. |
| Vista de todo el clúster entre namespaces | Las lecturas de Server son por namespace. Cambia de namespace en la interfaz. |
| Endpoint de evidencia de capacidad del namespace | Ninguna página lo usaba. Server sigue publicando la evidencia en `GET /api/system/operator-metrics`. |
| Banners de backend, modo de mantenimiento y recursos desactualizados | Hay un solo backend y ningún token de despliegue, el modo de mantenimiento de Laravel no aplica y los recursos están incorporados en el binario. En su lugar se muestra el rol de la sesión. |
| Vistas guardadas y preferencias en el servidor | No hay base de datos de Waterline. Se guardan en el navegador. |
| La API JSON propia de Waterline (`/waterline/api/*`) | Consulta [scripts y consumidores de la API](#scripts-and-api-consumers). |
| Escritura de entradas de señal cifradas | La imagen cifraba la entrada con el SDK PHP. El navegador muestra las cargas útiles protegidas como protegidas, pero no puede escribir entradas cifradas. |

Hasta que una versión posterior de Server añada vistas previas JSON, la página
de la ejecución y el catálogo de servicios no pueden mostrar el resultado de una
actividad o de una llamada a un servicio guardado como carga útil codificada. Lo
indican en lugar de mostrar el valor.

## Scripts y consumidores de la API {#scripts-and-api-consumers}

La API JSON propia de la imagen bajo `/waterline/api/*`
no forma parte de la interfaz incorporada. En Server, `{path}/api/*` es la
propia API de Server, autenticada por la sesión del navegador y protegida por el
token CSRF. Responde con las estructuras de respuesta de Server, no con las de
Waterline. Rechaza la cabecera `Authorization`.

Dirige en su lugar los scripts, paneles y agentes a `/api/*` de Server con un
token bearer. [Waterline y la API de Server](./waterline-operator-api.md) enumera la
ruta que hay detrás de cada página y cada acción. Las sondas
de salud pasan de `/up` de la imagen a `/api/health` y `/api/ready` de Server.

## Guías relacionadas {#related-guides}

- [Supervisión](./monitoring.md) describe las vistas de Waterline y la interfaz
  incorporada.
- [Server](./polyglot/server.md) explica cómo ejecutar Server.
- [Compatibilidad](./compatibility.md) enumera las versiones de Waterline
  admitidas.
