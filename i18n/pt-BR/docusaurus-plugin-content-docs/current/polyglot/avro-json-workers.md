---
title: Workers com Avro JSON e workers estritos somente JSON
sidebar_label: Workers com Avro JSON
description: Execute um worker leve que lê e escreve Avro JSON em vez de Avro binário, e um worker estrito que nunca recebe Avro binário.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - worker com Avro JSON
  - worker somente JSON
  - worker estrito
  - worker sem biblioteca Avro
---

# Workers com Avro JSON e workers estritos somente JSON {#avro-json-and-strict-json-only-workers}

Todo payload no Durable Workflow é um valor do
[schema Avro Value](/docs/polyglot/avro-value-protocol/) fixo. Os SDKs oficiais
enviam e recebem esse valor como Avro binário, `{"codec":"avro","blob":"…"}`, a menos
que [adiram ao Avro JSON](#first-party-sdks). Um
worker leve, como um script em uma linguagem sem biblioteca Avro, pode usar os
mesmos valores escritos como Avro JSON:

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

O Server nativo 3.55.0 e posteriores atendem dois tipos desses workers:

- Um **worker com adesão** pede Avro JSON e escreve Avro JSON. O Server envia
  binário sempre que uma resposta não pode ser convertida, então esse worker
  ainda precisa conseguir decodificar Avro binário.
- Um **worker estrito** nunca recebe Avro binário. O Server envia Avro JSON a
  ele, ou não envia nada e deixa a tarefa para um worker que lê binário. Um
  worker estrito não precisa de nenhuma biblioteca Avro.

Armazenamento, histórico, exportações e replay continuam em binário nos dois
casos. O Server converte no limite HTTP e armazena os mesmos bytes que um SDK teria
escrito, com todo mapa na ordem em que seu writer o enviou. Veja
[Ordem dos mapas](#map-order).

## Gerar um script com `dw scaffold` {#dw-scaffold}

O caminho mais rápido para um worker estrito é deixar que o `dw` 2.39.0 ou
posterior o escreva, em bash ou em Python só com a biblioteca padrão:

```bash
dw scaffold worker --lang=python --kind=activity --type=greet --queue=demo
dw scaffold worker --lang=bash --kind=workflow --type=greeting --queue=demo
dw scaffold client --lang=python --type=greeting --queue=demo
```

Você edita uma única função, `handle()`. O resto do script segue as regras desta
página: ele se registra como worker estrito, verifica a confirmação a cada
registro, renova seu lease enquanto uma atividade é executada e espera mais a
cada vez que precisa se registrar de novo. Os scripts precisam do Server nativo
3.74.0 ou posterior com as configurações abaixo ativadas, como já vêm em
`dw server:start-dev`. Um script indica qualquer configuração que esteja
desativada. Veja
[Workers e clientes sem SDK](/docs/polyglot/cli-reference/#scaffold) para
conhecer todas as opções.

Continue lendo para escrever um worker em outra linguagem ou para entender por
que os scripts fazem o que fazem.

## Chaves e capacidades {#switches-and-capabilities}

Cada chave é uma configuração de inicialização do Native. Todas vêm desativadas
por padrão e aceitam `true`, `false`, `1` ou `0`. Qualquer outro valor impede a
inicialização, assim como uma chave ativada sem as chaves de que depende.

| Configuração | Desde | O que ativa | Requer |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` | 3.43.0 | `task.arguments` da atividade como Avro JSON em um poll provisório de atividade. | — |
| `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED` | 3.55.0 | Avro JSON no que um worker de atividade escreve: o `result` da conclusão, o `failure.details` da falha e os `details` do heartbeat. | — |
| `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` | 3.55.0 | Workers estritos de atividade. | As duas chaves de atividade acima |
| `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` | 3.55.0 | Avro JSON em todo payload que um worker de workflow escreve: comandos de conclusão e de checkpoint da tarefa de workflow, o resultado e os comandos da continuação de atividade e o `result_envelope` da consulta. | — |
| `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED` | 3.55.0 | Todo payload de uma resposta de tarefa de workflow como Avro JSON: polls, páginas de histórico, tarefas de consulta e de validação de atualização, polls embutidos e histórico de continuação. | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` |
| `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` | 3.55.0 | Workers estritos de workflow. | As duas chaves de workflow acima |

Um worker adere com flags simples no array `capabilities` de
`POST /api/worker/register`:

| Flag | Significado |
| --- | --- |
| `avro_json_activity_arguments_v2` | Enviar argumentos de atividade como Avro JSON, com todo mapa na ordem armazenada. Usada junto com `activity_delivery_release_v1`, o contrato de entrega provisória. |
| `avro_json_workflow_task_responses_v2` | Enviar respostas de tarefas de workflow como Avro JSON, com todo mapa na ordem armazenada. |
| `avro_json_activity_arguments_v1`, `avro_json_workflow_task_responses_v1` | As mesmas projeções, de Servers anteriores à versão 2. |
| `avro_json_strict_v1` | Nunca enviar Avro binário a este worker. |

As escritas não precisam de flag: com uma chave de entrada ativada, o Server
aceita um envelope `avro-json` nesses membros vindo de qualquer worker
autenticado. Com a chave ativada e a autenticação exigida, a descoberta do
cluster (`GET /api/cluster/info`) anuncia `avro_json_activity_worker_input_v1`
e `avro_json_workflow_worker_input_v1` em `capabilities`, e os
descritores `avro_json_activity_arguments` e `avro_json_workflow_task_responses`
em `worker_protocol.server_capabilities`. Um Server que anuncia a versão 2
também anuncia a versão 1, e um worker lista uma flag da versão 2 somente
quando o descritor dela é anunciado. O modo estrito não tem membro de
descoberta. A resposta de registro é a única resposta em que um worker se
baseia.

### Entrada do cliente {#client-input}

Outras chaves admitem Avro JSON de clientes que enviam sinais, atualizações e
mensagens de stream. Elas são independentes das chaves de worker e entre si.

| Configuração | Desde | Rota e membro | Membro de descoberta |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` | 3.53.0 | `input` em `POST /api/workflows/{id}/signal/{name}` | `avro_json_signal_input_v1` |
| `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` | 3.54.0 | `input` em `POST /api/workflows/{id}/runs/{runId}/signal/{name}` | `avro_json_selected_run_signal_input_v1` |
| `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` | 3.54.0 | `signal_input` em `POST /api/workflows/{id}/signal-with-start/{name}`. O `input` de início continua binário. | `avro_json_signal_with_start_input_v1` |
| `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` | 3.56.0 | `input` em `POST /api/workflows/{id}/update/{name}` e `POST /api/workflows/{id}/runs/{runId}/update/{name}` | `avro_json_update_input_v1` |
| `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` | 3.56.0 | `input` em `POST /api/workflows/{id}/message-streams/{stream}/messages` | `avro_json_message_stream_input_v1` |

Cada membro de descoberta aparece em `capabilities` somente enquanto sua chave
está ativada e a autenticação é exigida. Sem ele, envie Avro binário nessa
rota. O chamador deve se autenticar como operador ou administrador. O driver
de autenticação `none` recebe `403 avro_json_requires_identity`.

- **Chaves.** Sinais e atualizações precisam de um `request_id`. Uma mensagem
  de stream é identificada por seu `message_id`.
- **Recusas.** Entradas malformadas, com nomes duplicados e com membros
  repetidos são recusadas com `422` antes que algo seja gravado.
- **Repetições.** Sinais e atualizações comparam valores tipados, então uma
  repetição em qualquer codificação, com os mapas em qualquer ordem, devolve o
  recibo original. Uma mensagem de stream compara os bytes
  armazenados: Avro JSON e binário com a mesma ordem de mapa são a mesma
  mensagem, mas o mesmo mapa em outra ordem sob o mesmo `message_id` resulta
  em `409 message_identity_conflict`, em qualquer codificação.
- **Sinal com início.** A chave abrange o nome do sinal, os argumentos tipados
  do sinal e o tipo de workflow, nunca a entrada de início. Uma repetição com
  outra entrada de início devolve os recibos originais, e a execução mantém
  sua primeira entrada. Use um novo `request_id` para um início diferente.

## Ordem dos mapas {#map-order}

A ordem armazenada de um mapa é a ordem em que seu writer o enviou, em
qualquer codificação. Um blob binário é armazenado como foi enviado. O Avro
JSON é armazenado com as entradas de cada mapa na ordem dos membros do objeto
JSON, em todos os níveis. Toda resposta em Avro JSON escreve os membros de cada
mapa na ordem das entradas do binário armazenado.

Assim, um workflow que registra um efeito colateral ou o resultado de uma
atividade local `{"b": 1, "a": 2}` lê `b` primeiro em todo replay, por um
worker binário ou por um worker Avro JSON. Uma execução pode passar de um para
o outro, em uma frota mista ou após uma reversão, e seus mapas mantêm uma
única ordem.

- **Leitura.** Mantenha os membros na ordem recebida. O módulo `json` do
  Python e o `json_decode` do PHP fazem isso. Um worker que converte Avro JSON
  de volta para binário escreve os membros nessa ordem e recupera os bytes
  armazenados.
- **Escrita.** Envie os membros na ordem do seu mapa. Não os ordene.
- **Versão 2.** Os descritores `avro_json_workflow_task_responses_v2` e
  `avro_json_activity_arguments_v2` são a promessa do Server de manter essa
  ordem, nos dois sentidos. Registre as flags da versão 2 quando elas forem
  anunciadas. Servers até o Native 3.56.0 escreviam a entrada Avro JSON na
  ordem de chaves UTF-8, então, nesses Servers, um worker cujos mapas mantêm a
  ordem de inserção deve escrever como binário os valores que lê de volta em
  processo, como resultados de efeito colateral e de atividade local.
- **JSON simples.** A ordem vale para envelopes de payload. O `output` em JSON
  simples de `GET /api/workflows/{id}` ordena as chaves dos mapas.
- **Repetições.** Uma repetição deve enviar seus mapas na ordem da primeira
  requisição: mensagens de stream e conclusões de tarefas de workflow comparam
  os bytes armazenados.

## Três condições {#three-gates}

Um worker recebe Avro JSON, ou é tratado como estrito, somente quando as três
condições valem:

1. **A chave do Server** daquela superfície está ativada.
2. **O worker se autentica** com uma credencial de worker, operador ou admin.
   Com o driver de autenticação `none`, nada é convertido, e um registro
   estrito é recusado.
3. **A linha de registro guarda a flag** para a encarnação atual, e a
   requisição leva o `registration_token` desse registro em seu corpo JSON.
   Uma requisição sem o token recebe resposta em binário, e o poll de um worker
   estrito sem ele é recusado.

Nada mais cria essa autorização: nenhum cabeçalho de requisição, resultado de
descoberta, recibo de poll salvo ou digest de capacidades.

## Registrar um worker estrito {#registering-a-strict-worker}

As flags de que um registro estrito precisa dependem do que ele executa:

| O registro lista | Flags |
| --- | --- |
| Apenas tipos de atividade | `avro_json_strict_v1`, `avro_json_activity_arguments_v2` (ou `_v1`), `activity_delivery_release_v1` |
| Apenas tipos de workflow | `avro_json_strict_v1`, `avro_json_workflow_task_responses_v2` (ou `_v1`) |
| Ambos | As quatro, e as duas chaves estritas ativadas |

Um Server anterior à versão 2 recusa com `missing_capability` um registro
estrito que lista apenas as flags da versão 2, então o worker nunca faz poll
em um Server que possa ordenar seus mapas.

Um registro estrito só é aceito quando o Server consegue cumprir sua promessa
em toda rota que esse tipo de worker usa. Caso contrário, o Server responde
`409` com `reason: "avro_json_strict_unavailable"`, não grava nenhum registro e
indica a condição em `detail`:

| `detail` | Condição |
| --- | --- |
| `strict_switch_off` | A chave estrita de que o registro precisa está desativada. |
| `identity_required` | O driver de autenticação `none` está em uso. |
| `workflow_phase_reserved` | O registro lista tipos de workflow e apenas a chave estrita de atividade está ativada. |
| `missing_capability` | Falta uma flag da tabela acima. |
| `task_delivery_offers_unsupported` | As flags incluem `task_delivery_offers`. Ofertas entregam binário. |
| `worker_sessions_unsupported` | O manifesto de capacidades declara `worker_sessions` como suportado. A entrega por sessão não tem forma em Avro JSON. |

Uma resposta de registro aceito traz a confirmação estrita. Com apenas a chave
estrita de atividade ativada, ela é:

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 1, "phase": "activity"}}
```

Com a chave estrita de workflow ativada, ela é a versão 2. `phase` é `workflow`
quando o registro lista tipos de workflow e `activity` caso contrário, e
`phases` lista todas as fases que este Server atende:

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 2, "phase": "workflow", "phases": ["activity", "workflow"]}}
```

**Não faça polling se a resposta não trouxer essa confirmação**, com
`capability` igual a `avro_json_strict_v1`. Verifique-a em todo registro,
inclusive em um novo registro depois de um reinício do Server ou de uma
implantação gradual. A lista `capabilities` da resposta não é uma confirmação:
todo Server devolve as flags que guardou, inclusive um Server mais antigo que
nunca ouviu falar do modo estrito e enviaria binário. Um Server mais antigo não
envia o membro `avro_json_strict`, então um worker que segue esta regra para
antes que qualquer payload binário possa chegar.

## O que um worker estrito pode esperar {#what-a-strict-worker-can-expect}

**Nunca binário.** Todo payload em toda resposta é
`{"codec":"avro-json","value":…}`. Mesmo assim, um worker deve ler `codec` em
cada payload. Se algum dia um vier em binário, por exemplo depois de um
downgrade, ele não deve decodificá-lo. Teste `codec`, não a presença de uma
chave `blob`, porque um mapa nos seus próprios dados pode ter uma chave com esse
nome. O worker libera a entrega da atividade com
`POST /api/worker/activity-tasks/{task_id}/release`, que não precisa de
payload, e para de fazer polling.

**Recusas, não falhas.** Uma tarefa que o worker estrito não consegue ler não é
entregue a ele. O Server devolve a entrega à fila sem gastar tentativa, e a
tarefa continua pendente e pronta para qualquer worker capaz de ler binário na
mesma fila. O modo estrito nunca falha, repete, expira nem descarta trabalho do
usuário. Os prazos comuns da tarefa continuam valendo, como valeriam para uma
tarefa que nenhum worker consulta.

- Uma recusa **transitória** (disputa pelo codec, uma leitura de autorização
  que excede o tempo, um registro substituído durante a codificação) deixa a
  tarefa sem marca. Um poll posterior pode entregá-la.
- Uma recusa **determinística** marca a tarefa como inelegível para o modo
  estrito, com um motivo. Polls estritos posteriores a ignoram antes de
  reservar, então ela não é oferecida de novo a um worker estrito. Uma marca de
  orçamento registra os limites com que foi medida. Depois que um operador os
  aumenta, a tarefa volta a ser oferecida aos workers estritos e é marcada de
  novo se ainda não couber.

**Polls retidos.** Um poll recusado não responde na hora. Ele tenta reservar de
novo, ignorando tarefas marcadas, até entregar uma tarefa ou até terminar sua
própria espera (`timeout_seconds`, ou o padrão do Server). Depois de uma recusa
transitória, ele espera um pouco antes de tentar reservar de novo. Uma resposta
vazia é um poll vazio comum, nunca um sinal para fazer polling de novo
imediatamente.

**Tarefas de workflow são verificadas na reserva.** Antes que um worker estrito
de workflow obtenha o lease de uma tarefa de workflow, o Server lê todo o
histórico da execução e verifica se cada payload converte dentro dos limites.
Assim, um worker estrito nunca detém um lease cuja página de histórico
posterior ele não consegue ler. Tarefas de consulta e de validação de
atualização são verificadas da mesma forma, com seus próprios argumentos. Uma
que ele não consegue ler é ignorada sem marca e é respondida por um worker
capaz de ler binário, ou termina no próprio prazo.

**Marcas visíveis.** Uma tarefa inelegível para o modo estrito aparece em três
lugares:

- **Describe.** A entrada de uma atividade em
  `GET /api/workflows/{id}/runs/{runId}/activities` traz
  `"avro_json_strict": {"eligible": false, "reason": "…"}`. A tarefa de workflow
  pronta de uma execução aparece em `GET /api/workflows/{id}/runs/{runId}` como
  `"avro_json_strict": {"workflow_task": {"eligible": false, "reason": "…", "task_id": "…"}}`.
- **Diagnóstico da fila de tarefas.** `GET /api/task-queues/{name}` traz
  `avro_json_strict` com `ineligible_ready_activity_tasks`,
  `ineligible_ready_workflow_tasks` e uma contagem por motivo.
- **Métrica.** `GET /metrics` traz
  `dw_avro_json_strict_declines_total{reason}`, que conta toda recusa,
  transitória (`reason="transient"`) ou determinística.

| `reason` | Causa | O que aumenta o limite |
| --- | --- | --- |
| `arguments_not_inline` | Os argumentos da tarefa são uma referência a payload externo ou outro envelope não inline. | — |
| `arguments_not_value` | Os argumentos não são um único Value inline completo, por exemplo um frame protegido. | — |
| `arguments_over_budget` | O envelope binário ou Avro JSON dos argumentos excede o limite inline, ou a resposta excede `DW_MAX_PAYLOAD_BYTES`. | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` ou `DW_MAX_PAYLOAD_BYTES` |
| `response_over_budget` | A resposta cabe em `DW_MAX_PAYLOAD_BYTES`, mas não no espaço que sobra depois dos cabeçalhos de digest de capacidades do worker. Para uma tarefa de workflow, sua primeira página, reduzida a um evento, ainda não cabe. | `DW_MAX_PAYLOAD_BYTES`, ou cabeçalhos de digest menores |
| `history_not_inline` | Um payload no histórico da execução é uma referência externa ou outro envelope não inline. | — |
| `history_not_value` | Um payload do histórico não é um único Value inline completo, por exemplo um frame protegido. | — |
| `history_over_budget` | Um payload do histórico ou um evento do histórico excede o limite inline ou o orçamento da página de histórico. | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` ou `DW_MAX_PAYLOAD_BYTES` |
| `transient` | Somente na métrica: uma recusa que um poll posterior pode não repetir. | — |

A diferença entre os dois motivos de orçamento importa ao dimensionar limites.
`arguments_over_budget` significa que o próprio payload é grande demais como
Avro JSON. `response_over_budget` significa que o payload cabe, e só a resposta
inteira, com os próprios cabeçalhos de digest do worker, não cabe.

**Outras rotas.**

- Ofertas e sessões de worker são recusadas no registro. Uma reserva para um
  registro estrito que não vem do próprio poll estrito, como um poll de
  atividade embutido em uma conclusão, é recusada com
  `409 avro_json_strict_route_unsupported`.
- Uma página `…/history` de um worker estrito que não pode ser enviada como
  Avro JSON é recusada com `503 avro_json_strict_unavailable`
  (`detail: "projection_unavailable"`). Peça a página de novo.
- Uma conclusão é confirmada primeiro. Se o poll de workflow embutido nela não
  puder ser convertido, a tarefa volta para a fila e a resposta vem sem
  `workflow_poll`. Faça polling normalmente.
- Uma continuação de atividade cuja tarefa de workflow retomada o worker
  estrito não consegue ler é recusada com `reason: "avro_json_projection"`, e o
  resultado da atividade é registrado normalmente. Um histórico de continuação
  que não pode ser convertido responde `eligible: false` com o mesmo motivo.
  Admitir uma atividade registra `ActivityStarted`, então, antes de uma
  continuação da versão 2, um worker estrito lê `history_through_sequence` e
  `history_last_event_id` do histórico de continuação.

Mantenha pelo menos um worker capaz de ler binário em toda fila atendida por
workers estritos. Se uma fila tiver apenas workers estritos, uma tarefa marcada
espera, de forma visível, até que um worker capaz de ler binário faça polling
ou um operador aumente os limites.

## Implantação e reversão {#rollout-and-rollback}

Implante na ordem das dependências:

1. Atualize todos os nós do Server para o Native 3.55.0 ou posterior, com todas
   as chaves desativadas.
2. Ative as chaves de entrada, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED` e
   `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`. Um worker que lê Avro JSON
   precisa conseguir escrevê-lo.
3. Ative as chaves de resposta, `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` e
   `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`. Os workers com adesão passam
   a receber Avro JSON, com fallback para binário.
4. Ative as chaves estritas, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` e
   `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`.
5. Inicie os workers estritos, mantendo um worker capaz de ler binário em cada
   fila.

Cada passo é um reinício com o novo ambiente. A inicialização recusa uma chave
cujos requisitos estão desativados, então um passo não pode ser dado fora de
ordem em um nó. Em um cluster, conclua um passo em todos os nós antes do
próximo: um poll estrito que chega a um nó com a chave desativada é recusado
com `strict_switch_off`, e nada binário é enviado.

Reverta na ordem inversa, reiniciando sobre o mesmo banco de dados:

1. Desative as chaves estritas. Os polls de um registro estrito guardado são
   recusados com `409 avro_json_strict_unavailable` (`strict_switch_off`)
   antes de qualquer reserva, e um registro novo é recusado no registro. As
   marcas continuam nas tarefas e são ignoradas: workers binários reservam
   todas as tarefas, marcadas ou não.
2. Desative as chaves de resposta. Os workers com adesão voltam a receber
   binário.
3. Pare os workers que escrevem Avro JSON e depois desative as chaves de
   entrada. Com uma chave de entrada desativada, um envelope `avro-json` em
   seus membros é recusado com `422` e nada é gravado.

Nenhuma linha precisa ser convertida em nenhuma das direções. Um Server
anterior à 3.55.0 não envia confirmação estrita, então um worker estrito que a
verifica nunca faz polling nele.

## SDKs oficiais {#first-party-sdks}

Os SDKs escrevem e leem Avro binário por padrão. Cada um pode aderir ao Avro
JSON nas rotas que um Server anuncia. Use estas versões ou posteriores:

| SDK | Versão | Opção |
| --- | --- | --- |
| Go | v1.4.0 | `client.Config{AvroJSON: true}` para um cliente e `worker.Config{AvroJSON: true}` para um worker |
| PHP | 3.57.0 | `new Client(..., avroJson: true)`. Um `Worker` usa a configuração do seu cliente. A ponte do Laravel lê `DURABLE_WORKFLOW_AVRO_JSON`, e o bundle do Symfony lê `durable_workflow.avro_json`. |
| Python | 2.49.0 | `Client(..., avro_json=True)`. Um `Worker` usa a configuração do seu cliente. |
| Rust | 5.16.0 | `Client::builder(url).avro_json(true)`. Um `Worker` usa a configuração do seu cliente. |
| TypeScript | 0.1.1 | `avroJson: true` nas opções de um `Client` ou de um `Worker` |

A opção chegou primeiro no Go v1.1.0, no PHP 3.55.0, no Python 2.47.0 e no Rust
5.15.0. O PHP 3.55.0 e o Python 2.47.0 ordenam os mapas das respostas de
tarefas de workflow que leem como Avro JSON, e o PHP 3.55.1 e o Python 2.47.1
leem essas respostas como binário. Atualize-os antes de ativar
`DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`.

Um SDK com adesão faz quatro coisas:

- **Lê a descoberta.** Ele só envia Avro JSON em uma rota cujo membro é
  anunciado: sinais e atualizações com um `request_id`, o `signal_input` do
  sinal com início, o acréscimo de mensagens a streams e as escritas de um
  worker. A entrada de início e os argumentos de consulta não têm chave, então
  continuam em binário. Payloads protegidos e referências externas nunca são
  convertidos. Os SDKs de PHP e Python também mantêm em binário os resultados
  de efeitos colaterais e de atividades locais, porque o código do workflow já
  leu esses valores na sua própria ordem de chaves.
- **Pede respostas em Avro JSON na ordem armazenada.** Cada SDK registra
  `avro_json_workflow_task_responses_v2` quando o Server o anuncia, como fazem
  o Native 3.57.0 e posteriores
  ([Server #1794](https://github.com/durable-workflow/server/issues/1794)). Ele
  converte de volta para binário cada payload Avro JSON que recebe, na ordem em
  que os membros chegaram, então tem os bytes armazenados, como um worker
  binário, antes que o código do workflow, o replay ou as verificações de
  histórico o vejam ([Ordem dos mapas](#map-order)). Servers até o Native
  3.56.0 anunciam só a versão 1 e armazenavam a entrada Avro JSON na ordem de
  chaves ordenada. Neles, os SDKs de PHP e Python, cujos mapas mantêm a ordem
  de inserção, não registram nada e leem binário. Os SDKs de Go e Rust, cujos
  mapas estão sempre ordenados, registram
  `avro_json_workflow_task_responses_v1` no lugar.
- **Pede argumentos de atividade em Avro JSON.** Os argumentos de atividade
  chegam como Avro JSON apenas em um poll provisório de atividade, então isso
  exige a entrega provisória de atividades (`activity_delivery_release_v1`).
  Todo worker de SDK com atividades a negocia por padrão, com a opção ativada
  ou não: Go a partir da v1.4.0, PHP a partir da 3.57.0 e Python a partir da
  2.49.0, como o Rust já fazia. O worker admite cada entrega antes de a
  atividade ser executada. Um worker que está sendo encerrado libera uma entrega
  que não iniciou, e uma reserva sem resposta expira no Server; de qualquer
  forma, o próximo worker a executa como tentativa 1, sem falha nem nova
  tentativa registrada. Com a opção ativada, o SDK então registra
  `avro_json_activity_arguments_v2` onde o Server o anuncia, como fazem o Native
  3.57.0 e posteriores com `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` definido.
  Ele converte os argumentos de volta para binário na ordem dos membros antes
  que a atividade os leia. Em Servers que anunciam só a versão 1, os SDKs de Go
  e Rust registram `avro_json_activity_arguments_v1` e os SDKs de PHP e Python
  não registram nada. Uma atividade lê os mesmos valores que em um worker
  binário. Em PHP e Python, `{"b":1,"a":2}` chega à atividade como `b, a`. Os
  mapas de Go e Rust não têm ordem de membros própria.
- **Faz fallback para binário por conta própria.** Se um payload não pode ser
  convertido localmente, o SDK envia binário. Se um Server responde `422` com
  `unsupported_payload_codec`, por exemplo um nó cuja chave ainda está
  desativada durante uma implantação gradual, o SDK reenvia a mesma requisição
  uma vez como binário, com a mesma chave ou o mesmo lease. Esse `422` não
  gravou nada, então o reenvio é a primeira escrita. Depois disso, a rota
  continua em binário até que o SDK leia a descoberta de novo.

Os workers dos SDKs são workers com adesão, nunca workers estritos. Eles mantêm
seu codec binário, então o fallback binário do Server sempre chega a eles. O
modo estrito é para workers sem biblioteca Avro, como o do exemplo abaixo.

Resultados, históricos e exportações são os mesmos com ou sem a adesão do SDK,
então ativar ou desativar a opção não exige migração e não afeta o replay.

## Exemplo: workers Python só com a biblioteca padrão {#example-standard-library-python-workers}

Esta versão mais curta do que o [`dw scaffold`](#dw-scaffold) escreve mostra as
requisições que um worker estrito faz. Ela deixa de fora a renovação do lease,
as repetições após uma conexão perdida e o encerramento gracioso, então use os
scripts gerados para trabalho real.

Estes workers usam apenas a biblioteca padrão do Python: nenhum módulo `avro`
ou `fastavro`. O worker de atividade executa `greet`. O worker de workflow
executa `greeting`, que agenda `greet` com a entrada do workflow e conclui com o
resultado da atividade. Nenhum dos dois recebe Avro binário. Eles registram as
flags da versão 2, então precisam do Server nativo 3.57.0 ou posterior.

Inicie um Server com todas as chaves ativadas. A imagem publicada guarda seus
dados em SQLite dentro do contêiner:

```bash
docker run --rm -p 8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED=true \
  -e DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED=true \
  %%artifact.serverDockerHubImage%%
```

Salve os helpers compartilhados como `strict_json.py`. Eles convertem entre
valores Python e Avro JSON, e registram um worker somente quando o Server
confirma o modo estrito:

```python
"""Avro JSON helpers and a strict worker's HTTP client, standard library only."""
import http.client
import json
import os
import time
import urllib.parse
import uuid

SERVER = urllib.parse.urlparse(os.environ.get("DW_SERVER_URL", "http://localhost:8080"))
TOKEN = os.environ["DW_AUTH_TOKEN"]
QUEUE = os.environ.get("DW_TASK_QUEUE", "json-only")
P = "durable_workflow.protocol."


def call(path, body):
    """POST a worker-protocol request and return (status, answer)."""
    connection = http.client.HTTPConnection(SERVER.hostname, SERVER.port or 80, timeout=60)
    connection.request("POST", path, body=json.dumps(body), headers={
        "authorization": "Bearer " + TOKEN, "content-type": "application/json",
        "accept": "application/json", "x-namespace": "default",
        "x-durable-workflow-protocol-version": "1.20"})
    response = connection.getresponse()
    raw = response.read().decode()
    return response.status, (json.loads(raw) if raw else None)


def register(body, phase):
    """Register, and refuse to poll without the strict confirmation."""
    # Strict workers declare no worker sessions: their delivery is binary.
    body["capability_manifest"] = {feature: {"supported": False, "minimum_protocol_version": "1.18"}
                                   for feature in ("local_activities", "worker_sessions", "sticky_execution")}
    status, answer = call("/api/worker/register", body)
    assert status == 201, (status, answer)
    confirmation = answer.get("avro_json_strict") or {}
    if confirmation.get("capability") != "avro_json_strict_v1" or confirmation.get("phase") != phase:
        raise SystemExit(f"no strict confirmation, so no poll: {answer}")
    return answer["registration_token"]


def poll(kind, registration, token):
    """Poll once and return (task, token). A stale registration registers again,
    which checks the strict confirmation again."""
    status, answer = call(f"/api/worker/{kind}-tasks/poll", {
        "worker_id": registration["worker_id"], "task_queue": QUEUE, "timeout_seconds": 30,
        "poll_request_id": str(uuid.uuid4()), "registration_token": token})
    assert status == 200, (status, answer)
    if answer.get("poll_status") == "stale_worker_registration":
        time.sleep(5)
        return None, register(registration, kind)
    return answer.get("task"), token


def binary_payloads(node):
    """Paths of binary Avro payloads in an answer. A strict worker gets none."""
    found = []
    if isinstance(node, dict):
        if node.get("codec") == "avro":
            return ["$"]
        for key, value in node.items():
            # The Server describes its features under this key, and some of the
            # descriptions name the codec "avro". They aren't payloads.
            if key != "server_capabilities":
                found += [f"{key}.{path}" for path in binary_payloads(value)]
    elif isinstance(node, list):
        for index, value in enumerate(node):
            found += [f"{index}.{path}" for path in binary_payloads(value)]
    return found


def decode(envelope):
    """An {"codec":"avro-json","value":...} envelope as a Python value."""
    assert envelope["codec"] == "avro-json", envelope
    return _from_datum(envelope["value"])


def _from_datum(datum):
    inner = datum["value"]
    if inner is None:
        return None
    (branch, record), = inner.items()
    kind = branch[len(P):]
    if kind == "BooleanValue":
        return record["boolean"]
    if kind == "LongValue":
        return int(record["long"])
    if kind == "DoubleValue":
        return float(record["double"])
    if kind == "StringValue":
        return record["string"]
    if kind == "BytesValue":
        return record["bytes"].encode("latin-1")
    if kind == "ArrayValue":
        return [_from_datum(item) for item in record["items"]]
    if kind == "MapValue":
        return {key: _from_datum(item) for key, item in record["entries"].items()}
    raise ValueError(f"unknown Value branch {branch}")


def encode(value):
    """A Python value as an {"codec":"avro-json","value":...} envelope."""
    return {"codec": "avro-json", "value": _to_datum(value)}


def _to_datum(value):
    if value is None:
        return {"value": None}
    if isinstance(value, bool):
        return {"value": {P + "BooleanValue": {"boolean": value}}}
    if isinstance(value, int):
        return {"value": {P + "LongValue": {"long": value}}}
    if isinstance(value, float):
        return {"value": {P + "DoubleValue": {"double": value}}}
    if isinstance(value, str):
        return {"value": {P + "StringValue": {"string": value}}}
    if isinstance(value, bytes):
        return {"value": {P + "BytesValue": {"bytes": value.decode("latin-1")}}}
    if isinstance(value, (list, tuple)):
        return {"value": {P + "ArrayValue": {"items": [_to_datum(item) for item in value]}}}
    if isinstance(value, dict):
        return {"value": {P + "MapValue": {"entries": {str(key): _to_datum(item) for key, item in value.items()}}}}
    raise TypeError(f"{type(value).__name__} has no Value branch")
```

Salve o worker de atividade como `activity_worker.py`:

```python
"""A strict activity worker: it never receives binary Avro."""
import uuid

from strict_json import QUEUE, binary_payloads, call, decode, encode, poll, register

registration = {
    # One ID per process. Two processes that share one take each other's work.
    "worker_id": f"json-only-activities-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": [], "supported_activity_types": ["greet"],
    "capabilities": ["avro_json_strict_v1", "avro_json_activity_arguments_v2", "activity_delivery_release_v1"],
}
token = register(registration, phase="activity")
print("registered for greet", flush=True)

while True:
    task, token = poll("activity", registration, token)
    if not task:
        continue  # an empty answer is an ordinary empty poll
    path = f"/api/worker/activity-tasks/{task['task_id']}"
    fence = {"lease_owner": task["lease_owner"], "activity_attempt_id": task["activity_attempt_id"],
             "registration_token": token}
    if binary_payloads(task):
        # Never decode binary: release the delivery and stop polling.
        call(path + "/release", fence)
        raise SystemExit("binary payload: released and stopped")
    status, admitted = call(path + "/admit", fence)
    assert status == 200, (status, admitted)
    name, = decode(task["arguments"])
    status, done = call(path + "/complete", {**fence, "result": encode(f"Hello, {name}!")})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["activity_type"], "for", name, flush=True)
