---
title: Retención y archivo
description: Cómo depura el Durable Workflow Server el historial de los runs cerrados según la retención del namespace, cómo proteger runs archivándolos y cómo exportar historiales completos antes de que se depuren.
tags:
  - retention
  - history
  - operations
keywords:
  - retención del historial
  - depuración de workflows
  - archivar runs de workflow
  - exportación del historial
  - pasada de retención
---

# Retención y archivo {#retention-and-archive}

El Server conserva el historial de cada run en su base de datos hasta que la
política de retención del namespace lo depura. Tres herramientas deciden cuánto
tiempo vive el historial:

1. **La retención** depura los detalles de los runs cerrados más antiguos que
   el período de retención del namespace.
2. **El archivo** marca los runs cerrados que la retención no debe depurar
   nunca.
3. **La exportación** copia el historial de un run fuera del Server, para
   tener un registro que sobreviva a la base de datos.

## Qué depura el Server {#what-the-server-prunes}

Cada namespace tiene un modo de retención:

| Modo | Efecto |
| --- | --- |
| `bounded`, con `retention_days` de 1 a 365 | Los runs cerrados anteriores a la fecha límite pueden depurarse. Los namespaces nuevos usan `DW_HISTORY_RETENTION_DAYS`, 30 de forma predeterminada. |
| `forever` | La retención no depura nada en el namespace. |

La pasada de mantenimiento del Server depura los runs aptos cada minuto,
empezando por los más antiguos, hasta 1.000 runs por namespace y minuto. Un
run cerrado exactamente en la fecha límite todavía no es apto. La pasada se
detiene mientras el Server rechaza trabajo nuevo por presión de
almacenamiento.

