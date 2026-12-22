---
sidebar_position: 3
title: Referência de configuração do Server
description: Variáveis de ambiente, valores padrão, nomes antigos e configurações de banco de dados do Durable Workflow Server.
tags:
  - server
  - config
  - referência
  - operações
keywords:
  - configuração do Durable Workflow Server
  - variáveis de ambiente DW
  - auditoria do ambiente do Server
  - ambiente do Workflow Server
---

# Referência de configuração do Server {#server-config-reference}

Esta página lista as variáveis de ambiente `DW_*` do Durable Workflow Server destinadas a operadores. Use-a ao criar modelos de implantação ou revisar uma configuração de produção. O Server também lê as variáveis de banco de dados descritas em [Variáveis de infraestrutura do runtime](#runtime-infrastructure-variables).

## Como o Server lê suas configurações {#native-server-3x}

O Server lê seu ambiente uma única vez, quando o processo inicia, e não mantém cache de configuração. Para alterar uma configuração, reinicie ou substitua o processo do Server. Uma configuração que o Server não pode atender impede a inicialização. O erro de inicialização informa a configuração, o valor aceito e o motivo.

O Server 3.68.0 e posteriores leem `DW_INVOCABLE_CARRIERS_PATH`, o caminho de um arquivo `durable-workflow.invocable-carriers.config`. O arquivo lista os únicos endpoints que chamadas de serviço vinculadas a um transportador invocável (`invocable_http`) podem alcançar. O Server o lê uma vez na inicialização, e um arquivo inválido impede a inicialização com uma mensagem que nomeia o transportador e a regra. Consulte [transportadores invocáveis de chamadas de serviço](./invocable-carrier.md#service-call-invocable-carriers) e [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers) na referência do Server.

O runtime nativo 3.9.1 suporta admissão de armazenamento opcional a partir de uma observação local publicada pelo operador. Defina `DW_STORAGE_ADMISSION_FILE` com o caminho absoluto e `DW_STORAGE_ADMISSION_SOURCE` com a identidade de origem esperada; `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` tem padrão 15 (intervalo 1–300). Sem caminho nem origem definidos, fica desativada. Observações ausentes, inválidas ou vencidas recusam trabalho novo com `503 storage_admission_unavailable`; `draining` ou `fenced` recusam com `503 storage_pressure`. Readiness também retorna 503 enquanto a saúde do banco pode continuar em 200. Os [controles publicados do consumidor de arquivo 3.9.1](https://github.com/durable-workflow/server/issues/951#issuecomment-6853859351) verificam esses casos e a recuperação após substituição atômica do arquivo. Eles não qualificam a medição física de cotas. Isso controla admissão; não é uma barreira de gravação ou reserva de bytes.

O runtime nativo 3.9.2 também exige que o descritor da observação já aberto pertença a root ou ao UID efetivo do Server. Um proprietário diferente causa `storage_admission_unavailable`; as verificações de proprietário/tipo/modo/conteúdo usam o mesmo descritor. Operadores ainda devem fornecer ancestrais confiáveis e o mapeamento de contêiner somente leitura pretendido: o runtime não verifica a propriedade dos ancestrais. A [correção publicada na 3.9.2](https://github.com/durable-workflow/server/releases/tag/3.9.2#storage-admission-observation-ownership) não estabelece a aceitação de um coletor físico e não acrescenta permissão para uploads de conclusão durante `draining`.

Cada processo do Server abre no máximo quatro conexões de banco de dados. As tarefas de consulta têm um limite fixo de 16 tarefas pendentes ou com lease por namespace. Acima dele, novas consultas são recusadas com HTTP `429` e `query_task_queue_full`. Para limitar a concorrência de tarefas, dimensione os slots de cada worker do SDK e o número de workers. Consulte [Admissão de filas de tarefas](/docs/polyglot/task-queue-admission).

O Server também lê estas configurações:

- `DW_BIND_ADDRESS`: o endereço de escuta. O binário usa `127.0.0.1:8080` por padrão; a imagem publicada define `0.0.0.0:8080`.
- `DW_RUST_MAINTENANCE_LOOP`: `1` ou `true` adiciona a passagem de reparo (reparo de tarefas e timeouts de atividades) ao loop interno de timers e agendamentos. A imagem publicada define `1`, pois não tem agendador separado.
- `DW_RUST_EXPERIMENTAL`: exigido como `1` apenas por compilações de desenvolvimento sem versão de release. As imagens de release não precisam dele.
- `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` (nome antigo `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`): o máximo de linhas que uma conclusão de tarefa de workflow pode gravar em uma única transação.
- `DW_WORKER_LEASE_CREDENTIAL`, `DW_WORKER_REGISTRATION_RETENTION_SECONDS`, `DW_HTTP_ACCESS_LOG`, `DW_HTTP_BODY_READ_TIMEOUT_SECONDS`, `DW_TRANSITION_RUN_SNAPSHOT` e os limites de aviso e de fan-out do histórico. A [referência de variáveis de ambiente do Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#environment-variable-reference) descreve essas e todas as outras configurações.
- `DW_VIEWER_TOKEN`: um token `viewer` somente leitura. Ele deve ser diferente de todos os outros tokens.
- `DW_WATERLINE_ENABLED` (padrão `false`), `DW_WATERLINE_PATH` (padrão `/waterline`), `DW_WATERLINE_COOKIE_SECURE` (padrão `true`), `DW_WATERLINE_SESSION_TTL_SECONDS` (padrão `28800`), `DW_WATERLINE_SESSION_IDLE_SECONDS` (padrão `1800`), `DW_WATERLINE_ENV_NAME` e `DW_WATERLINE_ENV_COLOR` (nomes antigos `WATERLINE_ENV_NAME` e `WATERLINE_ENV_COLOR`): a [interface Waterline integrada](/docs/monitoring#built-in-waterline), a partir da 3.52.1.
- `DW_ACTIVITY_FAILURE_CAUSES_ENABLED` (padrão `false`, a partir da 3.54.0): `true` ou `1` admite uma cadeia de causas nos relatos de falha de atividades remotas e anuncia a capacidade `activity_failure_cause_chain`. Qualquer valor diferente de `true`, `false`, `1` ou `0` impede a inicialização. Desativá-la mantém as cadeias guardadas e a restrição de leitores. Veja a ordem de implantação em [Cadeias de causas de falhas de atividade](/docs/failures-and-recovery#activity-failure-cause-chains).
- As chaves de Avro JSON, todas com padrão `false`: `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` (a partir da 3.43.0), `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` (a partir da 3.53.0), `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` e `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` (a partir da 3.54.0) e, a partir da 3.55.0, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED`, `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` e, a partir da 3.56.0, `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` e `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED`. Cada uma aceita `true`, `false`, `1` ou `0`. Qualquer outro valor, ou uma chave ativada sem as chaves de que depende, impede a inicialização. [Workers com Avro JSON e workers estritos somente JSON](/docs/polyglot/avro-json-workers/) explica o que cada uma faz e a ordem de implantação.

## Quando as alterações entram em vigor {#how-changes-take-effect}

Durante uma atualização gradual, cada réplica aplica as configurações com que iniciou. Por isso, uma requisição pode ser aceita por uma réplica da API e recusada por outra. Para aplicar uma alteração de limite de forma consistente:

1. Pause novos envios dos clientes e retire as réplicas afetadas da API do tráfego de entrada. Aguarde o término das requisições em andamento.
2. Aplique a mesma configuração a cada réplica e reinicie-a ou substitua-a.
3. Verifique os logs de inicialização em busca de erros de configuração, confirme a prontidão e teste o limite alterado antes de restaurar o tráfego e os envios. Consulte o [guia de implantação e prontidão](/docs/deployment#readiness-contract).

As configurações do operador armazenadas no banco de dados têm outro ciclo de vida. Quando bem-sucedidas, as alterações abaixo ficam disponíveis para operações posteriores sem reiniciar o Server:

| Opção | Alteração em execução | Escopo e limites |
| --- | --- | --- |
| Descrição e retenção do namespace | [`PUT /api/namespaces/{namespace}`](/docs/polyglot/server-api-reference#namespace-and-storage), ou [`dw namespace:update`](/docs/polyglot/cli-reference#namespace-and-search-attribute-commands) | A política se aplica às próximas passagens de retenção. Alterá-la não restaura dados já removidos. Consulte [Retenção do Server](/docs/polyglot/server#retention). |
| Política de armazenamento externo de payloads do namespace | [`PUT /api/namespaces/{namespace}/external-storage`](/docs/features/external-payload-storage#configuring-a-namespace) | Altera a política armazenada do namespace. A configuração do processo ainda exige a reinicialização descrita acima. Preserve o acesso aos objetos referenciados por execuções existentes. |
| Definições de atributos de pesquisa do namespace | [`POST` / `DELETE /api/search-attributes`](/docs/polyglot/server-api-reference#schedules-and-search-attributes) | Atualiza o registro usado pelas próximas requisições. Não regrava o histórico do workflow nem substitui os limites de tamanho e quantidade configurados pelo ambiente. |

Os valores padrão e os limites `DW_*` desta referência continuam sendo configurações do processo, a menos que uma operação documentada do plano de controle altere explicitamente o estado armazenado. O Server não consulta periodicamente os arquivos de configuração em busca de alterações.

## Como o contrato é aplicado {#how-the-contract-is-enforced}

Na inicialização, o Server avisa quando encontra variáveis `DW_*` desconhecidas ou nomes antigos. Defina `DW_ENV_AUDIT_STRICT=1` para que ele se recuse a iniciar em vez de iniciar com avisos.

```bash
DW_ENV_AUDIT_STRICT=1
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN="${DW_AUTH_TOKEN}"
DW_ADMIN_TOKEN="${DW_ADMIN_TOKEN}"
DW_OPERATOR_TOKEN="${DW_OPERATOR_TOKEN}"
DW_WORKER_TOKEN="${DW_WORKER_TOKEN}"
```

Os nomes antigos são usados apenas como alternativa. Prefira o nome `DW_*` em toda nova implantação e trate os avisos sobre nomes antigos como uma migração pendente, mesmo quando o Server ainda respeita o valor.

## Identidade e modo do Server {#server-identity-and-mode}

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_SERVER_ID` | nome do host | Identificador deste processo do Server, informado como `server_id` na descoberta do cluster. Dê um próprio a cada réplica. | `WORKFLOW_SERVER_ID` |
| `DW_SERVER_KEY` | não definido | Chave que assina os tokens de continuação das listas de agendamentos. Se não for definida, o Server usa `APP_KEY` e, depois, `DW_AUTH_TOKEN`. Dê o mesmo valor a todas as réplicas. | - |

## Autenticação {#authentication}

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_AUTH_DRIVER` | `token` | Apenas `token` é aceito. Compilações de desenvolvimento também aceitam `none`, que admite todas as requisições como administrador. | `WORKFLOW_SERVER_AUTH_DRIVER` |
| `DW_AUTH_TOKEN` | obrigatório | Token bearer compartilhado obrigatório. Sem nenhum token de papel definido, ele tem acesso total. Quando há um token de papel, ele funciona como token de administrador e deixa de ter acesso às rotas de workers. | `WORKFLOW_SERVER_AUTH_TOKEN` |
| `DW_WORKER_TOKEN` | não definido | Token bearer para registro, polling, heartbeats e conclusão de tarefas dos workers. | `WORKFLOW_SERVER_WORKER_TOKEN` |
| `DW_OPERATOR_TOKEN` | não definido | Token bearer para leituras e operações do operador no plano de controle. | `WORKFLOW_SERVER_OPERATOR_TOKEN` |
| `DW_ADMIN_TOKEN` | não definido | Token bearer para alterações de namespaces, retenção e outras operações administrativas. | `WORKFLOW_SERVER_ADMIN_TOKEN` |

Use credenciais com escopo por papel em produção.

## Polling e admissão dos workers {#worker-polling-and-admission}

Esses valores controlam os prazos de long polling e o número de polls que um nó mantém em espera.

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_WORKER_POLL_TIMEOUT` | `30` | Espera padrão quando o poll omite `timeout_seconds`. O valor enviado pelo SDK prevalece; este não é o máximo. Veja os [orçamentos de timeout completos](../deployment.md#worker-long-poll-timeout-budgets). | `WORKFLOW_SERVER_WORKER_POLL_TIMEOUT` |
| `DW_WORKER_LONG_POLL_MAX_CONCURRENT` | não definido | Limite, para todo o nó, das esperas de polls de workflow e atividade. Um poll que esperaria além dele recebe na hora `429 long_poll_capacity_exhausted` e `Retry-After: 1`. Se não for definido, as esperas não têm limite. `0` recusa todas as esperas. Os polls de tarefas de consulta têm seu próprio limite. | `WORKFLOW_SERVER_WORKER_LONG_POLL_MAX_CONCURRENT` |
| `DW_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` | não definido | Conexões de banco de dados do pool de requisições que as sondagens dos polls de workers deixam livres para requisições de saúde, prontidão e plano de controle. Se não for definido, nenhuma é reservada. | `WORKFLOW_SERVER_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` |
| `DW_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` | `5` | Máximo de tarefas de workflow com lease de cada worker obsoleto que uma sondagem de poll recupera; no mínimo 1. | `WORKFLOW_SERVER_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` |

A execução sticky não tem variáveis de ambiente próprias na imagem do Server. Consulte a [matriz de suporte do modo de serviço](/docs/polyglot/portable-worker-affinity/) para a execução sticky em cada SDK.

## Protocolo de workers e transporte de consultas {#worker-protocol-and-query-transport}

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_HISTORY_PAGE_SIZE_DEFAULT` | `500` | Tamanho de página padrão para leituras de histórico dos workers. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_DEFAULT` |
| `DW_HISTORY_PAGE_SIZE_MAX` | `1000` | Tamanho máximo de página respeitado nas leituras de histórico dos workers. Cada página contém de 1 a 1000 eventos. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_MAX` |
| `DW_UPDATE_VALIDATION_TIMEOUT` | `10` | Segundos que o plano de controle espera pelo resultado de um validador síncrono antes de aceitar uma atualização. | `WORKFLOW_SERVER_UPDATE_VALIDATION_TIMEOUT` |
| `DW_UPDATE_VALIDATION_LEASE_TIMEOUT` | `5` | Segundos durante os quais um validador mantém o lease de uma tarefa antes que um worker substituto com capacidade de validação possa tentar novamente. | `WORKFLOW_SERVER_UPDATE_VALIDATION_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TIMEOUT` | `min(max(DW_WORKER_POLL_TIMEOUT + 15, 40), 55)` | Segundos que o plano de controle espera pela resposta do worker a uma tarefa de consulta. | `WORKFLOW_SERVER_QUERY_TASK_TIMEOUT` |
| `DW_QUERY_TASK_LEASE_TIMEOUT` | `DW_WORKFLOW_TASK_TIMEOUT` | Prazo do lease das tarefas de consulta entregues aos workers; no mínimo 1 segundo. Um lease nunca dura mais que o prazo original da consulta. | `WORKFLOW_SERVER_QUERY_TASK_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TTL_SECONDS` | `180` | Tempo mínimo, em segundos, durante o qual o Server mantém as linhas de resultados de consultas. Ele as mantém por mais tempo quando o timeout da consulta e o do lease exigem. | `WORKFLOW_SERVER_QUERY_TASK_TTL_SECONDS` |
| `DW_QUERY_TASK_POLL_TIMEOUT` | `5` | Máximo de segundos que cada polling de consultas ocioso espera. | `WORKFLOW_SERVER_QUERY_TASK_POLL_TIMEOUT` |
| `DW_QUERY_TASK_POLL_MAX_CONCURRENT` | não definido | Limite, para todo o nó, das esperas de polls de tarefas de consulta e de validação de atualizações, separado de `DW_WORKER_LONG_POLL_MAX_CONCURRENT`. Uma tarefa de consulta pendente ainda é obtida antes de o poll começar a esperar. Se não for definido, as esperas não têm limite. | `WORKFLOW_SERVER_QUERY_TASK_POLL_MAX_CONCURRENT` |
| `DW_WORKFLOW_TASK_TIMEOUT` | `60` | Prazo padrão do lease de uma tarefa de workflow, em segundos. | `WORKFLOW_TASK_TIMEOUT` |
| `DW_ACTIVITY_TASK_TIMEOUT` | `300` | Prazo padrão do lease de uma tarefa de atividade, um inteiro de 1 a 86400 segundos. Qualquer outro valor impede a inicialização. | `ACTIVITY_TASK_TIMEOUT` |
| `DW_WORKER_STALE_AFTER_SECONDS` | `max(DW_WORKER_HEARTBEAT_INTERVAL_SECONDS * 3, 30)` | Segundos após o heartbeat de um worker até considerar seu registro obsoleto. | `WORKFLOW_SERVER_WORKER_STALE_AFTER_SECONDS` |
| `DW_WORKER_HEARTBEAT_INTERVAL_SECONDS` | `10` | Cadência em segundos anunciada aos SDKs nas confirmações de registro e heartbeat do worker. | `WORKFLOW_SERVER_WORKER_HEARTBEAT_INTERVAL_SECONDS` |

## Limites, retenção e métricas {#limits-retention-and-metrics}

Essas opções controlam os limites das requisições e o crescimento limitado. Se uma aplicação se aproxima desses valores com frequência, prefira payloads menores, armazenamento externo de payloads ou continue-as-new em vez de aumentar os limites por padrão.

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_HISTORY_RETENTION_DAYS` | `30` | Dias de retenção padrão do histórico de execuções encerradas quando o namespace não os substitui, um inteiro de 1 a 365. Qualquer outro valor impede a inicialização. | `WORKFLOW_HISTORY_RETENTION_DAYS` |
| `DW_MAX_PAYLOAD_BYTES` | `2097152` | Máximo de bytes serializados de um payload. | `WORKFLOW_MAX_PAYLOAD_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES` | `67108864` | Tamanho máximo codificado em bytes (64 MiB) aceito pelo transporte autenticado de envio e leitura de payloads externos. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` | `30` | Orçamento em segundos das requisições de envio e leitura anunciado pelo Server aos clientes. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` |
| `DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` | `3600` | Segundos que um payload externo enviado pode permanecer sem reivindicação antes de sua referência opaca expirar. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` |
| `DW_MAX_MEMO_BYTES` | `262144` | Máximo de bytes serializados do memo de um agendamento. `DW_V2_LIMIT_MEMO_SIZE_BYTES` limita o memo de uma execução de workflow. | `WORKFLOW_MAX_MEMO_BYTES` |
| `DW_MAX_SEARCH_ATTRIBUTES` | `100` | Máximo de atributos de pesquisa de um workflow. | `WORKFLOW_MAX_SEARCH_ATTRIBUTES` |
| `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | `128` | Comprimento máximo em bytes de uma chave de atributo de pesquisa. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` |
| `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | `2048` | Tamanho máximo em bytes do valor textual de um atributo de pesquisa. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` |
| `DW_MAX_PENDING_ACTIVITIES` | `2000` | Anunciado como `limits.max_pending_activities` na descoberta do cluster. O limite que o Server aplica é `DW_V2_LIMIT_PENDING_ACTIVITIES`. | `WORKFLOW_MAX_PENDING_ACTIVITIES` |
| `DW_MAX_PENDING_CHILDREN` | `2000` | Anunciado como `limits.max_pending_children` na descoberta do cluster. O limite que o Server aplica é `DW_V2_LIMIT_PENDING_CHILDREN`. | `WORKFLOW_MAX_PENDING_CHILDREN` |
| `DW_COMPRESSION_ENABLED` | `true` | Compacta respostas JSON de 1024 bytes ou mais com gzip ou deflate quando o `Accept-Encoding` da requisição permite. | `WORKFLOW_SERVER_COMPRESSION_ENABLED` |

## Limites na fronteira de requisições do Server {#server-request-boundary-limits}

Ao usar o servidor independente, um conjunto separado de tetos é aplicado na fronteira de requisições HTTP, antes que uma tarefa de workflow, sinal, atualização ou consulta chegue ao plano de controle. Esses limites falham imediatamente com uma resposta `422 validation_failed` (ou `413 payload_too_large` nas verificações do corpo inteiro), para que clientes saibam o motivo da rejeição sem que o servidor grave qualquer registro no banco de dados.

| Limite | Padrão | Configuração | O que restringe |
|---|---|---|---|
| Tamanho do corpo | 2 MiB | `DW_MAX_PAYLOAD_BYTES` | Total de bytes do corpo da requisição HTTP, exceto uma conclusão de tarefa de workflow (próxima linha) |
| Tamanho da conclusão de tarefa de workflow | 32 MiB (16 × tamanho do corpo) | derivado de `DW_MAX_PAYLOAD_BYTES` | Uma requisição que conclui uma tarefa de workflow com comandos. Os argumentos de cada comando continuam respeitando o limite por payload |
| Tamanho do memo | 256 KiB | `DW_MAX_MEMO_BYTES` para agendamentos, `DW_V2_LIMIT_MEMO_SIZE_BYTES` para execuções | Memo serializado em `POST /workflows` e `POST /schedules` |
| Contagem de atributos de busca | 100 | `DW_MAX_SEARCH_ATTRIBUTES` | Atributos de busca personalizados registrados por namespace |
| Comprimento da chave de atributo de busca | 128 bytes | `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | Comprimento de uma única chave de atributo de busca no início |
| Tamanho do valor de atributo de busca | 2 KiB | `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | Cada valor de string (e cada elemento de um valor de array) no início |
| Nome de sinal / atualização / consulta | 256 bytes | fixo | Segmento do caminho da URL para nomes de sinal/atualização/consulta |
| Comprimento de `workflow_id` | 128 caracteres | fixo | ID do workflow em `POST /workflows` |
| `workflow_type` / `task_queue` / `business_key` | 255 caracteres | fixo | Campos de string em `POST /workflows` |
| `request_id` | 255 caracteres | fixo | Token de deduplicação em sinais/atualizações/cancelamento/término |
| `reason` | 1.000 caracteres | fixo | Texto do motivo em cancelamento/término/arquivamento |

`DW_MAX_PAYLOAD_BYTES=0` define um teto de zero bytes para requisições comuns e
conclusões de tarefas de workflow, então o Server recusa corpos não vazios.

O runtime nativo 3.9.2 aplica o limite existente de 255 pontos de código Unicode às chaves de comandos de sinais e atualizações durante toda a admissão. Um `request_id` multibyte de 255 caracteres é aceito; 256 caracteres são recusados sem admissão. Isso corrige a [recusa por bytes UTF-8 do 3.9.1](https://github.com/durable-workflow/server/issues/934#issuecomment-6853943056). Use o `request_id` do corpo como chave de nova tentativa; o cabeçalho HTTP `X-Request-Id` não é uma chave de comando.

Recibos novos de sinais com chave e de atualizações aceitas no 3.9.2 devolvem o `request_id` literal com `retained:false` e `intent_verified:true`. Recibos retidos devolvem a chave com `retained:true` e preservam as identidades originais de comando, run e atualização. Prova moderna de intenção indica `intent_verified:true`; leitura legada compatível anterior às intenções indica `intent_verified:false`. Recibos sem chave e da ponte não mudam. Consulte a [correção publicada](https://github.com/durable-workflow/server/releases/tag/3.9.2#command-keys-and-receipts) e as [chaves de comando de sinais e atualizações](./server-api-reference.md#command-keys) para as recusas por conflito e ambiguidade e as versões de clientes que as suportam.

Os valores configurados atualmente são publicados em `limits` na resposta de `GET /api/cluster/info`, para que clientes possam descobri-los em tempo de execução:

```json
{
  "limits": {
    "max_payload_bytes": 2097152,
    "max_memo_bytes": 262144,
    "max_search_attributes": 100,
    "max_search_attribute_key_length": 128,
    "max_search_attribute_value_bytes": 2048,
    "max_operation_name_length": 256,
    "max_pending_activities": 2000,
    "max_pending_children": 2000
  }
}
```

Erros de validação são retornados no envelope padrão de erro do plano de controle, com `reason: "validation_failed"` e um mapa `validation_errors` cujas chaves são os campos inválidos (`signal_name`, `update_name`, `query_name`, `search_attributes`, `memo` e assim por diante). Rejeições por tamanho de payload usam `reason: "payload_too_large"` e o código de status `413`.

### Nomes e IDs de comandos de workers nativos {#native-worker-command-name-limits}

A tabela mostra limites de armazenamento em caracteres. As verificações de
bytes do runtime descritas abaixo também se aplicam. A linha do ID do workflow
corresponde ao limite separado da API de início; campos de chamadas a filhos
têm limites mais restritos que os demais comandos.

| Campo | Máximo de caracteres | Escopo |
|---|---|---|
| `workflow_id` | 128 | `POST /api/workflows` |
| `activity_type` | 191 | Comandos de atividades |
| `signal_name` | 191 | `open_signal_wait` |
| `condition_key` / `condition_definition_fingerprint` | 191 | `open_condition_wait` |
| `connection` | 255 | Comandos de workers |
| `queue` | 255 | Comandos de workers exceto `start_child_workflow` |
| `workflow_type` | 255 | `continue_as_new` |
| `workflow_type` / `queue` | 191 | `start_child_workflow` |

Os runtimes nativos 3.8.0 e 3.9.1 também mantêm verificações de bytes UTF-8. `activity_type`, `open_signal_wait.signal_name`, uma
`schedule_activity.queue` explícita e `continue_as_new.workflow_type` / `queue`
têm um limite de parser de 255 bytes (`422 invalid_request`). Os campos
`workflow_type` e `queue` de um filho têm ainda uma verificação de 191 bytes
que pode retornar `422 unsupported_child_options`. Por exemplo, um tipo de
atividade com 128 cópias de `é` ocupa 256 bytes e é recusado mesmo tendo apenas
128 caracteres. As novas verificações de caracteres não removem esses limites de bytes.

Nomes longos demais recebem `422 validation_failed` com o campo, como `commands.0.activity_type`, antes que algo seja gravado. O limite HTTP de 256 bytes para nomes de operações acima é separado.

### Tamanho da conclusão de tarefa de workflow {#workflow-task-completion-size}

Uma requisição que conclui uma tarefa de workflow com comandos (`POST /api/worker/workflow-tasks/{id}/complete` e `POST /api/worker/activity-tasks/{id}/continuation/complete`) pode ter até 16 vezes `DW_MAX_PAYLOAD_BYTES`: 32 MiB com o padrão de 2 MiB. Ela não tem configuração própria. Os argumentos de cada comando continuam respeitando o limite por payload dentro da conclusão.

As informações do cluster trazem esse orçamento em `limits.max_workflow_task_completion_bytes`. Ele conta o corpo codificado inteiro da requisição, incluindo envelopes e metadados. Use esse valor em vez de calculá-lo.

Uma conclusão maior é recusada com `413 payload_too_large` e `limit_kind: workflow_task_completion_bytes` antes que algo seja registrado. Reexecutar a tarefa produz os mesmos comandos, então reenviar a conclusão recebe a mesma recusa. Os workers PHP, Python e Rust não a reenviam: eles fazem a execução falhar uma única vez, com uma mensagem que começa com `Structural limit exceeded: workflow_task_completion_bytes:` e informa os dois tamanhos, e o Server registra a falha com `failure_category = structural_limit`.

Para manter uma conclusão dentro do limite:

- Divida um fan-out grande em lotes menores distribuídos entre tarefas de workflow.
- Mova trabalho para workflows filhos, ou use continue-as-new.
- Use armazenamento externo apenas para posições de payload suportadas. Argumentos de comandos de continuação de atividades permanecem inline; permissão de upload para atividade/resultado não autoriza referências nesses argumentos.

## Auditoria de inicialização {#startup-audit}

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_ENV_AUDIT_STRICT` | `0` | `1` impede a inicialização quando a auditoria encontra nomes `DW_*` desconhecidos ou nomes antigos. | - |

## Configurações do motor de workflows {#workflow-engine-settings}

Estas configurações do motor de workflows usam o prefixo `DW_V2_*`.

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` | `10000` | Número de eventos de histórico a partir do qual se recomenda continue-as-new. | `WORKFLOW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` |
| `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` | `5242880` | Tamanho em bytes do histórico serializado a partir do qual se recomenda continue-as-new. | `WORKFLOW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY` | não definido | Chave HMAC opcional para autenticar os arquivos de exportação do histórico. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` | não definido | Identificador da chave registrado junto às exportações assinadas do histórico. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` |
| `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` | `10` | Segundos que o Server espera para que uma atualização alcance uma etapa terminal quando a requisição omite `wait_timeout_seconds`. Valores acima de 60 são tratados como 60. | `WORKFLOW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` |
| `DW_V2_LIMIT_PENDING_ACTIVITIES` | `2000` | Atividades pendentes ou em execução que uma execução pode ter. | `WORKFLOW_V2_LIMIT_PENDING_ACTIVITIES` |
| `DW_V2_LIMIT_PENDING_CHILDREN` | `1000` | Workflows filhos abertos que uma execução pode ter. | `WORKFLOW_V2_LIMIT_PENDING_CHILDREN` |
| `DW_V2_LIMIT_PENDING_TIMERS` | `2000` | Temporizadores pendentes que uma execução pode ter. | `WORKFLOW_V2_LIMIT_PENDING_TIMERS` |
| `DW_V2_LIMIT_PENDING_SIGNALS` | `5000` | Sinais recebidos que uma execução pode ter. | `WORKFLOW_V2_LIMIT_PENDING_SIGNALS` |
| `DW_V2_LIMIT_PENDING_UPDATES` | `500` | Atualizações aceitas que uma execução pode ter. | `WORKFLOW_V2_LIMIT_PENDING_UPDATES` |
| `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | `2097152` | Bytes de um payload serializado. | `WORKFLOW_V2_LIMIT_PAYLOAD_SIZE_BYTES` |
| `DW_V2_LIMIT_MEMO_SIZE_BYTES` | `262144` | Bytes do memo de uma execução de workflow. | `WORKFLOW_V2_LIMIT_MEMO_SIZE_BYTES` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | `5000` | Eventos de histórico que uma conclusão de tarefa de workflow pode gravar. | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | `134217728` | Bytes de histórico que uma conclusão de tarefa de workflow pode gravar. `0` desativa o limite. Se não for definido, é quatro vezes o limite de tamanho da conclusão e nunca menos de 16 MiB. | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` |
| `DW_V2_MATCHING_ROLE_QUEUE_WAKE` | `true` | `false` ou `0` desativa a passagem de reparo do loop de manutenção, que recupera tarefas expiradas e órfãs. O Server não tem um processo de reparo separado, então deixe esta configuração sem definir. | `WORKFLOW_V2_MATCHING_ROLE_QUEUE_WAKE` |
| `DW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` | `5` | Mínimo de segundos entre passagens limitadas de reparo de tarefas, compartilhado por todos os escopos do processo. `0` desativa essa limitação. | `WORKFLOW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` |

## Cotas de payload externo {#external-payload-quotas-and-s3}

| Variável | Padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` | `unset` | Bytes distintos entre upload slots imutáveis de um completion com lease; sem valor usa `DW_EXTERNAL_PAYLOAD_MAX_BYTES`. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_COMPLETION_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` | `unset` | Bytes acumulados de payload externo por namespace. Conta objetos prontos e em andamento; sem valor não limita. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | Quantidade de objetos de payload externo por namespace. Conta objetos prontos e em andamento; sem valor não limita. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` | `unset` | Teto obrigatório de bytes acumulados de payload externo por namespace, incluindo overrides. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_BYTES_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` | `unset` | Teto obrigatório de objetos de payload externo por namespace, incluindo overrides. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_HARD_MAX_OBJECTS_PER_NAMESPACE` |
| `DW_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` | `{}` | Objeto JSON por namespace com overrides de cotas `max_bytes` e `max_objects`. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_NAMESPACE_OVERRIDES` |

## Coordenação, armazenamento e runtime {#coordination-storage-and-runtime-controls}

| Variável | Padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_OBSERVABILITY_CONTEXT_ENABLED` | `false` | `true` ou `1` aceita o `traceparent` W3C do chamador no início, sinal, atualização e cancelamento de workflows e o entrega nos polls que o solicitam. | - |
| `DW_STORAGE_ADMISSION_FILE` | `unset` | Arquivo local opcional de observação de pressão de armazenamento, somente leitura; observações inválidas ou antigas bloqueiam escritas. | - |
| `DW_STORAGE_ADMISSION_SOURCE` | `unset` | Identidade esperada do recurso de armazenamento na observação de admissão. | - |
| `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` | `15` | Idade máxima da observação de armazenamento em segundos, de 1 a 300. | - |
| `DW_RUNTIME_CREDENTIALS_ENABLED` | `false` | Ativar credenciais bearer de runtime duráveis, vinculadas ao namespace e apoiadas em banco de dados, pela API admin. | `WORKFLOW_SERVER_RUNTIME_CREDENTIALS_ENABLED` |

## Variáveis de infraestrutura de execução {#runtime-infrastructure-variables}

O Server lê estas variáveis além de suas configurações `DW_*`.

| Grupo | Variáveis | Uso |
| --- | --- | --- |
| Aplicação | `APP_KEY` | Assina os tokens de continuação das listas de agendamentos quando `DW_SERVER_KEY` não está definida. |
| Banco de dados | `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_SOCKET`, `DB_URL`, `DB_SSLMODE` (`DB_SSL_MODE`), `DB_SSLROOTCERT` (`DB_SSL_ROOT_CERT`), `MYSQL_ATTR_SSL_CA` | A conexão do Server com o banco de dados. Veja [TLS do banco de dados](#database-tls). |

## TLS do banco de dados {#database-tls}

Defina-as em cada réplica do Server e em cada comando de schema
(`schema-bootstrap`, `schema-upgrade`, `schema-check`) que usa o mesmo banco de
dados. O padrão do PostgreSQL é `prefer`. MySQL e MariaDB mantêm os padrões de
conexão quando nenhum modo é definido. Nenhum desses padrões garante uma conexão
criptografada e autenticada.

| `DB_SSLMODE` | PostgreSQL | MySQL / MariaDB |
| --- | --- | --- |
| `disable` | Sem TLS. | Sem TLS; opções TLS conflitantes são recusadas. |
| `allow`, `prefer` | TLS oportunista sem garantia de criptografia ou identidade. | Recusados. |
| `require` | Criptografia obrigatória. | Criptografia obrigatória. |
| `verify-ca` | Criptografia e cadeia de certificados confiável obrigatórias. | Recusado: o Server não oferece verificação da cadeia sem verificação do hostname. |
| `verify-full` | Criptografia, cadeia confiável e hostname correspondente obrigatórios. | Criptografia, cadeia confiável e hostname correspondente obrigatórios. |

`DB_SSL_MODE` é um alias de `DB_SSLMODE`; `DB_SSL_ROOT_CERT`, de
`DB_SSLROOTCERT`. Para verificar certificados, monte um arquivo CA legível no
caminho configurado em cada container do Server.
`MYSQL_ATTR_SSL_CA` pode fornecer a CA para `verify-full` explícito em
MySQL/MariaDB. Conflitos entre configurações canônicas, aliases ou URL impedem
a inicialização. TLS obrigatório exige um hostname TCP explícito, e sockets Unix
são recusados.

```dotenv
DB_CONNECTION=pgsql
DB_HOST=database.example.com
DB_SSLMODE=verify-full
DB_SSLROOTCERT=/run/database-ca/ca.pem
```

Use o hostname DNS do certificado. No Helm, configure `externalDatabase.sslMode`
e `externalDatabase.tls.existingSecret` / `caKey`. Crie o Secret antes da
instalação ou atualização. O chart monta sua CA nos pods do Server e no hook de
schema-upgrade.

## Logs dos contêineres {#container-logs}

O Server grava seus logs na saída de erro padrão, para que `docker logs` ou
`kubectl logs` possa coletá-los.

## Notas de migração {#migration-notes}

Ao migrar uma implantação antiga, altere primeiro para o nome público e deixe o nome antigo sem definição. Se ambos estiverem presentes, os operadores devem considerar o valor `DW_*` e remover o nome antigo.

```bash
# Before
WORKFLOW_SERVER_AUTH_DRIVER=token
WORKFLOW_SERVER_OPERATOR_TOKEN=operator-secret

# After
DW_AUTH_DRIVER=token
DW_OPERATOR_TOKEN=operator-secret
```

Após a migração, execute a imagem do Server com `DW_ENV_AUDIT_STRICT=1` para detectar variáveis com erros de digitação, aliases obsoletos e opções copiadas de procedimentos antigos.
