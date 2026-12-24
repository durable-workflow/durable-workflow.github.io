---
sidebar_position: 20
title: Agendamentos
description: Inicie execuções de workflow com um agendamento cron ou por intervalo que o Durable Workflow Server armazena e dispara, com políticas de sobreposição, jitter, preenchimento retroativo e a origem do agendamento, a partir dos SDKs de Go, PHP, Python, Rust e TypeScript e da CLI dw.
tags:
  - schedules
  - cron
  - workflows
keywords:
  - agendamento de workflow
  - workflow cron
  - preenchimento retroativo de agendamento
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Agendamentos {#schedules}

Um agendamento inicia uma execução de workflow segundo um calendário
recorrente. Ele é um objeto durável e nomeado em um namespace: o Server o
armazena, calcula quando ele vence novamente e inicia cada execução por
conta própria. Nenhum worker ou daemon cron precisa ficar no ar para que um
agendamento dispare, embora um worker precise consultar a fila de tarefas da
ação para que as execuções iniciadas avancem.

## O que o Server registra {#what-the-server-records}

`POST /api/schedules` cria um agendamento a partir de:

- uma **especificação**: uma ou mais `cron_expressions`, um ou mais
  `intervals`, ou ambos, mais um `timezone` IANA para as expressões cron. Uma
  especificação sem nenhum dos dois é recusada com
  `422 invalid_schedule_spec`, e uma expressão cron inválida com
  `422 invalid_cron_expression`;
- uma **ação**: o `workflow_type` a iniciar, sua `task_queue`, seu `input` e,
  opcionalmente, `execution_timeout_seconds` e `run_timeout_seconds` (no
  mínimo 1) para cada execução que ela iniciar;
- configurações opcionais: um `schedule_id` de até 128 caracteres (o Server
  gera um se você o omitir), uma `overlap_policy` (`skip` por padrão),
  `jitter_seconds` de 0 a 3.600, `max_runs`, um `memo` copiado para cada
  execução iniciada, uma `note` de até 1.000 caracteres e `paused`.

Um segundo agendamento com o mesmo ID no namespace é recusado com
`409 schedule_already_exists`, e um ID desconhecido devolve
`404 schedule_not_found`. Os `search_attributes` são validados contra os atributos de busca registrados
no namespace, como no início de um workflow, e copiados para cada execução que
o agendamento inicia. Uma atualização com `search_attributes` os substitui para
as execuções seguintes, e um valor vazio os remove. Uma `query` da lista de
agendamentos pode filtrar por eles.

Cada mudança de ciclo de vida é registrada no próprio fluxo de auditoria do
agendamento, e cada execução que um agendamento inicia registra um evento
`ScheduleTriggered`; consulte [Histórico](#history-event-types).

## Crie um agendamento {#creating-a-schedule}

Cada exemplo cria `nightly-report`, que inicia `reports.daily` na fila
`reports` às 02:00 no horário de Nova York, pula uma noite se a execução
anterior ainda estiver aberta e distribui o início ao longo de cinco minutos.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package reports

import (
	"context"
	"time"

	dw "go.durable-workflow.com/sdk"
	"go.durable-workflow.com/sdk/client"
)

type Report struct {
	Kind string
}

var DailyReport = dw.Workflow[Report, string]("reports.daily")

func createNightlyReport(ctx context.Context, c *client.Client) error {
	action, err := client.ScheduleWorkflow(DailyReport, "reports", Report{Kind: "nightly"})
	if err != nil {
		return err
	}
	_, err = c.CreateSchedule(ctx, client.ScheduleOptions{
		ID: "nightly-report",
		Spec: client.ScheduleSpec{
			CronExpressions: []string{"0 2 * * *"},
			Timezone:        "America/New_York",
		},
		Action:        action,
		OverlapPolicy: client.ScheduleOverlapSkip,
		Jitter:        5 * time.Minute,
	})
	return err
}
```

`c.Schedule(id)` devolve um handle para um agendamento existente, com
`Describe`, `Update`, `Pause`, `Resume`, `Trigger`, `Backfill`, `History` e
`Delete`.

</TabItem>
<TabItem value="php" label="PHP">

```php
<?php

use DurableWorkflow\Client;
use DurableWorkflow\Model\ScheduleAction;
use DurableWorkflow\Model\ScheduleSpec;

function createNightlyReport(Client $client): void
{
    $client->createSchedule(
        spec: new ScheduleSpec(
            cronExpressions: ['0 2 * * *'],
            timezone: 'America/New_York',
        ),
        action: new ScheduleAction(
            workflowType: 'reports.daily',
            taskQueue: 'reports',
            input: ['nightly'],
        ),
        scheduleId: 'nightly-report',
        overlapPolicy: 'skip',
        jitterSeconds: 300,
    );
}
```

`createSchedule()` devolve um `ScheduleHandle`; `$client->scheduleHandle($id)`
devolve um para um agendamento existente.

</TabItem>
<TabItem value="python" label="Python">

```python
from durable_workflow import Client, ScheduleAction, ScheduleSpec


async def create_nightly_report(client: Client) -> None:
    await client.create_schedule(
        schedule_id="nightly-report",
        spec=ScheduleSpec(cron_expressions=["0 2 * * *"], timezone="America/New_York"),
        action=ScheduleAction(
            workflow_type="reports.daily",
            task_queue="reports",
            input=["nightly"],
        ),
        overlap_policy="skip",
        jitter_seconds=300,
    )
```

`client.get_schedule_handle(schedule_id)` devolve um handle para um
agendamento existente.

</TabItem>
<TabItem value="rust" label="Rust">

`Client::create_schedule` cria um agendamento e devolve um `ScheduleHandle`,
que o descreve, atualiza, pausa, retoma, dispara, preenche retroativamente, lê
o seu histórico e o exclui. `Client::schedule_handle` endereça um agendamento
existente e `Client::list_schedules` percorre os agendamentos página por
página; consulte o [SDK de Rust](https://rust.durable-workflow.com/).

```rust
use durable_workflow::{
    Client, ScheduleAction, ScheduleOptions, ScheduleOverlapPolicy, ScheduleSpec,
};

let schedule = client
    .create_schedule(
        ScheduleOptions::new(
            ScheduleSpec::new().cron("0 2 * * *").timezone("America/New_York"),
            ScheduleAction::new("reports.daily", serde_json::json!([]))?
                .task_queue("reports"),
        )
        .schedule_id("nightly-report")
        .overlap_policy(ScheduleOverlapPolicy::Skip)
        .jitter_seconds(300),
    )
    .await?;
```

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="create-nightly-report.ts"
import { Client } from '@durable-workflow/sdk/client';

export async function createNightlyReport(client: Client): Promise<void> {
  await client.createSchedule({
    scheduleId: 'nightly-report',
    spec: { cronExpressions: ['0 2 * * *'], timezone: 'America/New_York' },
    action: { workflow: 'reports.daily', taskQueue: 'reports', args: ['nightly'] },
    overlapPolicy: 'skip',
    jitterSeconds: 300,
  });
}
```

`client.scheduleHandle(id)` devolve um handle para um agendamento existente.
O `history()` dele percorre o histórico de auditoria do agendamento, mesmo depois
que o agendamento foi excluído.

</TabItem>
</Tabs>

A CLI `dw` gerencia os mesmos agendamentos com `dw schedule:create`, `list`,
`describe`, `update`, `pause`, `resume`, `trigger`, `backfill` e `delete`;
consulte a [referência da CLI](../polyglot/cli-reference.md).

## Especificações {#specs}

### Expressões cron e fusos horários {#time-zones-and-daylight-saving-time}

As expressões cron selecionam horários locais no `timezone` do agendamento.
As mudanças de relógio seguem estas regras:

- Quando o campo de hora seleciona horas específicas, um horário local que
  se repete quando os relógios são atrasados dispara uma vez, na sua primeira
  ocorrência. Em Nova York, `30 1 * * *` dispara às 01:30 EDT nesse dia.
- Um horário local pulado quando os relógios são adiantados dispara uma vez,
  deslocado pelo tamanho do intervalo pulado. Em Nova York, `30 2 * * *`
  dispara às 03:30 nesse dia.
- Um campo de hora que seleciona todas as horas, como `*`, `*/1`, `0-23` ou
  `@hourly`, mantém o comportamento por tempo decorrido durante a hora
  repetida, então `*/15 * * * *` continua disparando a cada 15 minutos reais.

Use `UTC` para evitar mudanças do relógio local, ou um intervalo quando uma
duração decorrida fixa importa mais do que o horário local.

### Intervalos {#interval-based-schedules}

Um intervalo dispara a cada duração fixa, alinhado à época Unix mais um
deslocamento opcional. O Server armazena ambos como durações ISO 8601, como
`PT30M` ou `P1D`. Um intervalo de uma hora com um deslocamento de cinco
minutos dispara aos `:05` de cada hora.

| SDK | Intervalo |
| --- | --- |
| Go | `client.ScheduleInterval{Every: time.Hour, Offset: 5 * time.Minute}` |
| PHP | `['every' => 'PT1H', 'offset' => 'PT5M']` |
| Python | `{"every": "PT1H", "offset": "PT5M"}` |
| TypeScript | `{ everySeconds: 3600, offsetSeconds: 300 }` |
| CLI | `--interval=PT1H` |

Uma especificação que contém várias expressões cron e intervalos dispara no
horário futuro mais próximo entre todos eles.

## Políticas de sobreposição {#overlap-policies}

Quando um agendamento dispara enquanto a última execução que ele iniciou
ainda está aberta, a política de sobreposição decide o que acontece:

| Política | Comportamento |
| --- | --- |
| `skip` | Não inicia uma execução; registra o disparo ignorado. É o padrão. |
| `buffer_one` | Retém um início até a execução aberta ser encerrada; os disparos seguintes são ignorados como `buffer_full`. |
| `buffer_all` | Retém todos os inícios e os executa um após o outro, à medida que cada execução é encerrada. |
| `cancel_other` | Cancela a execução aberta, deixa que ela faça a limpeza e depois inicia a nova. |
| `terminate_other` | Termina a execução aberta e depois inicia a nova. |
| `allow_all` | Inicia a nova execução em qualquer caso. |

Com `cancel_other`, o início espera a execução aberta se encerrar, por no máximo
10 minutos. Se o agendamento disparar de novo nesse meio-tempo, o início mais recente
toma o lugar do que estava esperando, que fica registrado como ignorado.
`terminate_other` encerra a execução aberta imediatamente. Consulte
[Cancelar um workflow](./cancel-and-terminate.md).
O cliente de Go nomeia as políticas `client.ScheduleOverlapSkip`,
`ScheduleOverlapBufferOne` e assim por diante; os outros clientes recebem as
strings.

## Gerencie um agendamento {#managing-schedules}

| Operação | Rota | Efeito |
| --- | --- | --- |
| Descrever | `GET /api/schedules/{id}` | Especificação, ação, políticas, status, próximo horário de disparo, ações recentes e contadores. |
| Listar | `GET /api/schedules` | Filtra por `status`, `workflow_type` e `query`, 50 por página por padrão, no máximo 200. |
| Atualizar | `PUT /api/schedules/{id}` | Substitui os campos que você enviar. As execuções já iniciadas mantêm suas configurações. |
| Pausar | `POST /api/schedules/{id}/pause` | Para de disparar, com uma nota opcional. |
| Retomar | `POST /api/schedules/{id}/resume` | Calcula o próximo horário de disparo a partir de agora. Os disparos perdidos durante a pausa não são executados; faça o preenchimento retroativo deles se necessário. |
| Disparar | `POST /api/schedules/{id}/trigger` | Dispara uma vez agora, com uma política de sobreposição opcional para esse disparo. |
| Preencher retroativamente | `POST /api/schedules/{id}/backfill` | Dispara cada ocorrência entre um horário de início e um de fim. |
| Histórico | `GET /api/schedules/{id}/history` | O fluxo de auditoria do agendamento. |
| Excluir | `DELETE /api/schedules/{id}` | Interrompe o agendamento. As execuções que ele iniciou continuam em execução. |

## Quando um agendamento dispara {#triggering-schedules}

### Política para disparos perdidos {#missed-fire-policy}

O disparo ao vivo usa **disparar uma vez e depois retomar**. Se o Server
esteve fora do ar, ou não conseguiu acompanhar, durante um ou mais horários
de disparo, a próxima passagem inicia uma execução para o horário atrasado,
registra esse horário como seu `occurrence_time` e calcula o próximo horário
de disparo a partir do relógio atual. As ocorrências intermediárias são
puladas. Use o [preenchimento retroativo](#backfill) quando todas as
ocorrências perdidas precisarem ser executadas.

### Tamanho da passagem e rajadas {#pass-size-and-bursts}

Cada processo do Server executa um loop de manutenção: ele espera 250 ms,
depois esvazia até 100 inícios em buffer e inicia até 100 agendamentos
vencidos, primeiro os de `next_fire_at` mais antigo. O tamanho do lote é
fixo. As passagens de agendamento são serializadas entre os nós do Server,
então adicionar nós não aumenta a vazão. Uma rajada de `N` agendamentos
vencidos ao mesmo tempo dispara em até `ceil(N / 100)` passagens, na ordem de
vencimento.

Um início que o Server recusa é registrado como falha, e o agendamento passa
para a próxima ocorrência. Um agendamento cuja especificação não pode ser
avaliada continua vencido e é tentado novamente a cada passagem. Configure
alertas para as métricas de operador `schedules.missed`,
`schedules.oldest_overdue_at` e `schedules.max_overdue_ms`, e para aumentos
em `schedules.failures_total`.

### Jitter {#jitter}

Agendamentos que compartilham uma expressão cron disparam todos no mesmo
instante. Defina `jitter_seconds` para atrasar cada disparo por uma
quantidade aleatória de 0 até esse número de segundos. O atraso é sorteado
novamente sempre que o próximo horário de disparo é calculado: após um
disparo, uma retomada ou uma atualização. O preenchimento retroativo ignora
o jitter e usa os horários exatos das ocorrências.

### Máximo de execuções {#max-runs}

Com `max_runs`, o agendamento faz a contagem regressiva dos inícios
restantes. Após o último, o Server exclui o agendamento e registra
`ScheduleDeleted` com o motivo `max_runs_exhausted`.

### Disparos ignorados {#skip-tracking}

Um disparo que não inicia nenhuma execução registra `ScheduleTriggerSkipped`
com um motivo: `overlap_policy_skip`, `buffer_full`,
`status_not_triggerable` (o agendamento está pausado ou excluído),
`remaining_actions_exhausted` ou `already_fired_occurrence` (a execução
dessa ocorrência já foi iniciada). A descrição mostra a contagem de disparos
ignorados e o último motivo.

## Preenchimento retroativo {#backfill}

O preenchimento retroativo inicia uma execução para cada ocorrência da
especificação em uma janela passada, por exemplo após uma pausa, uma
indisponibilidade ou uma criação tardia. Cada ocorrência usa seu horário
exato, sem jitter. A política de sobreposição vale para cada ocorrência,
exceto que `buffer_one` e `buffer_all` atuam como `allow_all`, porque um
preenchimento retroativo deve iniciar cada ocorrência em vez de colocá-la em
fila. Você pode passar uma política para todo o preenchimento retroativo.
Uma janela com mais de 10.000 ocorrências é recusada com
`422 backfill_range_too_large`, e um preenchimento retroativo para quando
`max_runs` se esgota.

| SDK | Preenchimento retroativo |
| --- | --- |
| Go | `handle.Backfill(ctx, start, end, client.ScheduleOverlapAllowAll)` |
| PHP | `$handle->backfill('2026-11-01T00:00:00Z', '2026-11-04T00:00:00Z')` |
| Python | `await handle.backfill(start_time="2026-11-01T00:00:00Z", end_time="2026-11-04T00:00:00Z")` |
| TypeScript | `await handle.backfill(start, end)` com valores `Date` |
| CLI | `dw schedule:backfill nightly-report --start-time=... --end-time=...` |

## IDs de execução {#run-ids}

Uma execução iniciada para uma ocorrência, por um disparo ao vivo, um
preenchimento retroativo ou um início em buffer, recebe um ID de workflow
determinístico:

```text
schedule.ns:{namespace hash}:{schedule ID length}:{schedule ID}:backfill:{occurrence}
```

- `{namespace hash}` são os primeiros 32 caracteres hexadecimais do SHA-256
  do namespace.
- `{schedule ID length}` é o comprimento em bytes do ID do agendamento.
- `{occurrence}` é o horário da ocorrência em segundos Unix. O sufixo é
  `backfill` para todas as ocorrências, não apenas para os preenchimentos
  retroativos.
- Se o ID inteiro passar de 191 caracteres, ou se o ID do agendamento tiver
  um caractere fora de `[A-Za-z0-9._:-]`, a parte
  `{schedule ID length}:{schedule ID}` passa a ser
  `h:{SHA-256 of the schedule ID}`.

Por exemplo, o agendamento `nightly` no namespace `default`, disparando em
2026-11-18 09:00 UTC, inicia
`schedule.ns:37a8eec1ce19687d132fe29051dca629:7:nightly:backfill:1794992400`.
Como o ID é derivado da ocorrência, a mesma ocorrência nunca inicia duas
vezes. Um disparo manual não tem ocorrência e recebe um ID gerado.

## Leia a ocorrência no código de workflow {#reading-the-occurrence}

Um agendamento passa a mesma entrada para todas as execuções. Para saber a
qual ocorrência uma execução corresponde, leia a origem do agendamento no
código de workflow. Ela vem do próprio evento `ScheduleTriggered` da
execução, então é a mesma em cada replay e não varia com o jitter, com
atrasos do Server ou com inícios em buffer. O horário da ocorrência fica
vazio para um disparo manual, e a origem fica vazia para uma execução que
nenhum agendamento iniciou.

| SDK | Origem do agendamento |
| --- | --- |
| Go | `origin, ok := workflow.ScheduleOriginOf(ctx)`, com `ScheduleID`, `OccurrenceTime` e `TriggerNumber` |
| PHP | `$context->scheduleOrigin()` devolve um `ScheduleOrigin` com `scheduleId`, `occurrenceTime` e `triggerNumber`, ou `null` |
| Python | `ctx.schedule_origin` tem `schedule_id`, `occurrence_time` e `trigger_number`, ou é `None` |
| Rust | `ctx.schedule_origin()?` devolve `Option<ScheduleOrigin>` com `schedule_id`, `occurrence_time` e `trigger_number` |
| TypeScript | `ctx.scheduleOrigin()` devolve um `ScheduleOrigin` com `scheduleId`, `occurrenceTime` e `triggerNumber`, ou `null` |

Por exemplo, um relatório diário pode cobrir as 24 horas anteriores ao
horário da sua ocorrência, de modo que um preenchimento retroativo de três
meias-noites passadas gera três relatórios diferentes, mesmo que as três
execuções comecem agora. Uma execução que continua como novo mantém sua
origem: o Server copia o evento `ScheduleTriggered` para a nova execução.

## Histórico {#history-event-types}

A execução que um agendamento inicia registra `ScheduleTriggered` com
`schedule_id`, `overlap_policy`, `trigger_number`, `cron_expression`,
`timezone` e `occurrence_time`.

O fluxo de auditoria do agendamento, lido com a rota de histórico, registra
cada mudança de ciclo de vida com um número de sequência que começa em 1:

| Evento | Quando |
| --- | --- |
| `ScheduleCreated` | O agendamento foi criado. |
| `SchedulePaused`, `ScheduleResumed` | Ele foi pausado ou retomado. |
| `ScheduleUpdated` | Sua especificação, ação ou políticas mudaram. |
| `ScheduleTriggered` | Ele iniciou uma execução. |
| `ScheduleTriggerSkipped` | Um disparo não iniciou nenhuma execução. |
| `ScheduleDeleted` | Ele foi excluído ou esgotou `max_runs`. |

Os agendamentos pertencem a um namespace: o mesmo ID de agendamento em dois
namespaces nomeia dois agendamentos, e as execuções deles recebem IDs
diferentes.
