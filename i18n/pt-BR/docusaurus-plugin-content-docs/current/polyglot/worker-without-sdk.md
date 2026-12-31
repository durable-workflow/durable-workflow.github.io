---
title: Escreva um worker sem SDK
description: Deixe o dw escrever um pequeno worker ou cliente em Bash ou Python, mude uma função e execute-o onde um SDK não cabe. Veja também o que um worker em outra linguagem precisa fazer.
tags:
  - workers
  - external-workers
  - polyglot
keywords:
  - worker em bash
  - worker em script de shell
  - worker Avro JSON
  - worker sem SDK
---

# Escreva um worker sem SDK {#worker-without-sdk}

Em uma tarefa do cron, uma etapa de CI ou um contêiner pequeno, às vezes não há
espaço para um [SDK](../capabilities.md). Para esses casos, o `dw` escreve um
script. Ele fala HTTP e JSON, e você muda só uma função.

Para todo o resto, use um SDK. Um script não faz etapas em paralelo, workflows
filhos, atualizações, consultas nem mudanças versionadas, e também não faz
limpeza depois de um cancelamento.

## Deixe o dw escrever {#dw-scaffold}

Isto escreve um worker para uma atividade, um worker para um workflow que a
chama e um cliente:

```bash
dw scaffold worker --kind=activity --type=greet --queue=demo
dw scaffold worker --kind=workflow --type=greeting --queue=demo
dw scaffold client --type=greeting --queue=demo
```

Inicie o Server e os workers, cada um no seu próprio terminal:

```bash
dw server:start-dev
```

```bash
./greet-activity-worker.sh
```

```bash
./greeting-workflow-worker.sh
```

Depois, execute o workflow:

```bash
./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

Os scripts em Bash precisam de curl e jq 1.7 ou mais recente. Com
`--lang=python`, você recebe scripts em Python, que só precisam do Python 3.9 ou
mais recente. O arquivo `avro_json.sh` ou `avro_json.py` ao lado faz parte
deles, então copie-o também. `dw scaffold --help` lista as opções.

Os scripts se conectam ao `dw server:start-dev`. Para outro Server, defina
`DURABLE_WORKFLOW_SERVER_URL`, `DURABLE_WORKFLOW_AUTH_TOKEN` e
`DURABLE_WORKFLOW_NAMESPACE`, e [ative as configurações de JSON
dele](#server-settings).

## Mude a função {#handle}

**O `handle()` de uma atividade** recebe os argumentos como um array JSON em
`$1` e imprime o resultado como JSON. Quando um comando dentro dele falha, a
atividade falha, e a saída de erro vira a mensagem. Em Python, ele recebe e
retorna valores, e uma exceção faz a atividade falhar.

**O `handle()` de um workflow** recebe `{"arguments": [...], "results": [...]}`
em `$1`, com um resultado para cada etapa concluída. Ele responde com a próxima
etapa:

| Etapa | O resultado dela, na próxima chamada |
| --- | --- |
| `{"activity": "charge", "arguments": [25]}` | O que a atividade retornou |
| `{"signal": "approval"}` | Os argumentos do sinal, por exemplo `[true]` |
| `{"signal": "approval", "timeout_seconds": 300}` | O mesmo, ou `null` quando o tempo acaba |
| `{"sleep_seconds": 60}` | `null` |
| `{"complete": value}` ou `{"fail": "message"}` | O workflow termina |

Este workflow cobra um pedido assim que alguém o aprova. Gere os scripts para
ele:

```bash
mkdir approval && cd approval
dw scaffold worker --kind=workflow --type=approval --queue=approvals
dw scaffold worker --kind=activity --type=charge --queue=approvals
dw scaffold client --type=approval --queue=approvals
```

Coloque esta função em `approval-workflow-worker.sh`:

```bash
handle() {
  jq -c '.arguments[0] as $order | .results as $results
    | if ($results | length) == 0 then {signal: "approval", timeout_seconds: 300}
      elif $results[0] != [true] then {complete: "not approved"}
      elif ($results | length) == 1 then {activity: "charge", arguments: [$order]}
      else {complete: $results[1]} end' <<<"$1"
}
```

Inicie os dois workers. Depois, inicie um pedido e aprove-o:

```bash
./client.sh start order-1 '[25]'
./client.sh signal order-1 approval '[true]'
./client.sh result order-1     # "Hello, 25!", from the example activity
```

O worker chama `handle()` de novo para as etapas concluídas, para conferir se
elas continuam iguais. Por isso, decida só com base em `$1` e deixe o trabalho
lento, como requisições HTTP, para as atividades. Um sinal que chega antes da
etapa dele não se perde, e uma espera continua quando o worker é reiniciado.

## Bom saber {#good-to-know}

- **Retentativas.** Uma atividade é tentada até dar certo ou desistir com
  `give_up` (Python: `GiveUp`). Quando o trabalho não puder acontecer duas vezes,
  como um pagamento, adicione `"retry_policy": {"max_attempts": 1}` à etapa dela.
- **Etapas alteradas.** Uma execução aberta mantém as etapas com que começou. Se
  o `handle()` agora devolve outra, o worker diz qual é a etapa e para de
  trabalhar nessa execução. Recoloque a etapa antiga ou use um novo tipo de
  workflow.
- **Cancelamento.** O worker encerra a execução na hora. Uma atividade em
  andamento vai até o fim, mas o resultado dela é descartado.
- **Números.** `7` é um número inteiro e `7.0`, um número decimal. Ao calcular,
  o jq remove o `.0`. Escreva `jq "$AVRO_JSON .[0] / 2 | double"` para mantê-lo.
  A função `double` está em `avro_json.sh`.
- **Bytes** são escritos como `{"$type": "bytes", "base64": "AP8="}`.
- **Valores grandes** no [armazenamento
  externo](../features/external-payload-storage.md) não podem ser lidos por
  esses scripts. Eles param e avisam. Mantenha um worker com SDK na mesma fila,
  e ele assume essas tarefas.

## Configurações do Server {#server-settings}

O `dw server:start-dev` já vem com estas configurações ativadas. Em qualquer
outro Server elas ficam desativadas, e o script diz qual está faltando. Defina
como `true` as que correspondem ao que você usa:

| Você executa | Configurações |
| --- | --- |
| Workers de atividades | `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` |
| Workers de workflows | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`, `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` |
| `client.sh signal` | `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` |
| `client.sh update` | `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` |
| `client.sh message` | `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` |

