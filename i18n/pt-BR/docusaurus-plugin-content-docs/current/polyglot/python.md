---
sidebar_position: 4
title: SDK Python
description: Instale o SDK Python, execute e teste um worker e veja o que muda em relação às outras linguagens.
tags:
  - Python
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK Python
  - durable_workflow Client
  - worker Python
  - cliente assíncrono de workflow
---

# SDK Python {#python-sdk}

Se você está começando, siga antes [Primeiros
passos](/docs/quickstart/#choose-one-language) e [Seu segundo
workflow](/docs/second-workflow/), ambos em Python. Esta página traz um worker
completo para um serviço real e o que é diferente em Python. A [documentação do
SDK de Python](https://python.durable-workflow.com/) tem o guia completo e todas
as classes.

## Instale {#install}

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install %%artifact.pythonPackagePin%%
```

O SDK precisa do Python 3.10 ou mais recente. Sem o ambiente virtual, o `pip` se
recusa a instalar nas versões atuais do Debian e do Ubuntu, onde talvez você
precise antes de `sudo apt install python3-venv`.

## Conecte e execute um worker {#worker}

`Client.from_env()` lê o endereço, o token e o namespace das [variáveis de
ambiente que todos os SDKs usam](./sdk-environment.md):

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

`python orders.py` inicia o worker, e `python orders.py start` inicia um pedido
e espera o resultado dele.

- **Nomes:** o que conta é `orders.process` e `orders.ship`. Você pode renomear
  a classe e a função Python, e um worker em outra linguagem pode usar os mesmos
  nomes.
- **Quanto roda ao mesmo tempo:** dez tarefas de workflow e dez atividades, por
  padrão.
- **Parada:** ao receber SIGTERM ou Ctrl+C, o worker deixa de aceitar novas
  tarefas e dá 30 segundos para as que estão em andamento terminarem. Dê ao
  contêiner um pouco mais de tempo antes de forçar o encerramento.

## Teste {#testing}

`WorkflowEnvironment` executa o workflow no próprio teste, sem um Server. Os
temporizadores não esperam:

```python title="test_orders.py"
from durable_workflow.testing import WorkflowEnvironment

from orders import ProcessOrder, ship


def test_ships_the_order():
    env = WorkflowEnvironment()
    env.register_activity("orders.ship", ship)
    assert env.execute_workflow(ProcessOrder, {"order_id": "order-1"}) == "label for order-1"
```

Execute o teste:

```bash
pip install pytest
python -m pytest test_orders.py
```

## O que é diferente em Python {#differences}

### `yield` antes de cada etapa {#yield}

`run` é um método comum com `def`, não com `async def`. Coloque `yield` antes de
cada etapa, também antes de `ctx.sleep(…)` e `ctx.patched(…)`. Se você esquecer
um, o workflow não avança, e o erro informa a linha. Mas, se `run` não
tiver nenhum `yield`, o workflow termina sem executar as etapas, e você não vê
nenhum erro. As atividades podem ser
`def` ou `async def`.

### Código que aceita replay {#replay-safe-code}

Depois de um reinício, o worker executa seu workflow de novo desde o começo, com
os resultados registrados. Ele então precisa seguir as mesmas etapas na mesma
ordem. Em um workflow, escreva:

| Em vez de | Isto |
| --- | --- |
| `datetime.now()`, `time.time()` | `ctx.replay_now()` |
| `random`, `uuid.uuid4()` | `ctx.random()`, `ctx.uuid4()` |
| `time.sleep()`, `asyncio.sleep()` | `yield ctx.sleep(…)` |
| `asyncio.gather()` | `yield ctx.parallel([…])` |
| `asyncio.wait()` para o primeiro resultado | `yield ctx.select(…)` |
| um loop sobre um `set` que inicia etapas | `sorted(…)` |
| HTTP, arquivos, um banco de dados | uma atividade |

Antes de mudar as etapas de um workflow que tem execuções abertas, leia [Alterar
um workflow com execuções abertas](../features/versioning.md).

### Atividades que bloqueiam {#blocking-code}

Uma atividade com `def` roda em uma thread própria, então pode usar bibliotecas
bloqueantes. Em uma atividade com `async def`, uma chamada bloqueante interrompe
o worker inteiro, e também os heartbeats dele.

### O cancelamento não é uma `Exception` {#cancellation}

`except Exception` não captura `WorkflowCancelled` nem `ActivityCancelled`,
assim como acontece com `asyncio.CancelledError`. Para fazer a limpeza,
capture-as pelo nome e lance-as de novo.

### Código sem `asyncio` {#sync-client}

No Django, no Flask ou em um script, inicie workflows e envie sinais com
`durable_workflow.sync.Client`. Os métodos dele não precisam de `await`.
[Exemplo](https://python.durable-workflow.com/guides/client/#without-async)

## Mais na documentação do SDK de Python {#more}

| Você quer saber | Página |
| --- | --- |
| Várias etapas ao mesmo tempo, a primeira de duas etapas, workflows filhos | [Workflows](https://python.durable-workflow.com/guides/workflows/) |
| Retentativas, prazos, heartbeats e uma chave para não fazer a mesma coisa duas vezes | [Activities](https://python.durable-workflow.com/guides/activities/) |
| Sinais, consultas e atualizações | [Messages](https://python.durable-workflow.com/guides/messages/) |
| Como fazer a limpeza quando uma execução é cancelada | [Cancellation](https://python.durable-workflow.com/guides/cancellation/) |
| Seus próprios tipos de erro e o que um cliente recebe | [Errors](https://python.durable-workflow.com/guides/errors/) |
| Como iniciar e encontrar execuções, agendamentos e namespaces | [Client](https://python.durable-workflow.com/guides/client/) |
| Seus próprios tipos, valores grandes, criptografia | [Values](https://python.durable-workflow.com/guides/values/) |
| As configurações de um worker e as verificações de integridade | [Workers](https://python.durable-workflow.com/guides/workers/) |
| Como testar sinais e limites de tempo e fazer o replay de execuções registradas | [Testing](https://python.durable-workflow.com/guides/testing/) |
| Logs, métricas e traces | [Observing](https://python.durable-workflow.com/guides/observing/) |

O que funciona do mesmo jeito em todas as linguagens, como sinais,
temporizadores e workflows filhos, está em [Criar
workflows](../defining-workflows/workflows.md), com exemplos em Python.

## Experimentar a Sample App {#try-the-sample-app}

[`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django)
é um projeto Django. Em um clone da Sample App:

```bash
scripts/dev python-django
```
