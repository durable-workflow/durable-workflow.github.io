---
sidebar_position: 5
description: Os limites por execução que o Durable Workflow Server impõe a trabalho pendente, payloads, memo, atributos de busca, transações de histórico e tamanho de requisição, suas configurações e como cada recusa é informada.
---

# Limites estruturais {#structural-limits}

Os limites estruturais restringem o que uma execução de workflow pode conter
ou gravar de uma só vez. Eles protegem o Server contra fan-out ilimitado,
payloads grandes demais e inchaço de metadados. O Server verifica cada
limite no ponto em que o trabalho entra, antes de registrar qualquer coisa,
e informa uma recusa com um tipo de limite legível por máquina, o valor
atual e o limite configurado.

## Limites e configurações {#limits-and-settings}

| Tipo de limite | Padrão | Configuração | O que ele limita |
| --- | --- | --- | --- |
| `pending_activity_count` | 2.000 | `DW_V2_LIMIT_PENDING_ACTIVITIES` | Atividades pendentes ou em execução em uma execução |
| `pending_child_count` | 1.000 | `DW_V2_LIMIT_PENDING_CHILDREN` | Workflows filhos abertos em uma execução |
| `pending_timer_count` | 2.000 | `DW_V2_LIMIT_PENDING_TIMERS` | Temporizadores pendentes em uma execução |
| `pending_signal_count` | 5.000 | `DW_V2_LIMIT_PENDING_SIGNALS` | Sinais recebidos que a execução ainda não aplicou |
| `pending_update_count` | 500 | `DW_V2_LIMIT_PENDING_UPDATES` | Atualizações aceitas que a execução ainda não fechou |
| `payload_size` | 2 MiB | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | Um payload serializado |
| Aninhamento de um payload | 1.024 níveis | Fixo | Listas e maps uns dentro dos outros em um payload |
| `memo_size` | 256 KiB | `DW_V2_LIMIT_MEMO_SIZE_BYTES` | O map de memo codificado de uma execução |
| `history_transaction_size` | 5.000 eventos | `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | Eventos de histórico que uma conclusão de tarefa de workflow grava |
| `history_transaction_bytes` | 128 MiB | `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | Bytes de histórico que uma conclusão de tarefa de workflow grava; o padrão é quatro vezes o limite de tamanho da conclusão |
| `history_transaction_rows` | 20.000 | `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` | Linhas que uma conclusão de tarefa de workflow grava |
| Tamanho de grupo paralelo | 1.000 | Fixo | Membros de um grupo paralelo |

Um valor de `0` ou menor desativa esse limite. Memo e atributos de busca também têm os limites fixos
abaixo.