La depuración elimina los detalles de un run en una sola transacción: sus
eventos de historial, tareas, ejecuciones e intentos de actividad, comandos,
actualizaciones, señales, mensajes, temporizadores, memos, atributos de
búsqueda, vínculos, fallos y el resumen del run. Conserva las filas del run y
de la instancia, marcadas con `details_pruned_at`, con el estado terminal del
run y su entrada y su salida raíz. Una vez eliminado el resumen, el run deja de
aparecer en las listas de workflows. El Server también libera las referencias
de [payloads externos](./features/external-payload-storage.md#replay-retention-and-cleanup)
del run, y borra un objeto en cuanto nada más lo contiene.

Una pasada omite un run e indica el motivo:

| Motivo | Significado |
| --- | --- |
| `namespace_retention_forever` | El namespace conserva el historial para siempre. |
| `run_not_terminal` | El run sigue abierto. |
| `run_archived` | El run está archivado. |
| `detached_activity_still_open` | Una actividad abandonada del run sigue en ejecución. |
| `external_payload_cleanup_unavailable`, `external_payload_storage_binding_unavailable` | El Server no puede resolver una de las referencias a payloads externos del run. |
| `run_not_found` | No existe ese run en el namespace. |

## Cambiar la retención {#change-retention}

```bash
dw namespace:update orders-prod --retention=90
```

El cambio se aplica de inmediato, **también a los runs que ya se han cerrado**.
Si acortas el plazo, los runs más antiguos pueden desaparecer un minuto después.
Si lo amplías, los runs eliminados no vuelven.

Para conservarlo todo, usa `--retention-mode=forever` en lugar de `--retention=7` en el plan siguiente.

### Ver primero el efecto {#preview-and-apply-a-retention-change}

Pide un plan antes de acortar el plazo. No cambia nada:

```bash
dw namespace:retention-plan orders-prod --retention=7 --json > plan.json
```

| En la respuesta | Significado |
| --- | --- |
| `retroactive` | `true` cuando el plazo nuevo es más corto, de modo que pueden eliminarse runs que ya se han cerrado |
| `changes.newly_eligible` | Cuántos son, con hasta cinco ejemplos |
| `exclusions` | Lo que se conserva de todos modos, por ejemplo los runs archivados y los abiertos |
| `policy_revision`, `plan_revision` | Los necesitas para el paso siguiente |

Un recuento con `complete: false` es un mínimo, porque el Server dejó de contar.

Después aplica exactamente este plan. El archivo contiene las dos revisiones:

```bash
dw namespace:retention-apply orders-prod --plan-file=plan.json --confirm-retroactive-pruning
```

| Rechazado con | Qué hacer |
| --- | --- |
| `retention_policy_revision_stale` | Alguien ha cambiado el namespace. Pide un plan nuevo |
| `retention_plan_revision_mismatch` | Has enviado valores distintos de los que planificaste |
| `retention_pruning_confirmation_required` | Mira qué runs se eliminarían y añade después `--confirm-retroactive-pruning` |

El plan no es una lista fija. También se eliminan los runs que se cierren o
alcancen la antigüedad suficiente más tarde.

## Ejecutar una pasada de retención {#run-a-retention-pass}

`GET /api/system/retention`, o `dw system:retention-status`, muestra la
política, la fecha límite y los runs aptos. `POST /api/system/retention/pass`,
o `dw system:retention-pass`, ejecuta una pasada de inmediato, para hasta 100
runs, e informa del resultado de cada run como `pruned`, `skipped` con un
motivo, o `error`. Ambas rutas necesitan una credencial de administrador.

:::warning Los ID de run explícitos se saltan la comprobación de antigüedad

Una pasada que recibe `run_ids` depura cada uno de esos runs cerrados aunque
sea más reciente que el período de retención. Revisa cada objetivo como una
operación destructiva, y omite `run_ids` para la limpieza ordinaria por
antigüedad.

:::

## Archivar runs cerrados {#archive-closed-runs}

Archivar marca un run cerrado como retenido. Las pasadas de retención lo
omiten, tanto la pasada automática como una explícita, y archivar no borra
nada.

Envía `POST /api/workflows/{workflowId}/archive` para el run actual, o
`POST /api/workflows/{workflowId}/runs/{runId}/archive` para un run
seleccionado, con un `reason` opcional. La forma en la CLI es
`dw workflow:archive <workflow-id> --reason=<text>`. El Server:

- archiva un run completado, fallido, cancelado o terminado y fija su
  `archived_at`;
- rechaza un run abierto con `rejected_run_not_closed`;
- responde `archive_not_needed` para un run que ya está archivado.

No es posible desarchivar. Un run archivado permanece en la base de datos para
siempre, así que no uses el archivo como retención temporal mientras exportas;
para eso, configura el namespace como `forever`.

## Conservar el historial más allá de la retención de la base de datos {#keeping-history-beyond-database-retention}

Elige dónde vivirá el historial que necesitas antes de confiar en la
retención:

| Requisito | Opción | Consecuencia para el almacenamiento y la limpieza |
| --- | --- | --- |
| Conservar el historial reciente en el Server | Retención acotada, de 1 a 365 días | Los runs cerrados pueden depurarse tras la fecha límite. Exporta antes si necesitas un registro más largo. |
| Conservar todo el historial de un namespace | Modo de retención `forever` | El historial permanece en la base de datos hasta que vuelvas a poner el namespace en retención acotada. |
| Conservar runs cerrados seleccionados | Archivarlos | La retención nunca los depura. No es posible desarchivar. |
| Conservar un registro independiente más largo | Exportar cada run cerrado con los bytes de sus payloads externos | Tu aplicación se encarga de la programación, la verificación, el control de acceso y el borrado final de la copia. No existe ningún exportador continuo integrado. |

`forever` y el archivo conservan filas en la base de datos principal en lugar
de moverlas a un almacenamiento más barato. Planifica el historial acumulado,
los bytes de payloads, los índices, las copias de seguridad y el tiempo de
restauración. Una exportación del historial sirve para el replay y la
investigación; no es una copia de seguridad de la base de datos, y un run no
puede reanudarse solo a partir del archivo exportado.

### Exportar antes de depurar {#export-before-pruning}

1. **Establece una ventana segura.** Exporta con holgura dentro del período de
   retención, con tiempo para reintentos, interrupciones y verificaciones
   pendientes. Para una primera exportación o antes de acortar la retención,
   configura el namespace como `forever` y restaura la política anterior solo
   después de verificar las copias.
2. **Haz inventario de los runs cerrados.** Fija un límite superior en UTC y
   selecciona los runs que se cerraron antes de él. Incluye los runs fallidos,
   cancelados, terminados y continuados como nuevos, ya que una instancia puede
   tener varios runs. Registra el namespace, el ID de workflow, el ID de run y
   la hora de cierre de cada uno, y recorre todas las páginas de resultados.
   Consulta [Seleccionar y exportar runs del Server](#selecting-and-exporting-server-runs).
3. **Exporta cada run seleccionado** con la ruta o el comando de ámbito de run,
   no el run que sea el actual cuando se ejecute el trabajo.
4. **Verifica la copia almacenada.** Vuelve a leerla desde el destino.
   Comprueba la identidad del run, la versión del esquema, la última secuencia
   del historial, la suma de comprobación de integridad y cualquier firma. Exige
   `history_complete: true` y `workflow.details_state: retained`; consulta
   [Reconocer la exportación de un run depurado](#recognizing-an-export-of-a-pruned-run).
5. **Conserva los bytes externos.** Una exportación conserva las referencias a
   payloads externos, no los objetos.
   `dw workflow:history-archive <workflow-id> <run-id> <directory>` escribe en
   su lugar un [archivo verificado y autocontenido](./polyglot/cli-reference.md#workflow-history-archive):
   copia cada objeto referenciado bajo la retención de copia de seguridad del
   Server y verifica los bytes, y sigue siendo legible después de que se
   depure el run.
6. **Concilia antes de la limpieza.** Compara el inventario con las copias
   verificadas, y genera alertas ante runs ausentes, verificaciones fallidas y
   trabajo pendiente cerca de la fecha límite. Avanza el punto de control de
   exportación solo cuando todos los runs estén contabilizados, y nunca
   sustituyas una copia completa verificada por una exportación posterior
   incompleta.

:::warning La depuración no puede deshacerse

Una exportación realizada después de la depuración no puede reconstruir los
eventos borrados, y un run sale de las listas de workflows en cuanto se depura
su resumen. Conserva el inventario realizado antes de la limpieza e investiga
los huecos a partir de una copia de recuperación.

:::

### Reconocer la exportación de un run depurado {#recognizing-an-export-of-a-pruned-run}

Una exportación indica si se conservaron los detalles del run:

| Campo | Run conservado | Run depurado |
| --- | --- | --- |
| `workflow.details_state` | `retained` | `pruned` |
| `workflow.details_pruned_at` | `null` | Cuándo se confirmó la depuración, en UTC |
| `history_complete` | `true` para un run cerrado | `false` |
| `dedupe_key` | La clave de la exportación | La misma clave seguida de `:details-pruned:{details_pruned_at}` |

Un run depurado conserva su estado terminal. Su `dedupe_key` nunca coincide con
la de la exportación realizada antes de la depuración, de modo que un archivo
que deduplica por clave no sustituye la copia completa por la vacía. Trata
`history_complete: false` o `details_state: pruned` como una exportación
fallida, y conserva la copia anterior.

### Seleccionar y exportar runs del Server {#selecting-and-exporting-server-runs}

La lista de workflows admite comparaciones de `CloseTime` en su parámetro
`query`. Este ejemplo selecciona un intervalo UTC fijo y semiabierto:

```bash
curl --fail-with-body --get "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --data-urlencode "query=CloseTime >= '2026-10-01T00:00:00Z' AND CloseTime < '2026-10-02T00:00:00Z'" \
  --data-urlencode "page_size=200"
```

Lee el `workflow_id`, el `run_id` y el `closed_at` de cada entrada en
`workflows`. Repite la petición con `next_page_token` hasta que la respuesta
devuelva `next_page_token: null`. No filtres solo por `status=completed`, que
omite los runs fallidos y otros runs cerrados, y mantén la ventana sin cambios
mientras paginas.

Exporta y almacena cada run seleccionado:

```bash
curl --fail-with-body "$DURABLE_WORKFLOW_SERVER_URL/api/workflows/$WORKFLOW_ID/runs/$RUN_ID/history/export" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --output "$RUN_ID.candidate.json"
```

`dw workflow:history-export <workflow-id> <run-id> --output-file=<path>` hace
lo mismo. Un run que contiene una cadena de causas de fallo de actividad solo
se exporta en el [sobre de historial portable](./failures-and-recovery.md#cause-chain-export).
Una vez verificadas todas las copias, restaura la política de retención
prevista.

## Véase también {#see-also}

- [Almacenamiento externo de payloads](./features/external-payload-storage.md)
- [Pruebas: replay antes de desplegar](./testing.md#replay-before-deployment)