Se houver vários Servers, defina-as em todos antes de iniciar o primeiro script.
O Server precisa ter um [token](./server.md#authentication). Quando roda sem um,
ele recusa esses scripts.

## Um worker em outra linguagem {#another-language}

O worker em Python gerado é um exemplo completo em dois arquivos, com cerca de
400 linhas no total. Use-o como modelo. O [protocolo de
workers](./worker-protocol.md) descreve cada requisição. Isto é o que importa
para um worker que só lê JSON:

1. **Registre-o como estrito,** com `avro_json_strict_v1` em `capabilities`.
   Workers de atividades acrescentam `avro_json_activity_arguments_v2` e
   `activity_delivery_release_v1`. Workers de workflows acrescentam
   `avro_json_workflow_task_responses_v2`.
2. **Confira a resposta** a cada registro. Só peça tarefas se ela tiver
   `avro_json_strict` com a mesma capacidade.
3. **Envie o `registration_token`** dessa resposta em todas as requisições.
4. **Faça a admissão da atividade** com `/admit` antes de executá-la.
5. **Renove o lease dela** a cada cinco segundos com `/renew-lease` enquanto ela
   roda, em paralelo ao seu código. Na limpeza de uma execução cancelada, um
   lease dura no máximo 60 segundos, e menos se a limpeza terminar antes. Sem a renovação, o Server inicia a
   atividade de novo enquanto ela ainda está rodando. Envie também `/heartbeat`
   se o workflow definiu um timeout de heartbeat.
6. **Leia todas as páginas do histórico,** até que `next_history_page_token` seja
   `null`.
7. **Mantenha a ordem dos membros de um mapa,** ao ler e ao escrever. Não os
   ordene.

Um valor tem esta forma, com um nome para cada tipo:

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

O [formato de valores](./avro-value-protocol.md) lista os tipos. O Server nunca
envia a um worker assim um valor que ele não consiga ler. A tarefa então espera
por um worker com SDK, e o
[contrato](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)
lista todos os motivos.

## JSON nos SDKs {#first-party-sdks}

Os SDKs enviam valores binários. Para ver valores legíveis em um proxy ou em um
log, ative o JSON no SDK e as configurações acima no Server. Nada muda nos dados
armazenados, então você pode desativá-lo a qualquer momento.

| SDK | Opção |
| --- | --- |
| Go | `AvroJSON: true` em `client.Config` e `worker.Config` |
| PHP | `avroJson: true` no `Client` |
| Python | `avro_json=True` no `Client` |
| Rust | `.avro_json(true)` em `Client::builder` |
| TypeScript | `avroJson: true` no `Client` e no `Worker` |