Uma execução não tem um limite fixo de eventos de histórico, mas cada passo de uma
execução longa demora mais. O Server recomenda
[continue-as-new](../features/continue-as-new.md) aos 5.000 eventos
(`DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD`) ou aos 5 MiB de histórico
(`DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`). O melhor é continuar após um número fixo de
passos; consulte
[Orçamento de histórico](../features/continue-as-new.md#history-budget).

## Imposição {#enforcement}

### Atividades, filhos e temporizadores pendentes {#pending-activities-children-and-timers}

Quando a conclusão de uma tarefa de workflow agendaria uma atividade, um
workflow filho ou um temporizador enquanto a execução já está no limite, o
Server recusa a conclusão inteira com `422`,
`reason: "structural_limit_exceeded"`, `limit_kind`, `current_value` e
`configured_limit`. Nada dessa conclusão é registrado. Fazer o replay da
tarefa produz os mesmos comandos, então a recusa se repete: mantenha o
fan-out limitado, por exemplo processando os itens em lotes e esperando cada
lote antes de agendar o próximo, ou movendo o trabalho para workflows
filhos.

### Sinais e atualizações pendentes {#pending-signals-and-updates}

Um sinal enviado a uma execução que já contém `pending_signal_count` sinais
recebidos é recusado com `409` e `reason: "structural_limit_exceeded"`. Uma
atualização enviada a uma execução que contém `pending_update_count`
atualizações aceitas é rejeitada com `structural_limit_exceeded`,
`structural_limit_kind`, `structural_limit_value` e
`structural_limit_configured`. A execução permanece aberta, e quem chama
pode tentar de novo quando o workflow tiver alcançado o atraso.

Um sinal ou uma atualização rejeitados que foram enviados com um
`request_id` mantêm essa rejeição: reutilizar a chave devolve a rejeição
original, mesmo depois que houver capacidade livre. Use uma nova chave para
uma nova tentativa. Consulte
[chaves de comando](../polyglot/server-api-reference.md#command-keys).

Mantenha menos de cerca de 4.900 [mensagens de fluxo](../features/message-streams.md)
esperando por uma execução. Um workflow em Go pode ler todas em uma única tarefa e grava um
evento para cada uma, e uma conclusão pode gravar no máximo 5.000 eventos
(`history_transaction_size`).

### Tamanho do payload {#payload-size}

`payload_size` limita um payload serializado, 2 MiB por padrão:

- Um sinal cujos argumentos ultrapassam o limite é recusado com `409` e
  `structural_limit_exceeded`, e uma atualização é rejeitada com
  `structural_limit_exceeded`.
- Um resultado de atividade acima do limite faz a atividade falhar sem
  retentativa, com `failure_category = structural_limit`.
- Todo corpo de requisição também é limitado por `DW_MAX_PAYLOAD_BYTES`,
  então um início ou um argumento de comando maior que isso é recusado na
  [fronteira da requisição](#server-request-boundary-limits).

Para ficar dentro do limite, armazene dados grandes em outro lugar e passe
uma referência, como descreve
[Passando dados](../defining-workflows/passing-data.md#keep-payloads-small),
ou habilite o
[armazenamento externo de payloads](../features/external-payload-storage.md)
no namespace. O SDK então envia os payloads acima do limiar do namespace e
registra no histórico um envelope de referência verificável, de modo que o
limite mede a referência, não os bytes.

### Tamanho do memo {#memo-size}

O memo de uma execução tem limites fixos: no máximo 100 chaves, cada valor
com até 10.240 bytes quando codificado e 65.536 bytes no total. `memo_size`
mede o map codificado, incluindo as chaves, e só pode tornar o total mais
restrito. Com seu padrão de 256 KiB, o total fixo se aplica primeiro.
Um valor pode aninhar no máximo 24 listas e maps.

Um início, ou um comando `upsert_memo` vindo do código de workflow, é
verificado contra o memo que a gravação deixaria na execução, antes que
qualquer coisa seja gravada. Um memo acima de `memo_size` é recusado com
`422`, `reason: "structural_limit_exceeded"` e `limit_kind: "memo_size"`; um
que viole um limite fixo é recusado com `422` e
`workflow_memo_validation_failed`. Consulte [Memo](../features/memo.md).

### Tamanho da transação de histórico {#history-transaction-size}

Uma conclusão de tarefa de workflow grava os eventos, os bytes e as linhas
de histórico de todos os seus comandos em uma única transação. Uma conclusão
acima de qualquer limite de transação de histórico é recusada com `409`,
`reason: "history_transaction_limit_exceeded"`, `limit_kind`,
`current_value` e `configured_limit`, e nada dela é registrado. Os eventos
lidos durante o replay não contam; apenas os novos eventos contam.

Isso detecta um workflow que agenda milhares de operações em uma única
tarefa. Processe lotes grandes em blocos limitados, para que cada bloco seja
registrado por uma tarefa de workflow separada.

### Tamanho dos atributos de busca {#search-attribute-size}

Os atributos de busca têm limites fixos: no máximo 100 atributos em uma
execução, valores string com até 2.048 caracteres, valores keyword e
keyword-list com até 255 caracteres e 65.536 bytes no total. Em um início,
cada chave é limitada a `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` bytes (128) e
cada valor string a `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` (2.048). Um
namespace pode registrar no máximo `DW_MAX_SEARCH_ATTRIBUTES` atributos
personalizados (100).

Um início ou um comando `upsert_search_attributes` é verificado antes que
qualquer coisa seja gravada, e um valor inválido é recusado com `422` e os
campos que falharam. Consulte [Atributos de busca](../features/search-attributes.md).

## O que acontece com uma execução em um limite {#failure-taxonomy}

A execução continua aberta. Se o Server recusa os passos de uma tarefa de workflow por causa
de um limite, o worker informa a tarefa como falha, com o limite e o que a tarefa
precisava. O Server tenta de novo sozinho, e
[a execução diz o que está errado](../monitoring.md#invalid-step). Cada tentativa precisa do
mesmo tanto, então corrija o código do workflow, por exemplo com lotes menores. A execução
então continua de onde está.

Um resultado de atividade acima do limite de payload é diferente: ele faz a atividade falhar
com `failure_category = structural_limit`, e o workflow o recebe como qualquer outra falha
de atividade.

## Limites na fronteira de requisição do Server {#server-request-boundary-limits}

O Server também limita cada requisição HTTP antes de qualquer uma das
verificações acima. Um corpo acima de `DW_MAX_PAYLOAD_BYTES` (2 MiB) é
recusado com `413` e `reason: "payload_too_large"`, e limites de campo como
o [ID de workflow de 128 caracteres](../defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id)
são recusados com `422`. Os valores atuais são publicados em `limits` em
`GET /api/cluster/info`. Consulte a
[referência de requisições do Server](../polyglot/server-config-reference.md#server-request-boundary-limits)
e os [limites de campo dos comandos de worker](../polyglot/server-config-reference.md#native-worker-command-name-limits).

### Tamanho da conclusão de tarefa de workflow {#workflow-task-completion-size}

Uma conclusão de tarefa de workflow pode ter 16 vezes
`DW_MAX_PAYLOAD_BYTES`, 32 MiB por padrão, e o Server anuncia o valor exato
como `limits.max_workflow_task_completion_bytes`. Uma conclusão maior é
recusada com `413` e `limit_kind: "workflow_task_completion_bytes"` antes
que qualquer coisa seja registrada. Os argumentos de cada comando ainda
precisam respeitar o limite por payload. Consulte
[Tamanho da conclusão de tarefa de workflow](../polyglot/server-config-reference.md#workflow-task-completion-size)
para saber como ficar dentro do limite.
