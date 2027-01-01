---
sidebar_position: 4
title: Temporizadores
description: Pause um workflow em um temporizador durável que o Durable Workflow Server registra e dispara, nos SDKs de Go, PHP, Python, Rust e TypeScript, e leia o tempo do workflow de forma segura para replay.
tags:
  - timers
  - deterministic-time
  - waits
keywords:
  - temporizadores duráveis
  - tempo determinístico
  - sleep do workflow
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Temporizadores {#timers}

Um temporizador durável pausa um workflow por um período de tempo. O Server
guarda o prazo, então a espera sobrevive a reinicializações de workers,
reinicializações do Server e deploys, e nenhum worker mantém uma tarefa
enquanto espera. Use um temporizador para atrasos, lembretes, intervalos de
polling e prazos.

## O que o Server registra {#what-the-server-records}

Quando o código de workflow inicia um temporizador, o worker devolve um
comando `start_timer` com um campo `delay_seconds`. O Server então:

- exige que `delay_seconds` seja um número inteiro não negativo e, caso
  contrário, recusa a conclusão inteira da tarefa de workflow;
- registra um evento `TimerScheduled` com o ID do temporizador, sua sequência
  na execução, o atraso e o prazo `fire_at`, que ele calcula pelo próprio
  relógio ao registrar o comando;
- quando `fire_at` passa, registra `TimerFired` e dá à execução uma nova
  tarefa de workflow, para que o workflow seja retomado depois do
  temporizador;
- registra `TimerCancelled` para um temporizador ainda pendente quando a
  execução é cancelada, encerrada, atinge o timeout ou continua como nova.

Um atraso de zero vence imediatamente. Um temporizador vencido fica apto a
disparar; a disponibilidade dos workers e o backlog decidem quão cedo a
próxima tarefa de workflow é executada. Por isso, um temporizador garante que
o workflow não seja retomado antes da hora, não que seja retomado em um
instante exato.

Os temporizadores contam para o limite de temporizadores pendentes da
execução, 2.000 por padrão; consulte
[Limites estruturais](../constraints/structural-limits.md#pending-activities-children-and-timers).
No replay, o worker associa cada temporizador aos seus eventos registrados.
Um temporizador que uma execução já iniciou mantém o atraso quando você muda o
atraso no código. Um código que remove um temporizador faz falhar o replay das
execuções que já o registraram, então coloque essa mudança atrás de um
[marcador de versão](./versioning.md).

## Inicie um temporizador {#start-a-timer}

Cada exemplo espera 24 horas e depois chama a atividade `reminders.send`.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reminders

import (
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/workflow"
)

type Reminder struct {
	UserID string
}

var SendReminder = dw.Activity[Reminder, string]("reminders.send")

func remindLater(ctx workflow.Context, input Reminder) (string, error) {
	if err := workflow.Sleep(ctx, 24*time.Hour); err != nil {
		return "", err
	}
	return workflow.CallActivity(ctx, SendReminder, input)
}
```

`workflow.Sleep` arredonda a duração para cima, em segundos inteiros. Devolva o
erro dela imediatamente: o SDK o usa para suspender o workflow no
temporizador.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\WorkflowContext;

final class RemindLaterWorkflow
{
    #[Workflow('reminders.remind-later')]
    public function run(WorkflowContext $context, string $userId): string
    {
        $context->sleep('24 hours');

        return $context->activity('reminders.send', [$userId]);
    }
}
```

`sleep()` recebe segundos como `int` ou `float`, uma string como
`'30 minutes'` ou um `DateInterval`. Consulte
[Durações no SDK de PHP](https://php.durable-workflow.com/build/workflows-activities/#durations).

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import workflow


@workflow.defn(name="reminders.remind-later")
class RemindLater:
    def run(self, ctx, user_id):
        yield ctx.sleep(24 * 60 * 60)
        return (yield ctx.schedule_activity("reminders.send", [user_id]))
```

`ctx.sleep(seconds)` aceita qualquer número, também com casas decimais.
`ctx.start_timer(seconds)` é a mesma chamada.

</TabItem>
<TabItem value="rust" label="Rust">

```rust
use durable_workflow::{json, Worker};
use std::time::Duration;

pub fn register(worker: &mut Worker) {
    worker.register_workflow("reminders.remind-later", |ctx, input| async move {
        let user_id = input.get(0).cloned().unwrap_or_default();
        ctx.sleep(Duration::from_secs(24 * 60 * 60)).await?;
        ctx.activity("reminders.send", json!([user_id])).await
    });
}
```

`ctx.start_timer(duration)` é a mesma chamada com outro nome.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="remind-later.ts"
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const sendReminder = defineActivity<[userId: string], string>('reminders.send');

export const remindLater = defineWorkflow('reminders.remind-later', async (ctx, userId: string) => {
  await ctx.sleep(24 * 60 * 60);
  return await ctx.activity(sendReminder, userId);
});
```

`ctx.sleep(seconds)` aceita qualquer número, também com casas decimais.

</TabItem>
</Tabs>

## Resolução dos atrasos {#delay-resolution}

O Server armazena os atrasos em segundos inteiros. Cada SDK converte seu tipo
de duração antes de enviar o comando:

| SDK | Atraso aceito | Conversão |
| --- | --- | --- |
| Go | `time.Duration` | Arredondado para cima até o próximo segundo inteiro. Abaixo de 0 conta como 0. |
| PHP | `int`, `float`, string de duração, `DateInterval` | Arredondado para cima até o próximo segundo inteiro, então `0.1` vira `1`. |
| Python | `int`, `float` | Arredondado para cima até o próximo segundo inteiro. Abaixo de 0 conta como 0. |
| Rust | `std::time::Duration` | Arredondado para cima até o próximo segundo inteiro. |
| TypeScript | `number` | Arredondado para cima até o próximo segundo inteiro. Abaixo de 0 conta como 0. |

Durações equivalentes registram um histórico idêntico, então `'30 minutes'` e
`1800` fazem replay como o mesmo temporizador em PHP. Testes que não podem
esperar o tempo real podem usar as ferramentas de teste do SDK; consulte
[Testes](../testing.md).

Para esperar um sinal ou uma condição com prazo, combine um temporizador com a
espera; consulte [Esperar por uma condição](./condition-waits.md). Para disputar
um temporizador contra uma atividade ou um workflow filho, consulte
[Concorrência](./concurrency.md).

## Leia o tempo do workflow {#reading-deterministic-time}

O código de workflow não deve ler o relógio do sistema, porque um replay
horas depois veria um horário diferente e poderia seguir outro caminho. Use o
relógio seguro para replay do SDK, que devolve os mesmos valores em todo
replay:

| SDK | Relógio seguro para replay |
| --- | --- |
| Go | `ctx.Now()` devolve o tempo do workflow no replay. |
| PHP | `$context->replayNow()` devolve o início da execução e depois o horário registrado em que terminou a última espera. |
| Python | `ctx.replay_now()` avança como o do PHP; `ctx.now()` permanece no horário de início da execução. |
| Rust | `ctx.replay_now()` avança como o do PHP. |
| TypeScript | `ctx.now()` avança como o do PHP. |

Leituras repetidas entre duas etapas duráveis devolvem o mesmo valor, então
um loop que compara o tempo do workflow com um prazo termina. Quando os
relógios de Python e Rust não conseguem comprovar um horário, como logo
depois de um efeito colateral, eles lançam um erro em vez de adivinhar;
consulte
[Tempo de workflow seguro para replay](https://rust.durable-workflow.com/durable_workflow/guide/versioning/index.html#the-time-in-a-workflow).
Nesses casos, os relógios de PHP e TypeScript mantêm seu último valor; consulte
[`ctx.now()`](https://typescript.durable-workflow.com/api/sdk/workflow/WorkflowContext/#now).

Não use o tempo do workflow para ordenar eventos: vários eventos podem ter o
mesmo horário. Ordene-os pelo offset do
[stream do workflow](../polyglot/workflow-streams.md) ou por um contador
local do workflow.
