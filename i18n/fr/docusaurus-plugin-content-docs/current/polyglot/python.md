---
sidebar_position: 4
title: SDK Python
description: Installez le SDK Python, exécutez et testez un worker, et découvrez ce qui change par rapport aux autres langages.
tags:
  - Python
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK Python
  - Client durable_workflow
  - worker Python
  - client de workflow asynchrone
---

# SDK Python {#python-sdk}

Si vous débutez, suivez d’abord le [démarrage
rapide](/docs/quickstart/#choose-one-language) et [Votre deuxième
workflow](/docs/second-workflow/), tous deux en Python. Cette page présente un
worker complet pour un vrai service et ce qui est différent en Python. La
[documentation du SDK Python](https://python.durable-workflow.com/) contient le
guide complet et toutes les classes.

## Installer {#install}

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

Le SDK a besoin de Python 3.10 ou plus récent. Sans l’environnement virtuel,
`pip` refuse l’installation sur les versions actuelles de Debian et d’Ubuntu, où
il vous faudra peut-être d’abord `sudo apt install python3-venv`.

## Se connecter et exécuter un worker {#worker}

`Client.from_env()` lit l’adresse, le jeton et l’espace de noms dans les
[variables d’environnement communes à tous les SDK](./sdk-environment.md) :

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

`python orders.py` démarre le worker, et `python orders.py start` démarre une
commande et attend son résultat.

- **Noms :** ce sont `orders.process` et `orders.ship` qui comptent. Vous pouvez
  renommer la classe et la fonction Python, et un worker dans un autre langage
  peut utiliser les mêmes noms.
- **Ce qui s’exécute en même temps :** dix tâches de workflow et dix activités
  par défaut.
- **Arrêt :** après un SIGTERM ou Ctrl+C, le worker n’accepte plus de nouvelles
  tâches et laisse 30 secondes à celles en cours pour se terminer. Laissez un
  peu plus de temps à votre conteneur avant de le tuer.

## Tester {#testing}

`WorkflowEnvironment` exécute le workflow dans le test lui-même, sans Server.
Les minuteurs n’attendent pas :

```python title="test_orders.py"
from durable_workflow.testing import WorkflowEnvironment

from orders import ProcessOrder, ship


def test_ships_the_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.ship", ship)
    assert env.execute_workflow(ProcessOrder, {"order_id": "order-1"}) == "label for order-1"
```

Lancez le test :

```bash
pip install pytest
python -m pytest test_orders.py
```

## Ce qui est différent en Python {#differences}

### `yield` avant chaque étape {#yield}

`run` est une méthode ordinaire avec `def`, et non `async def`. Placez `yield`
avant chaque étape, y compris avant `ctx.sleep(…)` et `ctx.patched(…)`. Si vous
en oubliez un, le workflow n’avance plus, et l’erreur indique la ligne. Mais si
`run` ne contient aucun `yield`, le workflow se termine sans exécuter ses étapes,
et vous ne voyez aucune erreur. Les
activités peuvent être en `def` ou en `async def`.

### Du code qui peut être rejoué {#replay-safe-code}

Après un redémarrage, le worker exécute de nouveau votre workflow depuis le
début, avec les résultats enregistrés. Il doit alors suivre les mêmes étapes
dans le même ordre. Dans un workflow, écrivez :

| Au lieu de | Ceci |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()` |
| `random`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()` |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.sleep(…)` |
| `asyncio.gather()` | `yield ctx.parallel([…])` |
| `asyncio.wait()` pour le premier résultat | `yield ctx.select(…)` |
| une boucle sur un `set` qui démarre des étapes | `sorted(…)` |
| HTTP, des fichiers, une base de données | une activité |

Avant de changer les étapes d’un workflow qui a des exécutions ouvertes, lisez
[Modifier un workflow pendant que des exécutions sont
ouvertes](../features/versioning.md).

### Les activités qui bloquent {#blocking-code}

Une activité en `def` s’exécute dans son propre thread et peut donc utiliser des
bibliothèques bloquantes. Dans une activité en `async def`, un appel bloquant
arrête tout le worker, ainsi que ses heartbeats.

### L’annulation n’est pas une `Exception` {#cancellation}

`except Exception` n’intercepte ni `WorkflowCancelled` ni `ActivityCancelled`,
comme c’est le cas pour `asyncio.CancelledError`. Pour faire le nettoyage,
interceptez-les par leur nom, puis levez-les à nouveau.

### Du code sans `asyncio` {#sync-client}

Dans Django, Flask ou un script, démarrez des workflows et envoyez des signaux
avec `durable_workflow.sync.Client`. Ses méthodes n’ont pas besoin de `await`.
[Exemple](https://python.durable-workflow.com/guides/client/#without-async)

## Pour aller plus loin dans la documentation du SDK Python {#more}

| Vous voulez savoir | Page |
| --- | --- |
| Plusieurs étapes à la fois, la première de deux étapes, les workflows enfants | [Workflows](https://python.durable-workflow.com/guides/workflows/) |
| Les relances, les échéances, les heartbeats, et une clé pour ne pas faire deux fois la même chose | [Activities](https://python.durable-workflow.com/guides/activities/) |
| Les signaux, les requêtes de lecture et les mises à jour | [Messages](https://python.durable-workflow.com/guides/messages/) |
| Comment faire le nettoyage quand une exécution est annulée | [Cancellation](https://python.durable-workflow.com/guides/cancellation/) |
| Vos propres types d’erreur, et ce que reçoit un client | [Errors](https://python.durable-workflow.com/guides/errors/) |
| Comment démarrer et trouver des exécutions, les planifications, les espaces de noms | [Client](https://python.durable-workflow.com/guides/client/) |
| Vos propres types, les grandes valeurs, le chiffrement | [Values](https://python.durable-workflow.com/guides/values/) |
| Les réglages d’un worker, et les contrôles de santé | [Workers](https://python.durable-workflow.com/guides/workers/) |
| Comment tester des signaux et des limites de temps, et rejouer des exécutions enregistrées | [Testing](https://python.durable-workflow.com/guides/testing/) |
| Les journaux, les métriques et les traces | [Observing](https://python.durable-workflow.com/guides/observing/) |

Ce qui fonctionne de la même façon dans tous les langages, comme les signaux,
les minuteurs et les workflows enfants, se trouve sous [Créer des
workflows](../defining-workflows/workflows.md), avec des exemples en Python.

## Essayer l’application d’exemple {#try-the-sample-app}

[`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django)
est un projet Django. Dans un clone de la Sample App :

```bash
scripts/dev python-django
```
