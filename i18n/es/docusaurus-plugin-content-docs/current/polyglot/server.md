---
sidebar_position: 2
title: Instalar el Server
description: Arranca el Durable Workflow Server con SQLite, PostgreSQL o MySQL, define sus tokens y namespaces, activa su página web y resuelve problemas al arrancar.
tags:
  - server
  - docker
keywords:
  - durable workflow server
  - docker
  - postgresql
  - mysql
---

# Instalar el Server {#server}

El Server guarda el estado de tus workflows y reparte el trabajo entre tus
workers. Es un solo programa, se publica como imagen de contenedor y lo guarda
todo en una única base de datos.

Si todavía no has ejecutado ningún workflow, empieza por el [Inicio
rápido](/docs/quickstart/). Para producción, lee [Ejecutar el Server en
producción](../deployment.md).

## Arrancarlo {#quick-start}

| Quieres | Usa |
| --- | --- |
| probarlo en tu máquina | [SQLite](#published-image--sqlite) |
| un Server con PostgreSQL | [PostgreSQL](#published-image-postgresql) |
| un Server con MySQL | [MySQL](#published-image-mysql) o el [archivo de Compose](#published-image--compose) |

En estos ejemplos el token es `dev-token`, y solo se puede acceder al Server
desde tu propia máquina, en `http://localhost:8080`.

### Con SQLite {#published-image--sqlite}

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

La base de datos es un archivo del volumen, así que se conserva aunque cambies
el contenedor.

### Con PostgreSQL {#published-image-postgresql}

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

Esto también funciona con PostgreSQL 18. Su imagen guarda los datos en otro
lugar, así que usa para ella `-v durable-workflow-db:/var/lib/postgresql`. Si
quieres usar una base de datos que ya tienes, omite el segundo comando y pon tus
valores en las variables `DB_`.

### Con MySQL {#published-image-mysql}

Usa los comandos de PostgreSQL, pero con esta base de datos y con
`DB_CONNECTION=mysql` para el Server. Si antes has probado PostgreSQL,
[elimínalo](#clean-up) primero, porque ambos usan los mismos nombres:

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

El último ajuste es necesario porque el Server crea triggers en su base de
datos. En un MySQL gestionado, define `log_bin_trust_function_creators` en su
grupo de parámetros.

### Con Compose {#published-image--compose}

Esto arranca el Server con MySQL:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

### Eliminarlo {#clean-up}

Esto elimina el Server y la base de datos de estos ejemplos, con todos los
datos:

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

## Ajustes {#configuration}

Todos los ajustes son variables de entorno. Estos son los que necesita la
mayoría de las instalaciones:

| Ajuste | Significado |
| --- | --- |
| `DW_AUTH_TOKEN` | Obligatorio. El token que puede hacerlo todo, hasta que definas [tokens para cada rol](#authentication) |
| `DB_CONNECTION` | `sqlite`, `mysql`, `mariadb` o `pgsql` |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | Tu base de datos |
| `DW_WATERLINE_ENABLED` | `true` activa la [página web](#operator-ui-waterline) |
| `DW_HISTORY_RETENTION_DAYS` | Cuánto tiempo conservan los namespaces nuevos los workflows terminados; 30 días si no lo defines |

La [referencia de configuración](./server-config-reference.md) los contiene
todos.

## Tokens {#authentication}

Cada cliente y cada worker envía un token como `Authorization: Bearer <token>`.
`dw` y los SDK de Go, PHP y Python lo toman de `DURABLE_WORKFLOW_AUTH_TOKEN`, y
sus workers miran primero en `DURABLE_WORKFLOW_WORKER_TOKEN`. En Rust y
TypeScript, tu programa pasa el token.

Solo con `DW_AUTH_TOKEN`, cualquiera puede hacerlo todo. Antes de que otras
personas usen el Server, da a cada programa [solo el token que
necesita](../deployment.md#security):

```bash
DW_WORKER_TOKEN=worker-secret      # run tasks
DW_OPERATOR_TOKEN=operator-secret  # start, signal and cancel workflows
DW_ADMIN_TOKEN=admin-secret        # namespaces and settings
```

En cuanto defines uno de ellos, `DW_AUTH_TOKEN` ya no sirve para ejecutar
workers.

## Namespaces {#namespaces}

Un namespace separa los workflows de un equipo o de una aplicación de todos los
demás. El Server crea `default`, y todo lo usa mientras no indiques otra cosa.
Para tener otro:

```bash
dw namespace:create production --description="Production workflows" --retention=90
export DURABLE_WORKFLOW_NAMESPACE=production
```

Créalo antes de que un worker o un cliente lo use; si no, el Server responde
`namespace_not_found`. Los detalles están en [Namespaces y
tokens](./namespace-auth-workers.md).

## La página web {#operator-ui-waterline}

Waterline es la página web del Server. Muestra la lista de tus workflows y cada
paso de una ejecución. Actívala al arrancar el Server:

```dotenv
DW_WATERLINE_ENABLED=true
```

Después abre `/waterline/` en la dirección del Server e inicia sesión con uno de
sus tokens.

En tu propia máquina sin HTTPS, define también
`DW_WATERLINE_COOKIE_SECURE=false`; si no, algunos navegadores olvidan la sesión
al instante. La página está entonces en `http://localhost:8080/waterline/`. En
[Supervisión](../monitoring.md#built-in-waterline) hay más ajustes.

## Si algo no funciona {#troubleshooting}

Mira primero el registro del Server, por ejemplo con
`docker logs durable-workflow-server`.

| Problema | Motivo |
| --- | --- |
| El Server se detiene en el primer arranque con `native_child_checkpoint_trigger_privilege_required` | MySQL necesita [un ajuste más](#published-image-mysql) |
| Se detiene con `native_schema_upgrade_required` | La base de datos es de una versión anterior. [Actualiza el esquema](../deployment.md#upgrading) |
| Se detiene porque no reconoce la base de datos | La base de datos es de Server 2.x o pertenece a otra cosa. Consulta [Trasladar cargas entre runtimes](./runtime-migration.md#php-server-2) |
| Todas las peticiones reciben un 401 | Falta el token o no es el del Server |
| Un worker recibe un 403 | Usa `DW_AUTH_TOKEN` aunque has definido alguno de los [tokens para cada rol](#authentication) |
| Un workflow no empieza a ejecutarse | Ningún worker escucha en su cola de tareas. Compara la cola de `dw workflow:list` con `dw worker:list` |
| Los workers informan de vez en cuando de un 502 o un 504 | Un [proxy](../deployment.md#worker-long-poll-timeout-budgets) cierra sus peticiones demasiado pronto |
