---
sidebar_position: 4
title: SDK de Python
description: Instala el SDK de Python, ejecuta y prueba un worker, y descubre qué cambia respecto a los demás lenguajes.
tags:
  - Python
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK de Python
  - Client de durable_workflow
  - worker Python
  - cliente asíncrono de workflows
---

# SDK de Python {#python-sdk}

Si estás empezando, haz primero el [Inicio
rápido](/docs/quickstart/#choose-one-language) y [Tu segundo
workflow](/docs/second-workflow/), ambos en Python. Esta página contiene un
worker completo para un servicio real y explica qué es diferente en Python. La
[documentación del SDK de Python](https://python.durable-workflow.com/) contiene
la guía completa y todas las clases.

## Instalar {#install}

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

El SDK necesita Python 3.10 o posterior. Sin el entorno virtual, `pip` se niega
a instalar en las versiones actuales de Debian y Ubuntu, donde puede que antes
necesites `sudo apt install python3-venv`.

## Conectar y ejecutar un worker {#worker}

`Client.from_env()` lee la dirección, el token y el namespace de las [variables
de entorno que usan todos los SDK](./sdk-environment.md):

```python title="orders.py"
import asyncio
import sys

from durable_workflow import ActivityRetryPolicy, Client, Worker, activity, workflow


@workflow.defn(name="orders.process")
class ProcessOrder:
    def run(self, ctx, order):
        return (
            yield ctx.schedule_activity(
                "orders.ship",
                [order],
                start_to_close_timeout=30,
                retry_policy=ActivityRetryPolicy(max_attempts=5, backoff_seconds=[2]),
            )
        )


@activity.defn(name="orders.ship")
def ship(order):
    return f"label for {order['order_id']}"


async def main():
    async with Client.from_env() as client:
        if sys.argv[1:] == ["start"]:
            handle = await client.start_workflow(
                workflow_type="orders.process",
                workflow_id="order-1042",
                task_queue="orders",
                input=[{"order_id": "order-1042"}],
            )
            print(await client.get_result(handle))
            return

        worker = Worker(
            client,
            task_queue="orders",
            workflows=[ProcessOrder],
            activities=[ship],
        )
        await worker.run()


if __name__ == "__main__":
    asyncio.run(main())
```

`python orders.py` inicia el worker, y `python orders.py start` inicia un pedido
y espera su resultado.

- **Nombres:** lo que cuenta es `orders.process` y `orders.ship`. Puedes cambiar
  el nombre de la clase y la función de Python, y un worker en otro lenguaje
  puede usar los mismos nombres.
- **Cuánto se ejecuta a la vez:** diez tareas de workflow y diez actividades de
  forma predeterminada.
- **Parada:** al recibir SIGTERM o Ctrl+C, el worker deja de aceptar tareas
  nuevas y da 30 segundos a las que están en curso para terminar. Deja a tu
  contenedor un poco más de tiempo antes de forzar su cierre.

## Probar {#testing}

`WorkflowEnvironment` ejecuta el workflow en la propia prueba, sin Server. Los
temporizadores no esperan:

```python title="test_orders.py"
from durable_workflow.testing import WorkflowEnvironment

from orders import ProcessOrder, ship


def test_ships_the_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.ship", ship)
    assert env.execute_workflow(ProcessOrder, {"order_id": "order-1"}) == "label for order-1"
```

Ejecuta la prueba:

```bash
pip install pytest
python -m pytest test_orders.py
```

## Qué es diferente en Python {#differences}

### `yield` antes de cada paso {#yield}

`run` es un método normal con `def`, no con `async def`. Pon `yield` antes de
cada paso, también antes de `ctx.sleep(…)` y `ctx.patched(…)`. Si olvidas
alguno, el workflow no continúa, y el error indica la línea. Pero si `run`
no tiene ningún `yield`, el workflow termina sin ejecutar sus pasos y no ves
ningún error. Las actividades
pueden ser `def` o `async def`.

### Código que admite replay {#replay-safe-code}

Después de un reinicio, el worker vuelve a ejecutar tu workflow desde el
principio, con los resultados registrados. Entonces debe dar los mismos pasos en
el mismo orden. En un workflow, escribe:

| En lugar de | Esto |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()` |
| `random`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()` |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.sleep(…)` |
| `asyncio.gather()` | `yield ctx.parallel([…])` |
| `asyncio.wait()` para el primer resultado | `yield ctx.select(…)` |
| un bucle sobre un `set` que inicia pasos | `sorted(…)` |
| HTTP, archivos, una base de datos | una actividad |

Antes de cambiar los pasos de un workflow que tiene ejecuciones abiertas, lee
[Cambiar un workflow con ejecuciones abiertas](../features/versioning.md).

### Actividades que bloquean {#blocking-code}

Una actividad con `def` se ejecuta en su propio hilo, así que puede usar
bibliotecas bloqueantes. En una actividad con `async def`, una llamada
bloqueante detiene todo el worker, y también sus heartbeats.

### La cancelación no es una `Exception` {#cancellation}

`except Exception` no captura `WorkflowCancelled` ni `ActivityCancelled`, igual
que ocurre con `asyncio.CancelledError`. Para hacer limpieza, captúralas por su
nombre y vuelve a lanzarlas.

### Código sin `asyncio` {#sync-client}

En Django, Flask o un script, inicia workflows y envía señales con
`durable_workflow.sync.Client`. Sus métodos no necesitan `await`.
[Ejemplo](https://python.durable-workflow.com/guides/client/#without-async)

## Más en la documentación del SDK de Python {#more}

| Quieres saber | Página |
| --- | --- |
| Varios pasos a la vez, el primero de dos pasos, workflows hijos | [Workflows](https://python.durable-workflow.com/guides/workflows/) |
| Reintentos, plazos, heartbeats y una clave para no hacer algo dos veces | [Activities](https://python.durable-workflow.com/guides/activities/) |
| Señales, consultas y actualizaciones | [Messages](https://python.durable-workflow.com/guides/messages/) |
| Cómo hacer limpieza cuando se cancela una ejecución | [Cancellation](https://python.durable-workflow.com/guides/cancellation/) |
| Tus propios tipos de error y lo que recibe un cliente | [Errors](https://python.durable-workflow.com/guides/errors/) |
| Cómo iniciar y buscar ejecuciones, programaciones y namespaces | [Client](https://python.durable-workflow.com/guides/client/) |
| Tus propios tipos, valores grandes, cifrado | [Values](https://python.durable-workflow.com/guides/values/) |
| La configuración de un worker y las comprobaciones de estado | [Workers](https://python.durable-workflow.com/guides/workers/) |
| Cómo probar señales y límites de tiempo, y hacer replay de ejecuciones registradas | [Testing](https://python.durable-workflow.com/guides/testing/) |
| Logs, métricas y trazas | [Observing](https://python.durable-workflow.com/guides/observing/) |

Lo que funciona igual en todos los lenguajes, como las señales, los
temporizadores y los workflows hijos, está en [Crear
workflows](../defining-workflows/workflows.md), con ejemplos en Python.

## Probar la Sample App {#try-the-sample-app}

[`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django)
es un proyecto de Django. En un clon de la Sample App:

```bash
scripts/dev python-django
```
