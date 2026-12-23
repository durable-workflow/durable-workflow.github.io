---
sidebar_position: 13.5
title: Lista de comprobación para varios nodos
description: Qué comprobar antes de ejecutar más de un nodo de Durable Workflow Server, incluidos el volumen de payloads compartido, el rendimiento de las programaciones y los límites por nodo.
tags:
  - server
  - deployment
  - operations
---

# Lista de comprobación para varios nodos {#multi-node-checklist}

Lee esta página antes de ejecutar un segundo nodo del Server. Con más nodos, la
API sigue disponible cuando uno se detiene. Los nodos adicionales no inician las
programaciones más rápido, y necesitas un único volumen de payloads al que
todos los nodos puedan acceder.

Si un nodo cubre tus necesidades, quédate con la
[configuración de un solo nodo](./deployment.md#single-node-production).

## Antes de añadir un nodo {#before-you-add-a-node}

| Comprobación | Si la omites | Referencia |
| --- | --- | --- |
| Todos los nodos usan una misma base de datos MySQL o PostgreSQL externa. | SQLite solo sirve a un nodo. | [Clústeres pequeños](./deployment.md#small-clustered-deployments) |
| Todos los nodos montan el mismo volumen en `/app/storage`. | Un nodo no puede leer los payloads externos que almacenó otro nodo. | [Comprobar el volumen](#check-the-payload-volume) |
| Todos los nodos tienen los mismos `DW_AUTH_TOKEN`, tokens por rol y `DW_SERVER_KEY`. | Un token funciona en un nodo y falla en otro. Con claves de servidor distintas, un nodo rechaza el token de página que otro nodo entregó para una lista de programaciones. | [Tokens](./polyglot/server-config-reference.md#authentication), [clave de servidor](./polyglot/server-config-reference.md#server-identity-and-mode) |
| Cada nodo tiene su propio `DW_SERVER_ID`. El valor predeterminado es el nombre del host. | No puedes saber qué nodo respondió. | [Configuración del Server](./polyglot/server-config-reference.md#server-identity-and-mode) |
| La base de datos permite cuatro conexiones por nodo, incluidos los nodos que se solapan durante una actualización. | Los nodos no logran conectarse durante una actualización. | [Presupuestos de conexiones](./deployment.md#sql-connection-budgets) |
| El balanceador de carga comprueba `GET /api/ready` y permite long polls. No necesita sesiones persistentes. | El tráfico llega a un nodo que ha perdido su base de datos, o se cortan los sondeos en espera. | [Timeouts de sondeo](./deployment.md#worker-long-poll-timeout-budgets) |
| Tienes un plan para las versiones que cambian el esquema de la base de datos. | Esas actualizaciones detienen todos los nodos, así que tener más nodos no evita la interrupción. | [Actualizaciones graduales](./rolling-upgrades.md) |

## Comprobar el volumen de payloads {#check-the-payload-volume}

El Server almacena los
[payloads externos](./features/external-payload-storage.md) como archivos, y
`local` es su único driver de almacenamiento. Los workers pueden llegar a
cualquier nodo a través del balanceador de carga, así que todos los nodos deben
ver los mismos archivos. Si tu plataforma no puede compartir un volumen entre
nodos, ejecuta un solo nodo.

`dw storage:test` no comprueba esto. Solo prueba el nodo que responde, así que
tiene éxito en todos los nodos incluso cuando cada uno tiene su propio volumen.
Escribe un archivo en un nodo y búscalo en cada uno de los demás:

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

Si el segundo comando indica que el archivo no existe, los nodos no comparten
un volumen. Si la política de almacenamiento de un namespace indica otro
directorio con `--uri`, comprueba también ese directorio.

Sin un volumen compartido, un payload que almacenó un nodo no se puede
recuperar a través de otro. El otro nodo responde `404` con
`external_payload_not_found`, o `409` con
`external_payload_storage_binding_unavailable`.

En Kubernetes, el [chart Helm](./deployment.md#helm-chart-for-kubernetes) se
niega a ejecutar más de una réplica hasta que definas
`native.storage.existingClaim`. El claim debe permitir el acceso
`ReadWriteMany`.

## Qué no se acelera al añadir nodos {#what-more-nodes-dont-speed-up}

**Programaciones.** Todos los nodos buscan programaciones vencidas, pero solo
un nodo a la vez puede iniciarlas. En nuestra prueba con Server 3.73.0 y
PostgreSQL 17, un nodo inició unas 90 programaciones por segundo y tres nodos
juntos iniciaron unas 54. Cada programación siguió iniciándose una vez por
ocurrencia. Si muchas programaciones vencen en el mismo momento, reparte sus
horas. Consulta
[Tamaño de pasada y ráfagas](./features/schedules.md#pass-size-and-bursts).

**Temporizadores.** Cada nodo gestiona los temporizadores y las programaciones
en el mismo bucle. Mientras un nodo procesa muchas programaciones vencidas, los
temporizadores que activaría esperan.

**Despertar a un worker.** Un worker que sondea el nodo al que llega trabajo
nuevo lo recibe de inmediato. En cualquier otro nodo, el sondeo encuentra el
trabajo en su siguiente lectura de la base de datos, normalmente en menos de
250 ms.

## Qué cuenta cada nodo por su cuenta {#what-each-node-counts-for-itself}

Estos límites no se comparten, así que el total del clúster crece con el número
de nodos:

- **Sondeos en espera.** `DW_WORKER_LONG_POLL_MAX_CONCURRENT` y
  `DW_QUERY_TASK_POLL_MAX_CONCURRENT` limitan un nodo.
- **Autenticaciones fallidas.** Cada nodo cuenta los fallos de una dirección de
  cliente y responde `429` después de 30 en un minuto. `DW_AUTH_FAILURE_LIMIT`
  cambia ese número. Detrás de un balanceador de carga, define
  `DW_TRUSTED_PROXIES` con su dirección. De lo contrario, todos los clientes
  comparten un mismo recuento, porque el nodo solo ve el balanceador de carga.

## Qué comparte todo el Server {#what-the-whole-server-shares}

Un ID de workflow pertenece a un solo namespace en todo el Server, sin importar
cuántos nodos ejecutes. Si otro namespace ya usa el ID, el inicio se rechaza
con `workflow_id_reserved_in_namespace`. Si varios equipos comparten un Server,
da prefijos distintos a sus ID. Consulta
[Elegir un ID aportado por quien llama](./defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id).

## Véase también {#see-also}

- [Clústeres pequeños](./deployment.md#small-clustered-deployments)
- [Descubrir qué admite un Server](./polyglot/discover-server-support.md)
- [Supervisión](./monitoring.md)