```

Salve o worker de workflow como `workflow_worker.py`:

```python
"""A strict workflow worker: it reads and writes Avro JSON only."""
import uuid

from strict_json import QUEUE, binary_payloads, call, poll, register

registration = {
    "worker_id": f"json-only-workflows-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": ["greeting"], "supported_activity_types": [],
    "capabilities": ["avro_json_strict_v1", "avro_json_workflow_task_responses_v2"],
}
token = register(registration, phase="workflow")
print("registered for greeting", flush=True)


def history(task):
    """Every history event of the task, following the page token."""
    events, page_token = list(task.get("history_events", [])), task.get("next_history_page_token")
    while page_token:
        status, page = call(f"/api/worker/workflow-tasks/{task['task_id']}/history", {
            "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
            "next_history_page_token": page_token, "registration_token": token})
        assert status == 200 and not binary_payloads(page), (status, page)
        events += page["history_events"]
        page_token = page.get("next_history_page_token")
    return events


while True:
    task, token = poll("workflow", registration, token)
    if not task:
        continue
    assert not binary_payloads(task), "a strict worker is never sent binary"
    completed = [event for event in history(task) if event["event_type"] == "ActivityCompleted"]
    if completed:
        # The activity's result is already an Avro JSON envelope: return it.
        commands = [{"type": "complete_workflow", "result": completed[-1]["payload"]["result"]}]
    else:
        # The workflow's arguments are already Avro JSON: pass them on.
        commands = [{"type": "schedule_activity", "activity_type": "greet", "arguments": task["arguments"]}]
    status, done = call(f"/api/worker/workflow-tasks/{task['task_id']}/complete", {
        "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
        "commands": commands, "registration_token": token})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["workflow_id"], "with", commands[0]["type"], flush=True)
