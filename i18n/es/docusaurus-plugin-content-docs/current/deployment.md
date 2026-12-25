---
title: Ejecutar el Server en producción
description: Instala el Server para producción en una máquina, en varias o en Kubernetes, con tokens, HTTPS, copias de seguridad y actualizaciones.
tags:
  - deployment
  - operations
  - kubernetes
  - docker
keywords:
  - producción
  - docker compose
  - helm
  - copia de seguridad
  - actualización
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Ejecutar el Server en producción {#self-hosting-deployments}

El Server es un programa y una base de datos. No necesita planificador, cola ni
Redis, y crea sus tablas en el primer arranque. Tus workers son programas aparte
que se conectan a él.

Elige dónde se ejecuta:

| Tienes | Usa |
| --- | --- |
| Una máquina | [Docker Compose](#single-node-production) con MySQL. Lo habitual para empezar |
| Kubernetes | [El chart de Helm](#helm-chart-for-kubernetes) con tu propia base de datos |
| Varias máquinas, porque la API debe seguir en marcha cuando una se detiene | [Varios Servers](#small-clustered-deployments) detrás de un balanceador de carga |

Para probar el Server en tu propia máquina, la [página del
Server](./polyglot/server.md) tiene comandos más cortos.

## Elegir una base de datos {#database}

| Base de datos | Versiones que probamos | Adecuada para |
| --- | --- | --- |
| SQLite | incorporada | Un solo Server, para hacer pruebas |
| PostgreSQL | 17 y 18 | Producción |
| MySQL | 8.0 y 8.4 | Producción |
| MariaDB | 10.11 | Cuando ya la usas. Pruébala antes con tu carga |

Elige una versión que su proveedor todavía mantenga. No probamos TiDB, Vitess,
PlanetScale ni otras bases de datos distribuidas.

## Una máquina {#single-node-production}

1. Descarga el archivo de Compose:

   ```bash
   curl -fsSLO %%artifact.serverComposeUrl%%
   ```

2. Guarda tus ajustes como `durable-workflow.prod.env`, fuera del control de
   versiones. Sustituye cada valor que empieza por `replace`, por ejemplo por la
   salida de `openssl rand -hex 32`:

   ```env
   %%artifact.serverImageEnv%%

   DB_DATABASE=durable_workflow
   DB_USERNAME=workflow
   DB_PASSWORD=replace-with-random-password
   DB_ROOT_PASSWORD=replace-with-random-root-password

   DW_AUTH_TOKEN=replace-with-random-shared-token
   DW_WORKER_TOKEN=replace-with-worker-token
   DW_OPERATOR_TOKEN=replace-with-operator-token
   DW_ADMIN_TOKEN=replace-with-admin-token
   ```

3. Arráncalo:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml up -d --wait
   ```

4. Comprueba que responde:

   ```bash
   curl http://localhost:8080/api/ready
   ```

El Server solo escucha en `127.0.0.1:8080`, y a MySQL no se puede llegar desde
fuera. Antes de que otras personas lo usen, haz lo que indican las dos secciones
siguientes.

## Tokens y HTTPS {#security}

- **Pon un proxy inverso con HTTPS delante del Server.** El Server no ofrece
  HTTPS por sí mismo. Da al proxy tiempo suficiente para las [peticiones
  largas](#worker-long-poll-timeout-budgets) de los workers.
- **Da a cada programa solo el token que necesita:**

  | Token | Para |
  | --- | --- |
  | `DW_WORKER_TOKEN` | Los workers |
  | `DW_OPERATOR_TOKEN` | Tu aplicación, `dw` y las personas que inician workflows, les envían señales o los cancelan |
  | `DW_ADMIN_TOKEN` | Los namespaces y los ajustes |
  | `DW_AUTH_TOKEN` | Nadie. Puede hacer todo lo que puede un token de administración. Mantenlo en secreto |

- **Cifra la conexión con la base de datos** si está en otra máquina; consulta
  [TLS de base de datos](./polyglot/server-config-reference.md#database-tls).
- **Los argumentos, los resultados y los mensajes de error se guardan tal
  cual.** Si contienen datos personales, [cífralos en el
  SDK](./polyglot/payload-protection.md) y define cuánto tiempo se
  [conservan](./retention.md) los workflows terminados. Los ID de workflow y los
  atributos de búsqueda nunca se cifran.

## Copias de seguridad {#backups}

Haz copia de dos cosas a la vez, antes de cada actualización y de forma
periódica:

- **La base de datos.** Contiene todos los workflows.
- **El volumen `server_storage`,** montado en `/app/storage`. Contiene los
  [valores grandes](./features/external-payload-storage.md), si los guardas
  fuera de la base de datos.

Guarda con la copia el archivo de ajustes y la versión de la imagen. El
[procedimiento de copia y
restauración](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md)
contiene todos los pasos. Prueba la restauración una vez antes de necesitarla.

## Actualizar el Server {#upgrading}

Lee las [notas de versión](https://github.com/durable-workflow/server/releases)
de todas las versiones entre la tuya y la nueva. Indican si cambia el esquema de
la base de datos.
El Server 3.77.1 también necesita
[workers nuevos](./compatibility.md#runtime-protocol-compatibility).
Después del Server 3.79.0,
[actualiza también los workers](./compatibility.md#after-server-3-79).

**El esquema no cambia:** haz una copia de seguridad, cambia `DW_SERVER_IMAGE`
en los ajustes y ejecuta:

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

Si tienes varios Servers, [sustitúyelos uno tras
otro](./polyglot/worker-build-id-rollout.md#replace-servers).

**El esquema cambia:** todos los Servers tienen que detenerse.

1. Detén el Server y deja la base de datos en marcha:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```

2. Haz una copia de seguridad. Es la única forma de volver atrás, porque un
   Server anterior rechaza el esquema nuevo.
3. Cambia `DW_SERVER_IMAGE` en los ajustes y arranca el Server como antes.
   Él mismo actualiza el esquema.

Puedes saltarte versiones si no hay ninguna ejecución abierta. Solo una versión anterior a 3.59.0 necesita primero
[un paso con Server 3.75.1](https://github.com/durable-workflow/server/blob/main/docs/upgrading.md#from-358-or-older).

## Workflows que esperan durante meses {#long-waits}

Si tus workflows esperan semanas o meses, busca ejecuciones antiguas antes de
actualizar el Server o un SDK a una nueva versión menor.

**Una ejecución abierta continúa tras actualizar a la siguiente versión menor,**
por ejemplo de 3.77 a 3.78, con todos los SDK. Una ejecución que empezó dos
versiones menores antes puede detenerse con un error. Las versiones de parche, como
de 3.77.1 a 3.77.2, no cuentan.

Busca, por tanto, las ejecuciones que empezaron antes de tu última actualización a
una versión menor. Pon la hora de esa actualización y hazlo en cada namespace:

```bash
dw workflow:list --status=running --query='StartTime < "2026-12-24T18:00:00Z"'
```

Si la lista está vacía, actualiza. Si no, tienes dos opciones:

- **Espera con la actualización** hasta que esas ejecuciones hayan terminado.
- **Haz que continúen como nuevas.** La nueva ejecución tiene un historial limpio de
  la versión que usas ahora, así que también continúa tras la siguiente actualización.

Para la segunda opción, el workflow tiene que estar preparado. Haz que espere su
fecha o una señal, lo que llegue primero, y que
[continúe como nuevo](./features/continue-as-new.md) cuando llegue la señal. Pasa la
fecha como argumento, no el número de días. Después envía la señal a las ejecuciones
de la lista:

```bash
dw batch:signal renew --manifest=renew.jsonl \
  --query='StartTime < "2026-12-24T18:00:00Z"'
```

Ejecuta otra vez el primer comando. Si aún muestra ejecuciones, repite la señal con un
nuevo archivo de manifiesto. Cuando la lista esté vacía, puedes actualizar.

### Si una ejecución se detiene tras una actualización {#stopped-after-upgrade}

La ejecución sigue abierta, y encuentras el error en el log del worker y en
[Waterline](./monitoring.md#built-in-waterline). El worker compara cada paso con el
historial, así que se detiene en vez de tomar otro camino. Vuelve a la versión del SDK
que usabas antes, y la ejecución continúa donde estaba. Esto funciona mientras el
Server acepte esa versión.

## Kubernetes {#helm-chart-for-kubernetes}

Necesitas una base de datos fuera del chart y dos Secrets: uno con `DB_USERNAME`
y `DB_PASSWORD`, y otro con los [tokens](#security).

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

El [README del
chart](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow)
tiene un `my-values.yaml` completo. Conviene saber:

- El chart %%artifact.helmChartVersion%% instala el Server
  %%artifact.helmChartAppVersion%%. Cada uno tiene su propio número de versión.
- De forma predeterminada se ejecuta un solo Server. Para tener más, el chart
  pide un volumen que puedan usar varios pods, `ReadWriteMany`.
- Antes de actualizar, lee las [notas de
  actualización](%%artifact.helmChartUpgradeUrl%%) de todas las versiones
  intermedias del chart. Cuando cambie el esquema, escala el Server a cero, haz
  una copia de seguridad y actualiza con `native.schemaUpgrade.enabled=true`.

### Tus workers en Kubernetes {#sdk-workers-on-kubernetes}

Un worker es un Deployment normal con tu propia imagen. Crea primero el Secret:

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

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

Go, PHP y Python leen [estas variables](./polyglot/sdk-environment.md) por sí
mismos. En Rust y TypeScript, las lee tu programa. Un worker no tiene puerto
HTTP, así que tampoco tiene comprobación de estado. Para ver si funciona,
ejecuta `dw task-queue:describe orders`.

### Detener un worker sin perder trabajo {#sdk-worker-pod-shutdown}

Docker y Kubernetes envían SIGTERM, esperan y después fuerzan el cierre del
contenedor. Al recibir la señal, el worker deja de pedir tareas nuevas y termina las
que están en curso, con sus actividades locales. Una tarea que ya estaba en camino no se
pierde: este worker todavía la hace, o la recibe otro.

| SDK | Qué haces tú | Tiempo para terminar, por defecto |
| --- | --- | --- |
| Go | Pasa a `Run` un contexto de `signal.NotifyContext(ctx, syscall.SIGTERM)` | 20 segundos |
| PHP | Nada. La extensión `pcntl` debe estar instalada | Hasta que termina la actividad |
| Python | Nada, `await worker.run()` se encarga | 30 segundos |
| Rust | `worker.run_until(stop_signal())` | 25 segundos |
| TypeScript | Pasa a `run({ signal })` un `AbortSignal` que se active con SIGTERM | 25 segundos |

- **Dale al contenedor más tiempo que al worker.** Docker lo cierra a los 10
  segundos y Kubernetes a los 30. Define `stop_grace_period` en tu archivo de
  Compose, o `terminationGracePeriodSeconds` como en el ejemplo anterior.
- Arranca tu programa directamente, no a través de un shell; si no, nunca recibe
  la señal: `ENTRYPOINT ["python", "worker.py"]`.
- Una actividad que tarda más que ese tiempo se interrumpe y
  [vuelve a ejecutarse](./defining-workflows/activities.md#options).

### Escalar los workers a cero {#sdk-workers-from-zero}

KEDA puede arrancar workers cuando llegan tareas. Define `DW_METRICS_TOKEN` en
el Server, deja que Prometheus lea `/metrics?namespace=default` y escala con
esta consulta:

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

Los [archivos de
ejemplo](https://github.com/durable-workflow/server/tree/main/k8s/helm/examples/autoscaling)
lo contienen todo.

## Varios Servers {#small-clustered-deployments}

Con más Servers, la API sigue en marcha cuando uno se detiene. Un workflow
concreto no va más rápido por ello, y las
[programaciones](./features/schedules.md#pass-size-and-bursts) tampoco se
inician antes.

| Todos los Servers necesitan | Si no |
| --- | --- |
| La misma base de datos PostgreSQL o MySQL. SQLite solo sirve para un Server | No pueden repartirse el trabajo |
| El mismo volumen en `/app/storage` | Uno no puede leer los valores grandes que guardó otro |
| Los mismos tokens y la misma `DW_SERVER_KEY` | Un token funciona en un Server y falla en otro |
| Cada uno su propio `DW_SERVER_ID`, que por defecto es el nombre del host | No puedes ver cuál respondió |
| Un balanceador de carga que consulte `GET /api/ready` | Llegan peticiones a un Server que ha perdido su base de datos |
| Cuatro [conexiones a la base de datos](#sql-connection-budgets) cada uno | Algunos no pueden conectarse |

El balanceador de carga puede enviar cada petición a cualquier Server. Crea el
esquema antes de arrancar el primero: ejecuta la imagen una vez con el comando
`schema-bootstrap`.

**Comprueba el volumen,** porque `dw storage:test` solo prueba el Server que
responde:

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

Estos límites se aplican a cada Server, así que el total crece con el número de
Servers: `DW_WORKER_LONG_POLL_MAX_CONCURRENT`,
`DW_QUERY_TASK_POLL_MAX_CONCURRENT` y `DW_AUTH_FAILURE_LIMIT`. Define
`DW_TRUSTED_PROXIES` con tu balanceador de carga; si no, todos los clientes
comparten un solo contador de inicios de sesión fallidos.

Probamos esto con dos y tres Servers. Durante una conmutación por error de la
propia base de datos, `/api/ready` falla y los clientes reciben errores hasta
que vuelve. **No hemos publicado una prueba completa de conmutación por error,**
así que ensaya la tuya antes de depender de ella. Una instalación no puede
ejecutarse en varias regiones a la vez. Si tus planes van más allá,
[Soporte](./support.md) puede ayudarte.

## Límites de tiempo de los proxies {#worker-long-poll-timeout-budgets}

Cuando no hay nada que hacer, la petición de trabajo de un worker permanece
abierta hasta 60 segundos. Si un proxy, un balanceador de carga o un firewall la
cierra antes, aparecen errores 502 y 504 en el registro del worker y las tareas
empiezan más tarde.

**Permite al menos 75 segundos sin datos** en cada salto. En Nginx:

```nginx
proxy_read_timeout 75s;
```

## Conexiones a la base de datos {#sql-connection-budgets}

Cada Server abre como máximo cuatro. Mientras sustituyes los Servers uno tras
otro, hay uno más en marcha. Las copias de seguridad y otras herramientas
también necesitan algunas. Los workers y los clientes no se conectan a la base
de datos.

Entre el Server y PostgreSQL, un gestor de conexiones como PgBouncer puede
romper las transacciones y las sentencias preparadas. Conéctate directamente, o
prueba antes tu gestor y su modo.

## Comprobaciones de estado {#readiness-contract}

| Dirección | Para qué sirve |
| --- | --- |
| `GET /api/ready` | Para balanceadores de carga y para esperar a un Server nuevo. Responde 200 cuando la base de datos se puede leer y su esquema es el correcto |
| `GET /api/health` | Para un vistazo rápido. Falla cuando no hay base de datos, así que no reinicies el Server por ello |

Ninguna necesita token. Para métricas y alertas, consulta
[Supervisión](./monitoring.md).
