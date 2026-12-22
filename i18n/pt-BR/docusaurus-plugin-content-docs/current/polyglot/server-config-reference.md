---
sidebar_position: 3
title: Referência de configuração do Server
description: Variáveis de ambiente, valores padrão, aliases antigos e configuração de infraestrutura do Durable Workflow Server.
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

Esta página documenta o contrato das variáveis de ambiente `DW_*` da imagem do Durable Workflow Server para operadores. Use-a ao criar modelos de implantação, revisar a configuração de produção ou migrar os nomes antigos `WORKFLOW_*` / `ACTIVITY_*` para o contrato v2 do Server. O Server atual é o Server nativo 3.x; [Server nativo 3.x](#native-server-3x) indica quais configurações ele respeita, ignora ou recusa. O PHP Server 2.x está congelado na versão 2.11.8.

## Server nativo 3.x {#native-server-3x}

O Server nativo lê seu ambiente uma única vez, quando o processo inicia, e não mantém cache de configuração. Para alterar uma configuração, reinicie ou substitua o processo do Server. Assim como o `env:audit` do PHP, a auditoria nativa avisa sobre nomes `DW_*` desconhecidos e nomes antigos, e `DW_ENV_AUDIT_STRICT=1` transforma esses avisos em recusa de inicialização.

O runtime nativo 3.68.0 e posteriores leem `DW_INVOCABLE_CARRIERS_PATH`, o caminho de um arquivo `durable-workflow.invocable-carriers.config`. O arquivo lista os únicos endpoints que chamadas de serviço vinculadas a um transportador invocável (`invocable_http`) podem alcançar. O runtime nativo o lê uma vez na inicialização, e um arquivo inválido impede a inicialização com uma mensagem que nomeia o transportador e a regra. Não é uma configuração de executor externo: o runtime nativo continua recusando `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` e `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`, que mapeavam tarefas de atividade para transportadores no PHP 2.x. Consulte [transportadores invocáveis de chamadas de serviço](./invocable-carrier.md#service-call-invocable-carriers) e [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers) na referência do Server.

O runtime nativo 3.9.1 suporta admissão de armazenamento opcional a partir de uma observação local publicada pelo operador. Defina `DW_STORAGE_ADMISSION_FILE` com o caminho absoluto e `DW_STORAGE_ADMISSION_SOURCE` com a identidade de origem esperada; `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` tem padrão 15 (intervalo 1–300). Sem caminho nem origem definidos, fica desativada. Observações ausentes, inválidas ou vencidas recusam trabalho novo com `503 storage_admission_unavailable`; `draining` ou `fenced` recusam com `503 storage_pressure`. Readiness também retorna 503 enquanto a saúde do banco pode continuar em 200. Os [controles publicados do consumidor de arquivo 3.9.1](https://github.com/durable-workflow/server/issues/951#issuecomment-6853859351) verificam esses casos e a recuperação após substituição atômica do arquivo. Eles não qualificam a medição física de cotas. Isso controla admissão; não é uma barreira de gravação ou reserva de bytes.

O runtime nativo 3.9.2 também exige que o descritor da observação já aberto pertença a root ou ao UID efetivo do Server. Um proprietário diferente causa `storage_admission_unavailable`; as verificações de proprietário/tipo/modo/conteúdo usam o mesmo descritor. Operadores ainda devem fornecer ancestrais confiáveis e o mapeamento de contêiner somente leitura pretendido: o runtime não verifica a propriedade dos ancestrais. A [correção publicada na 3.9.2](https://github.com/durable-workflow/server/releases/tag/3.9.2#storage-admission-observation-ownership) não estabelece a aceitação de um coletor físico e não acrescenta permissão para uploads de conclusão durante `draining`.

O Server nativo não tem limites de lease ou de despacho de filas de tarefas no servidor, grupos de orçamento, admissão de requisições por namespace, cotas de estado durável por namespace nem limites por namespace de polling mantido em espera, e ainda não há equivalente nativo para eles. Seus limites de polling mantido em espera são os de todo o nó descritos acima. Cada processo do Server nativo abre no máximo quatro conexões de banco de dados. As tarefas de consulta têm um limite fixo de 16 tarefas pendentes ou com lease por namespace; acima dele, novas consultas são recusadas com HTTP `429` e `query_task_queue_full`, como no PHP. Esse limite não é configurável. Para limitar a concorrência de tarefas no Server nativo, dimensione os slots de cada worker do SDK e o número de workers. [Admissão de filas de tarefas](/docs/polyglot/task-queue-admission) descreve os controles do PHP 2.x.

O Server nativo também lê configurações fora do contrato do PHP:

- `DW_BIND_ADDRESS`: o endereço de escuta. O binário usa `127.0.0.1:8080` por padrão; a imagem publicada define `0.0.0.0:8080`.
- `DW_RUST_MAINTENANCE_LOOP`: `1` ou `true` adiciona a passagem de reparo (reparo de tarefas e timeouts de atividades) ao loop interno de timers e agendamentos. A imagem publicada define `1`, pois não tem agendador separado.
- `DW_RUST_EXPERIMENTAL`: exigido como `1` apenas por compilações de desenvolvimento sem versão de release. As imagens de release não precisam dele.
- `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` (antigo `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_ROWS`): respeitada antes de sua inclusão no contrato do PHP.
- Configurações exclusivas do Server nativo, como `DW_WORKER_LEASE_CREDENTIAL`, `DW_WORKER_REGISTRATION_RETENTION_SECONDS`, `DW_HTTP_ACCESS_LOG`, `DW_HTTP_BODY_READ_TIMEOUT_SECONDS`, `DW_TRANSITION_RUN_SNAPSHOT`, e os limites de aviso e de fan-out do histórico. A [referência de variáveis de ambiente do Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#environment-variable-reference) indica cada configuração que o Server nativo lê, recusa ou ignora.
- `DW_VIEWER_TOKEN`: um token `viewer` somente leitura. Ele deve ser diferente de todos os outros tokens.
- `DW_WATERLINE_ENABLED` (padrão `false`), `DW_WATERLINE_PATH` (padrão `/waterline`), `DW_WATERLINE_COOKIE_SECURE` (padrão `true`), `DW_WATERLINE_SESSION_TTL_SECONDS` (padrão `28800`), `DW_WATERLINE_SESSION_IDLE_SECONDS` (padrão `1800`), `DW_WATERLINE_ENV_NAME` e `DW_WATERLINE_ENV_COLOR` (antigos `WATERLINE_ENV_NAME` e `WATERLINE_ENV_COLOR`): a [interface Waterline integrada](/docs/monitoring#built-in-waterline), a partir da 3.52.1.
- `DW_ACTIVITY_FAILURE_CAUSES_ENABLED` (padrão `false`, a partir da 3.54.0): `true` ou `1` admite uma cadeia de causas nos relatos de falha de atividades remotas e anuncia a capacidade `activity_failure_cause_chain`. Qualquer valor diferente de `true`, `false`, `1` ou `0` impede a inicialização. Desativá-la mantém as cadeias guardadas e a restrição de leitores. Veja a ordem de implantação em [Cadeias de causas de falhas de atividade](/docs/failures-and-recovery#activity-failure-cause-chains).
- As chaves de Avro JSON, todas com padrão `false`: `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` (a partir da 3.43.0), `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` (a partir da 3.53.0), `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` e `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` (a partir da 3.54.0) e, a partir da 3.55.0, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`, `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED`, `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` e, a partir da 3.56.0, `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` e `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED`. Cada uma aceita `true`, `false`, `1` ou `0`. Qualquer outro valor, ou uma chave ativada sem as chaves de que depende, impede a inicialização. [Workers com Avro JSON e workers estritos somente JSON](/docs/polyglot/avro-json-workers/) explica o que cada uma faz e a ordem de implantação.

## Quando as alterações entram em vigor {#how-changes-take-effect}

Durante uma atualização gradual, cada nó aplica os limites que carregou. Contadores compartilhados de admissão não fazem nós com configurações diferentes concordarem sobre um limite. Uma requisição pode ser aceita por uma réplica da API e recusada por outra. Para aplicar uma alteração de limite de forma consistente:

1. Pause novos envios dos clientes e retire as réplicas afetadas da API do tráfego de entrada. Aguarde o término das requisições em andamento. Encerre de forma ordenada os papéis de fila e agendador afetados, respeitando seus prazos de desligamento.
2. Aplique a mesma configuração a cada papel afetado e reinicie-o ou substitua-o. Deixe o ponto de entrada de cada contêiner reconstruir seu cache de configuração.
3. Verifique os logs de inicialização em busca de erros de configuração, confirme a prontidão e teste o limite alterado antes de restaurar o tráfego e os envios. Consulte o [guia de implantação e prontidão](/docs/deployment#readiness-contract).

As configurações do operador armazenadas no banco de dados têm outro ciclo de vida. Quando bem-sucedidas, as alterações abaixo ficam disponíveis para operações posteriores sem reiniciar o Server:

| Opção | Alteração em execução | Escopo e limites |
| --- | --- | --- |
| Descrição e retenção do namespace | [`PUT /api/namespaces/{namespace}`](/docs/polyglot/server-api-reference#namespace-and-storage), ou [`dw namespace:update`](/docs/polyglot/cli-reference#namespace-and-search-attribute-commands) | A política se aplica às próximas passagens de retenção. Alterá-la não restaura dados já removidos. Consulte [Retenção do Server](/docs/polyglot/server#retention). |
| Política de armazenamento externo de payloads do namespace | [`PUT /api/namespaces/{namespace}/external-storage`](/docs/features/external-payload-storage#configuring-a-namespace) | Altera a política armazenada do namespace. As credenciais do provedor, os discos configurados e outras opções do processo ainda exigem a reinicialização descrita acima. Preserve o acesso aos objetos referenciados por execuções existentes. |
| Definições de atributos de pesquisa do namespace | [`POST` / `DELETE /api/search-attributes`](/docs/polyglot/server-api-reference#schedules-and-search-attributes) | Atualiza o registro usado pelas próximas requisições. Não regrava o histórico do workflow nem substitui os limites de tamanho e quantidade configurados pelo ambiente. |

Os valores padrão e os limites `DW_*` desta referência continuam sendo configurações do processo, a menos que uma operação documentada do plano de controle altere explicitamente o estado armazenado. O Server não consulta periodicamente os arquivos de configuração em busca de alterações.

## Como o contrato é aplicado {#how-the-contract-is-enforced}

O repositório do Server mantém o contrato canônico em `config/dw-contract.php`. O Server nativo 3.x executa a auditoria equivalente na inicialização, conforme descrito em [Server nativo 3.x](#native-server-3x). No PHP 2.x, na inicialização do contêiner, `php artisan env:audit` avisa quando encontra variáveis `DW_*` desconhecidas ou nomes antigos. Defina `DW_ENV_AUDIT_STRICT=1` para que o ponto de entrada falhe em vez de iniciar com avisos.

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
| `DW_SERVER_ID` | `gethostname()` | Identificador único da instância do Server usado na titularidade de leases e no registro de workers. | `WORKFLOW_SERVER_ID` |
| `DW_SERVER_KEY` | gerado ao iniciar o contêiner | Chave interna opcional do runtime. As imagens Docker geram uma automaticamente quando não está definida. | - |

## Autenticação {#authentication}

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_AUTH_DRIVER` | `token` | Driver de autenticação do PHP 2.x: `none`, `token` ou `signature`. O Server nativo 3.x aceita apenas `token`. | `WORKFLOW_SERVER_AUTH_DRIVER` |
| `DW_AUTH_TOKEN` | não definido | PHP 2.x: token bearer compartilhado quando não há token limitado por papel. Server nativo 3.x: obrigatório e aceito para todos os papéis. | `WORKFLOW_SERVER_AUTH_TOKEN` |
| `DW_WORKER_TOKEN` | não definido | Token bearer para registro, polling, heartbeats e conclusão de tarefas dos workers. | `WORKFLOW_SERVER_WORKER_TOKEN` |
| `DW_OPERATOR_TOKEN` | não definido | Token bearer para leituras e operações do operador no plano de controle. | `WORKFLOW_SERVER_OPERATOR_TOKEN` |
| `DW_ADMIN_TOKEN` | não definido | Token bearer para alterações de namespaces, retenção e outras operações administrativas. | `WORKFLOW_SERVER_ADMIN_TOKEN` |

Use credenciais limitadas por papel em produção. No PHP 2.x, `DW_AUTH_DRIVER=none` serve apenas para verificações locais básicas, pois permite acessar todos os endpoints sem token bearer nem assinatura; as imagens de release nativas o recusam.

## Polling e admissão dos workers {#worker-polling-and-admission}

Esses valores controlam os prazos de long polling, a coordenação de despertar, os limites de admissão do Server e os orçamentos limitados de despacho de tarefas.

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_WORKER_POLL_TIMEOUT` | `30` | Espera padrão quando o poll omite `timeout_seconds`. O valor enviado pelo SDK prevalece; este não é o máximo. Veja os [orçamentos de timeout completos](../deployment.md#worker-long-poll-timeout-budgets). | `WORKFLOW_SERVER_WORKER_POLL_TIMEOUT` |
| `DW_WORKER_LONG_POLL_MAX_CONCURRENT` | não definido; derivado de `PHP_CLI_SERVER_WORKERS` | Limite opcional de esperas simultâneas de long polling de tarefas de workflow ou atividade neste nó. O polling de consultas tem um orçamento separado. O Server nativo 3.x a aplica como limite de todo o nó, sem padrão derivado; veja [Server nativo 3.x](#native-server-3x). | `WORKFLOW_SERVER_WORKER_LONG_POLL_MAX_CONCURRENT` |
| `DW_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` | `2` | Workers do servidor CLI do PHP reservados para saúde e plano de controle ao calcular o limite de espera do long polling de workflows e atividades. O Server nativo 3.x reserva, em vez disso, conexões de banco de dados do pool de requisições, nenhuma por padrão; veja [Server nativo 3.x](#native-server-3x). | `WORKFLOW_SERVER_WORKER_LONG_POLL_RESERVED_HTTP_WORKERS` |
| `DW_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` | `5` | Máximo de tarefas de workflow expiradas recuperadas em cada passagem. | `WORKFLOW_SERVER_EXPIRED_WORKFLOW_TASK_RECOVERY_SCAN_LIMIT` |

A execução sticky não tem variáveis de ambiente próprias na imagem do Server. Consulte a [matriz de suporte do modo de serviço](/docs/polyglot/portable-worker-affinity/) para a execução sticky em cada SDK.

## Protocolo de workers e transporte de consultas {#worker-protocol-and-query-transport}

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_HISTORY_PAGE_SIZE_DEFAULT` | `WorkerProtocolVersion::DEFAULT_HISTORY_PAGE_SIZE` | Tamanho de página padrão para leituras de histórico dos workers. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_DEFAULT` |
| `DW_HISTORY_PAGE_SIZE_MAX` | `WorkerProtocolVersion::MAX_HISTORY_PAGE_SIZE` | Tamanho máximo de página respeitado nas leituras de histórico dos workers. | `WORKFLOW_SERVER_HISTORY_PAGE_SIZE_MAX` |
| `DW_UPDATE_VALIDATION_TIMEOUT` | `10` | Segundos que o plano de controle espera pelo resultado de um validador síncrono antes de aceitar uma atualização. | `WORKFLOW_SERVER_UPDATE_VALIDATION_TIMEOUT` |
| `DW_UPDATE_VALIDATION_LEASE_TIMEOUT` | `5` | Segundos durante os quais um validador mantém o lease de uma tarefa antes que um worker substituto com capacidade de validação possa tentar novamente. | `WORKFLOW_SERVER_UPDATE_VALIDATION_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TIMEOUT` | `DW_WORKER_POLL_TIMEOUT` | Segundos que o plano de controle espera pela resposta do worker a uma tarefa de consulta. | `WORKFLOW_SERVER_QUERY_TASK_TIMEOUT` |
| `DW_QUERY_TASK_LEASE_TIMEOUT` | `DW_WORKFLOW_TASK_TIMEOUT` | Prazo do lease das tarefas efêmeras de consulta entregues aos workers. | `WORKFLOW_SERVER_QUERY_TASK_LEASE_TIMEOUT` |
| `DW_QUERY_TASK_TTL_SECONDS` | `180` | Tempo durante o qual o Server mantém as linhas de resultados de consultas antes de removê-las. | `WORKFLOW_SERVER_QUERY_TASK_TTL_SECONDS` |
| `DW_QUERY_TASK_POLL_TIMEOUT` | `5` | Máximo de segundos que cada polling de consultas ocioso espera antes de verificar novamente a pressão de tarefas de workflow e a disponibilidade do plano de controle. | `WORKFLOW_SERVER_QUERY_TASK_POLL_TIMEOUT` |
| `DW_QUERY_TASK_POLL_MAX_CONCURRENT` | não definido; derivado de `PHP_CLI_SERVER_WORKERS` | Limite opcional de esperas simultâneas de long polling de consultas ociosas neste nó. Consultas pendentes ainda podem ser reivindicadas imediatamente antes de o polling começar a esperar. O Server nativo 3.x a aplica como limite de todo o nó, sem padrão derivado; veja [Server nativo 3.x](#native-server-3x). | `WORKFLOW_SERVER_QUERY_TASK_POLL_MAX_CONCURRENT` |
| `DW_WORKFLOW_TASK_TIMEOUT` | `60` | Prazo padrão do lease de uma tarefa de workflow, em segundos. | `WORKFLOW_TASK_TIMEOUT` |
| `DW_ACTIVITY_TASK_TIMEOUT` | `300` | Prazo padrão do lease de uma tarefa de atividade, em segundos. | `ACTIVITY_TASK_TIMEOUT` |
| `DW_WORKER_STALE_AFTER_SECONDS` | `max(DW_WORKER_HEARTBEAT_INTERVAL_SECONDS * 3, 30)` | Segundos após o heartbeat de um worker até considerar seu registro obsoleto. | `WORKFLOW_SERVER_WORKER_STALE_AFTER_SECONDS` |
| `DW_WORKER_HEARTBEAT_INTERVAL_SECONDS` | `10` | Cadência em segundos anunciada aos SDKs nas confirmações de registro e heartbeat do worker. | `WORKFLOW_SERVER_WORKER_HEARTBEAT_INTERVAL_SECONDS` |

## Limites, retenção e métricas {#limits-retention-and-metrics}

Essas opções controlam os limites das requisições e o crescimento limitado. Se uma aplicação se aproxima desses valores com frequência, prefira payloads menores, armazenamento externo de payloads ou continue-as-new em vez de aumentar os limites por padrão.

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_HISTORY_RETENTION_DAYS` | `30` | Dias de retenção padrão do histórico de execuções encerradas quando o namespace não os substitui. | `WORKFLOW_HISTORY_RETENTION_DAYS` |
| `DW_MAX_PAYLOAD_BYTES` | `2097152` | Máximo de bytes serializados de um payload. | `WORKFLOW_MAX_PAYLOAD_BYTES` |
| `DW_EXTERNAL_PAYLOAD_MAX_BYTES` | `67108864` | Tamanho máximo codificado em bytes (64 MiB) aceito pelo transporte autenticado de envio e leitura de payloads externos. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_MAX_BYTES` |
| `DW_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` | `30` | Orçamento em segundos das requisições de envio e leitura anunciado pelo Server aos clientes. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_REQUEST_TIMEOUT` |
| `DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` | `3600` | Segundos que um payload externo enviado pode permanecer sem reivindicação antes de sua referência opaca expirar. | `WORKFLOW_SERVER_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY` |
| `DW_MAX_MEMO_BYTES` | `262144` | Máximo de bytes serializados do memo de um workflow. | `WORKFLOW_MAX_MEMO_BYTES` |
| `DW_MAX_SEARCH_ATTRIBUTES` | `100` | Máximo de atributos de pesquisa de um workflow. | `WORKFLOW_MAX_SEARCH_ATTRIBUTES` |
| `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` | `128` | Comprimento máximo em bytes de uma chave de atributo de pesquisa. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` |
| `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` | `2048` | Tamanho máximo em bytes do valor textual de um atributo de pesquisa. | `WORKFLOW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` |
| `DW_MAX_PENDING_ACTIVITIES` | `2000` | Máximo de atividades pendentes por execução antes de recusar um lote de comandos. | `WORKFLOW_MAX_PENDING_ACTIVITIES` |
| `DW_MAX_PENDING_CHILDREN` | `2000` | Máximo de workflows filhos pendentes por execução antes de recusar um lote de comandos. | `WORKFLOW_MAX_PENDING_CHILDREN` |
| `DW_COMPRESSION_ENABLED` | `true` | Ativa a compactação de respostas JSON que ultrapassam o tamanho mínimo. | `WORKFLOW_SERVER_COMPRESSION_ENABLED` |

## Limites na fronteira de requisições do Server {#server-request-boundary-limits}

Ao usar o servidor independente, um conjunto separado de tetos é aplicado na fronteira de requisições HTTP, antes que uma tarefa de workflow, sinal, atualização ou consulta chegue ao plano de controle. Esses limites falham imediatamente com uma resposta `422 validation_failed` (ou `413 payload_too_large` nas verificações do corpo inteiro), para que clientes saibam o motivo da rejeição sem que o servidor grave qualquer registro no banco de dados.

| Limite | Padrão | Chave de configuração | O que restringe |
|---|---|---|---|
| Tamanho do corpo | 2 MiB | `server.limits.max_payload_bytes` | Total de bytes do corpo da requisição HTTP, exceto uma conclusão de tarefa de workflow no Server nativo 3.6.0 ou posterior (próxima linha) |
| Tamanho da conclusão de tarefa de workflow | 32 MiB (16 × tamanho do corpo) | derivado de `server.limits.max_payload_bytes` | Server nativo 3.6.0 ou posterior: uma requisição que conclui uma tarefa de workflow com comandos. Os argumentos de cada comando continuam respeitando o limite por payload |
| Tamanho do memo | 256 KiB | `server.limits.max_memo_bytes` | Memo serializado em `POST /workflows` e `POST /schedules` |
| Contagem de atributos de busca | 100 | `server.limits.max_search_attributes` | Atributos de busca personalizados registrados por namespace |
| Comprimento da chave de atributo de busca | 128 bytes | `server.limits.max_search_attribute_key_length` | Comprimento de uma única chave de atributo de busca no início |
| Tamanho do valor de atributo de busca | 2 KiB | `server.limits.max_search_attribute_value_bytes` | Cada valor de string (e cada elemento de um valor de array) no início |
| Nome de sinal / atualização / consulta | 256 bytes | `server.limits.max_operation_name_length` | Segmento do caminho da URL para nomes de sinal/atualização/consulta |
| Comprimento de `workflow_id` | 128 caracteres | validador do controlador | ID do workflow em `POST /workflows` |
| `workflow_type` / `task_queue` / `business_key` | 255 caracteres | validador do controlador | Campos de string em `POST /workflows` |
| `request_id` | 255 caracteres | validador do controlador | Token de deduplicação em sinais/atualizações/cancelamento/término |
| `reason` | 1.000 caracteres | validador do controlador | Texto do motivo em cancelamento/término/arquivamento |

Use as opções `DW_*` documentadas para os limites configuráveis do PHP
Server 2.x. Os limites de validação do controlador são fixos. O Native Server
3.x aceita as opções de suas [notas de implementação](#native-server-3x).
No native 3.8.0, `DW_MAX_PAYLOAD_BYTES=0` define um teto de zero bytes para
requisições comuns e conclusões de tarefas de workflow, recusando corpos não
vazios. O teto para nomes de operações é fixo em 256 bytes.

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

O Server nativo 3.9.1 inclui a [correção publicada](https://github.com/durable-workflow/server/releases/tag/3.9.1#other-changes): recusas `422 validation_failed` por campo, como `commands.0.activity_type`, antes de gravar. O runtime nativo 3.8.0 não validava esses limites de caracteres consistentemente; o SQLite podia guardar nomes longos demais sem avisar, enquanto outros backends retornavam erros de banco. Antes de atualizar, revise tipos de atividade e esperas de sinal com nomes acima de 191 caracteres: novos comandos com esses nomes agora são recusados. A revisão dos demais identificadores continua em [Server #607](https://github.com/durable-workflow/server/issues/607). O limite HTTP de 256 bytes para nomes de operações acima é separado.

### Tamanho da conclusão de tarefa de workflow {#workflow-task-completion-size}

No Server nativo 3.6.0 e posteriores, uma requisição que conclui uma tarefa de workflow com comandos (`POST /api/worker/workflow-tasks/{id}/complete` e `POST /api/worker/activity-tasks/{id}/continuation/complete`) pode ter até 16 vezes `max_payload_bytes`: 32 MiB com o padrão de 2 MiB. Ela segue `DW_MAX_PAYLOAD_BYTES` e não tem configuração própria. Os argumentos de cada comando continuam respeitando o limite por payload dentro da conclusão. O Server PHP 2.x e versões nativas anteriores limitam uma conclusão a um limite de payload, como qualquer outra requisição.

O runtime nativo 3.9.1 publica o orçamento real em `limits.max_workflow_task_completion_bytes` no cluster info. Ele mede o corpo JSON codificado completo, incluindo envelopes, metadados e comandos, nas duas rotas de conclusão. Use esse valor em vez de inferir um multiplicador pela versão ou somar argumentos decodificados. Os limites por valor e de rotas comuns não mudam. O campo não concede autorização adicional para upload de payloads externos ou posicionamento de referências.

O planejador de conclusões do Rust SDK 4.16 respeita um limite positivo publicado mesmo abaixo do limite comum. Campo ausente mantém o fallback conservador; um valor explícito malformado, nulo, zero, negativo ou não inteiro recusa o planejamento antes do upload. Rotas comuns ignoram esse campo de conclusão não utilizado.

Uma conclusão maior é recusada com `413 payload_too_large` e `limit_kind: workflow_task_completion_bytes` antes que algo seja registrado. Reexecutar a tarefa produz os mesmos comandos, então reenviar a conclusão recebe a mesma recusa. Quando o PHP SDK 3.17.0 ou posterior recebe essa recusa tipada, não reenvia a conclusão: o worker falha a execução uma única vez com um comando `fail_workflow` cuja mensagem começa com `Structural limit exceeded: workflow_task_completion_bytes:` e informa os dois tamanhos, e o Server registra a falha com `failure_category = structural_limit`.

Python SDK 2.17 e Rust SDK 4.15 incluem tratamento para a recusa tipada. No Server 3.8.0, um controle Python publicado recebeu `httpx.ReadError` antes do HTTP 413 e deixou o workflow pendente. O runtime nativo 3.9.1 corrige a resposta descartando dados de forma limitada: no máximo 64 MiB da carga restante por até dois segundos, antes de devolver a recusa original e fechar a conexão. Uploads que ultrapassem qualquer limite ainda podem ter erros de transporte.

O Python SDK 2.17.1 publicado com o Server nativo 3.9.1 qualificado (linux/amd64, SQLite) agora passa nos [controles com Worker realmente instalado](https://github.com/durable-workflow/.github/issues/228#issuecomment-6853834512): fan-out de 300 × 10 KB dentro do limite, um único 413 tipado e uma única falha estrutural sem atividades parciais para uma conclusão grande demais, e depois uma tarefa bem-sucedida no mesmo Worker. Isso qualifica esse par exato Python/Server.

Os [controles do PHP SDK 3.18.1 publicado / Server nativo 3.9.1](https://github.com/durable-workflow/.github/issues/228#issuecomment-6855610551) (PHP 8.3.36, linux/amd64, SQLite) também passam em 300 × 10 KB sem armazenamento externo, um único 413 tipado e uma falha estrutural sem atividades parciais para uma conclusão de 60 × 450 KB, seguidos de trabalho novo no mesmo Worker. Isso qualifica esse par exato PHP/Server; Rust 4.16 está qualificado abaixo. O fechamento entre produtos no #228 compartilhado e a aceitação de chaves no #216 compartilhado continuam separados.

Para manter uma conclusão dentro do limite:

- Divida um fan-out grande em lotes menores distribuídos entre tarefas de workflow.
- Mova trabalho para workflows filhos, ou use continue-as-new.
- Use armazenamento externo apenas para posições de payload suportadas. Argumentos de comandos de continuação de atividades permanecem inline; permissão de upload para atividade/resultado não autoriza referências nesses argumentos.

#### Planejamento de comandos em Rust {#rust-completion-planning}

Rust SDK 4.16 usa o orçamento positivo explícito de conclusão anunciado pelo produtor. Os [controles publicados 4.16/native 3.9.1](https://github.com/durable-workflow/sdk-rust/pull/258#issuecomment-6854288671) (linux/amd64, SQLite) passam fan-out inline de 300 × 10 KB sem armazenamento externo, um lote grande demais de 60 × 450 KB que falha estruturalmente sem atividades parciais e uma tarefa posterior bem-sucedida no mesmo Worker. Sem o campo explícito, produtores antigos mantêm o limite comum conservador. O orçamento maior não concede nova autorização de upload ou referências; argumentos de comandos de continuação de atividades permanecem inline. Esses controles não qualificam retries com chave do #216 compartilhado nem limpeza nativa por timeout.

## Inicialização do Docker {#startup-audit}

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_ENV_AUDIT_STRICT` | `0` | Impede a inicialização do contêiner se `env:audit` encontrar variáveis `DW_*` desconhecidas ou antigas. | - |

## Controles do pacote Workflow {#workflow-engine-settings}

| Variável | Valor padrão | Finalidade | Alias antigo |
| --- | --- | --- | --- |
| `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` | `10000` | Número de eventos de histórico a partir do qual o pacote solicita ao autor usar continue-as-new. | `WORKFLOW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` |
| `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` | `5242880` | Tamanho em bytes do histórico serializado a partir do qual o pacote solicita continue-as-new. | `WORKFLOW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY` | não definido | Chave HMAC opcional para autenticar os arquivos de exportação do histórico. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY` |
| `DW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` | não definido | Identificador da chave registrado junto às exportações assinadas do histórico. | `WORKFLOW_V2_HISTORY_EXPORT_SIGNING_KEY_ID` |
| `DW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` | `10` | Segundos que o Server espera para que uma atualização alcance uma etapa terminal. | `WORKFLOW_V2_UPDATE_WAIT_COMPLETION_TIMEOUT_SECONDS` |
| `DW_V2_LIMIT_PENDING_ACTIVITIES` | `2000` | Máximo de atividades pendentes do pacote. | `WORKFLOW_V2_LIMIT_PENDING_ACTIVITIES` |
| `DW_V2_LIMIT_PENDING_CHILDREN` | `1000` | Máximo de workflows filhos pendentes do pacote. | `WORKFLOW_V2_LIMIT_PENDING_CHILDREN` |
| `DW_V2_LIMIT_PENDING_TIMERS` | `2000` | Máximo de temporizadores pendentes do pacote. | `WORKFLOW_V2_LIMIT_PENDING_TIMERS` |
| `DW_V2_LIMIT_PENDING_SIGNALS` | `5000` | Máximo de sinais pendentes do pacote. | `WORKFLOW_V2_LIMIT_PENDING_SIGNALS` |
| `DW_V2_LIMIT_PENDING_UPDATES` | `500` | Máximo de atualizações pendentes do pacote. | `WORKFLOW_V2_LIMIT_PENDING_UPDATES` |
| `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | `2097152` | Máximo de bytes por payload do pacote. | `WORKFLOW_V2_LIMIT_PAYLOAD_SIZE_BYTES` |
| `DW_V2_LIMIT_MEMO_SIZE_BYTES` | `262144` | Máximo de bytes do memo de um workflow no pacote. | `WORKFLOW_V2_LIMIT_MEMO_SIZE_BYTES` |
| `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | `5000` | Máximo de eventos por transação de histórico do pacote. | `WORKFLOW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` |
| `DW_V2_MATCHING_ROLE_QUEUE_WAKE` | `true` | Determina se os workers de fila despertam o papel de correspondência a cada evento Looping. Use `false` para excluir os nós dedicados à execução do despertar por polling amplo quando um daemon dedicado de `php artisan workflow:v2:repair-pass --loop` realiza a varredura. | `WORKFLOW_V2_MATCHING_ROLE_QUEUE_WAKE` |
| `DW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` | `5` | Mínimo de segundos entre passagens de reparo de tarefas por fila. | `WORKFLOW_V2_TASK_REPAIR_LOOP_THROTTLE_SECONDS` |

## Cotas de payload externo e configurações S3 {#external-payload-quotas-and-s3}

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
| `DW_OBSERVABILITY_CONTEXT_ENABLED` | `false` | Ativar persistência e entrega limitadas de trace context e descoberta quando sua API e seu schema opcionais estiverem instalados. | - |
| `DW_STORAGE_ADMISSION_FILE` | `unset` | Arquivo local opcional de observação de pressão de armazenamento, somente leitura; observações inválidas ou antigas bloqueiam escritas. | - |
| `DW_STORAGE_ADMISSION_SOURCE` | `unset` | Identidade esperada do recurso de armazenamento na observação de admissão. | - |
| `DW_STORAGE_ADMISSION_MAX_AGE_SECONDS` | `15` | Idade máxima da observação de armazenamento em segundos, de 1 a 300. | - |
| `DW_RUNTIME_CREDENTIALS_ENABLED` | `false` | Ativar credenciais bearer de runtime duráveis, vinculadas ao namespace e apoiadas em banco de dados, pela API admin. | `WORKFLOW_SERVER_RUNTIME_CREDENTIALS_ENABLED` |

## Variáveis de infraestrutura de execução {#runtime-infrastructure-variables}

| Grupo | Variáveis | Uso |
| --- | --- | --- |
| Banco de dados | `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_SOCKET`, `DB_URL`, `DB_SSLMODE` (`DB_SSL_MODE`), `DB_SSLROOTCERT` (`DB_SSL_ROOT_CERT`), `MYSQL_ATTR_SSL_CA`, conjunto de caracteres, collation e chaves estrangeiras | Armazenamento SQL de estado das tabelas de workflows, namespaces, workers e projeções. Veja [TLS do banco de dados](#database-tls). |

## TLS do banco de dados {#database-tls}

O Server nativo 3.x resolve essas configurações como o PHP 2.x: mesmas entradas, aliases,
nomes de modo e recusas. Ele tem um único processo do Server para configurar, além de
qualquer comando `schema-upgrade` ou de migração executado contra o mesmo banco de dados.
No PHP 2.x, use as mesmas configurações TLS no servidor API, worker de fila, job de
inicialização/migração e agendador. O padrão do PostgreSQL é `prefer`;
MySQL/MariaDB mantêm os padrões de conexão quando nenhum modo é definido.
Nenhum desses padrões garante uma conexão criptografada e autenticada.

| `DB_SSLMODE` | PostgreSQL | MySQL / MariaDB |
| --- | --- | --- |
| `disable` | Sem TLS. | Sem TLS; opções TLS conflitantes são recusadas. |
| `allow`, `prefer` | TLS oportunista sem garantia de criptografia ou identidade. | Recusados. |
| `require` | Criptografia obrigatória. | Criptografia obrigatória com mysqlnd e OpenSSL. |
| `verify-ca` | Criptografia e cadeia de certificados confiável obrigatórias. | Recusado: PDO mysqlnd não verifica apenas a cadeia independentemente do hostname. |
| `verify-full` | Criptografia, cadeia confiável e hostname correspondente obrigatórios. | Criptografia, cadeia confiável e hostname correspondente obrigatórios. |

`DB_SSL_MODE` é um alias de `DB_SSLMODE`; `DB_SSL_ROOT_CERT`, de
`DB_SSLROOTCERT`. Para verificar certificados, monte um arquivo CA legível no
caminho configurado em **todos os papéis**, inclusive migrações.
`MYSQL_ATTR_SSL_CA` pode fornecer a CA para `verify-full` explícito em
MySQL/MariaDB. Conflitos entre configurações canônicas, aliases ou URL impedem
a inicialização. TLS obrigatório exige um hostname TCP explícito; sockets Unix
são recusados. Modos TLS explícitos de MySQL/MariaDB precisam de PDO MySQL com
mysqlnd e OpenSSL.

```dotenv
DB_CONNECTION=pgsql
DB_HOST=database.example.com
DB_SSLMODE=verify-full
DB_SSLROOTCERT=/run/database-ca/ca.pem
```

Use o hostname DNS do certificado. No Helm, configure `externalDatabase.sslMode`
e `externalDatabase.tls.existingSecret` / `caKey`. Crie o Secret antes da instalação
ou atualização; o chart monta sua CA nos quatro papéis, inclusive no hook de
inicialização. Reinicie os papéis persistentes após alterar o ambiente: a
configuração é armazenada em cache na inicialização.

## Logs dos contêineres {#container-logs}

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