```

Execute cada worker em seu próprio terminal, no diretório que contém os três
arquivos:

```bash
export DW_AUTH_TOKEN=dev-token
python3 activity_worker.py
```

```bash
export DW_AUTH_TOKEN=dev-token
python3 workflow_worker.py
```

`DW_SERVER_URL` (padrão `http://localhost:8080`) e `DW_TASK_QUEUE` (padrão
`json-only`) selecionam outro Server ou outra fila. Inicie um workflow e leia o
resultado:

```bash
curl -sS -X POST http://localhost:8080/api/workflows \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2' \
  -H 'Content-Type: application/json' \
  -d '{"workflow_id":"hello-ada","workflow_type":"greeting","task_queue":"json-only","input":["Ada"]}'

curl -sS http://localhost:8080/api/workflows/hello-ada \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2'
```

O `status` da execução é `completed` e seu `output` é `Hello, Ada!`. Os workers
imprimem:

```text
registered for greet
completed greet for Ada
```

```text
registered for greeting
completed hello-ada with schedule_activity
completed hello-ada with complete_workflow
```

Um worker de workflow real reproduz todo o histórico em cada tarefa, como faz
um SDK. Este apenas procura o resultado da atividade, o que basta para um
workflow de dois passos.

## Contratos {#contracts}

O repositório do Server guarda os contratos normativos:

- [Modo estrito do Avro JSON](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)
- [Argumentos em Avro JSON em polls provisórios de atividade](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-activity-poll.md)
- [Respostas de tarefas de workflow em Avro JSON](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-workflow-task-responses.md)
- [Entrada de Avro JSON](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-ingress.md), para entradas de workers, sinais, atualizações e streams

## Guias relacionados {#related-guides}

- [Protocolo de workers](/docs/polyglot/worker-protocol/) define os polls,
  leases e conclusões que esses workers usam.
- [Protocolo Avro Value](/docs/polyglot/avro-value-protocol/) define o schema
  Value que as duas codificações carregam.
- [Referência de configuração do Server](/docs/polyglot/server-config-reference/#native-server-3x)
  lista todas as configurações do Native.
