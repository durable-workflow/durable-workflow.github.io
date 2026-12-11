---
sidebar_position: 2
title: Server
description: Implantação e configuração do Durable Workflow Server independente.
tags:
  - server
  - plano-de-controle
  - operações
  - multilíngue
keywords:
  - Durable Workflow Server
  - servidor independente
  - API do plano de controle
  - workflows multilíngues
---

# Server {#server}

O Durable Workflow Server é publicado como um serviço independente de orquestração de workflows. O Server 3.x é uma implementação nativa (Rust) que executa como um único processo e expõe um plano de controle HTTP+JSON e um protocolo de workers independentes da linguagem. A linguagem de implementação não é uma exigência para a linguagem da aplicação. O PHP Server 2.x, que executava o motor PHP incorporado por trás dessa fronteira, está congelado na versão 2.11.8 e não receberá novas releases.

:::note Instalações existentes do PHP Server 2.x

O stack PHP 2.x (server, worker de fila, agendador, job de bootstrap e Redis) é o
[`docker-compose.published.yml` na tag 2.11.8](https://github.com/durable-workflow/server/blob/2.11.8/docker-compose.published.yml),
mantido nas releases atuais do Server como
[`docker-compose.php.yml`](https://github.com/durable-workflow/server/blob/main/docker-compose.php.yml).
As instalações PHP 2.x existentes podem passar para o Server nativo com o `upgrade-takeover` seguindo o
[runbook de migração para o Server nativo](%%artifact.serverTakeoverRunbookUrl%%).
A migração está qualificada na imagem publicada 3.0.4 (arm64) para bancos de dados gravados pelo PHP 2.11.8 em SQLite, MySQL 8.0 e PostgreSQL 17. MariaDB, amd64 e bancos de dados de outras releases do PHP (esquemas 2.8.0–2.11.8) têm apenas cobertura de CI com builds a partir do código-fonte.
A migração é sem volta, exige um backup prévio e o PHP precisa estar parado. Ela recusa bancos de dados e estados que não consegue transferir; as
[tabelas de recusa](%%artifact.serverTakeoverRunbookUrl%%#refusals)
do runbook listam cada caso. Ensaie-a primeiro em uma cópia restaurada do seu backup. Não há reversão para PHP depois da migração, e está previsto marcar a migração como obsoleta na linha 3.1.x.
A configuração abaixo marcada como PHP 2.x não se aplica ao Server nativo.

:::

## Segurança do PHP Server aposentado {#retired-php-server-security}

:::warning Aposentado e sem correção

O PHP Server 2.11.8 foi aposentado e continua sem correção para os avisos Laravel de novembro. Sua imagem publicada contém Laravel 13.34.0. Atualizar as dependências Composer de uma cópia do código-fonte não corrige essa imagem instalada. Consulte as condições revisadas no [aviso de segurança de 13 de novembro de 2026](https://github.com/durable-workflow/server/blob/3f21b754418ffea5e786f2bd48481a35c92ab1a2/docs/security/retired-php-server-2026-11-13.md).

O Laravel registra as rotas assinadas `GET /storage/{path}` e `PUT /storage/{path}`. A aplicação distribuída não emite suas URLs temporárias assinadas nem chama `Concurrency::run()`. O problema na dependência não demonstra um fluxo explorável no Server padrão. A exposição das rotas de armazenamento depende da obtenção ou emissão de uma URL temporária assinada válida e das condições de análise de requisições do aviso. Revise rotas e extensões próprias separadamente.

Pare de expor o serviço PHP aposentado e planeje a migração para native. Até a aposentadoria:

- Bloqueie todas as requisições `/storage/*` no ingress, incluindo GET e PUT, e confira a regra no endpoint real. Essas rotas são separadas do transporte autenticado `/api/external-payloads/v1`.
- Pare de emitir e reutilizar URLs temporárias de download ou upload do disco local. Revise extensões que geram rotas assinadas ou chamam Laravel Concurrency.
- Preserve um backup restaurável do banco de dados e do armazenamento externo de payloads. Pare todos os papéis PHP durante uma migração que escreva no banco.

Esses controles reduzem a exposição identificada das rotas de armazenamento; não instalam as correções nem demonstram que extensões próprias são seguras. Native usa um runtime Rust fora deste problema de dependência Laravel. Siga o [runbook de takeover com backup prévio](%%artifact.serverTakeoverRunbookUrl%%) somente dentro dos limites exatos de versão, backend e estado e ensaie em uma cópia restaurada. A inicialização native não converte um banco PHP, e a versão native mais recente não qualifica takeover novamente. Atualizações native posteriores mantêm os [requisitos explícitos de schema e restauração](../deployment.md#native-schema-upgrade-3-10).

:::

## É apenas para equipes PHP? {#is-this-only-for-php-teams}

Não. O [SDK Go](./go.md) está em prévia, e PHP, Python e Rust têm SDKs oficiais. Uma equipe que usa apenas Python ou Rust pode implantar o Server como infraestrutura, escrever workflows e atividades com seu SDK nativo e se comunicar pelo protocolo público. Sua aplicação não incorpora Laravel nem se torna uma aplicação Laravel.

Os caminhos de adoção são separados:

- **Servidor independente:** os operadores implantam a imagem publicada do Server e seu banco de dados. As equipes executam workers PHP, Python ou Rust nesse endpoint. O Server controla o estado de orquestração e a fronteira pública do plano de controle e dos workers.
- **Incorporação ao Laravel:** uma aplicação Laravel instala o pacote PHP de workflows e controla o motor por sua própria fila, banco de dados, configuração e implantação. Essa é a vantagem da integração nativa ao Laravel, não um requisito do servidor independente.

As três opções usam os mesmos conceitos de execução durável. Assim, um workflow filho ou uma atividade entre linguagens preserva o formato dos dados sem expor a serialização do PHP.

Se estiver escolhendo entre o Server independente e a incorporação do pacote, comece por [Modos de implantação](/docs/polyglot/deployment-modes). Esta página trata da distribuição no modo de serviço.

Use o Server independente quando precisar de:
- **Workflows multilíngues**: workers de workflows e atividades Go (prévia), PHP, Python e Rust compartilhando um runtime durável
- **Orquestração de microsserviços**: coordenar serviços escritos em linguagens diferentes
- **Runtime centralizado**: várias aplicações compartilham um motor de workflows
- **Ambientes sem Laravel**: usar o Durable Workflow fora do Laravel

Se já executa v2 incorporado a uma aplicação Laravel, use o [guia de migração para o Server](/docs/polyglot/embedded-to-server) para preparar chaves de tipo, implantar o Server ao lado da execução incorporada, conectar workers e direcionar apenas os novos inícios de workflow para o Server. Mantenha [Modos de implantação](/docs/polyglot/deployment-modes) por perto durante a mudança para preservar ids, resultados de comandos, semântica das tarefas e regras de propriedade do runtime explícitos.

Consulte [Compatibilidade e roteamento de workers](/docs/polyglot/worker-compatibility-routing) ao implantar coortes de compilação, drenar coortes antigas ou manter execuções prolongadas fixadas a executores compatíveis durante uma reversão.

Consulte [Topologia de papéis do Server](/docs/polyglot/server-role-topology) para conhecer o vocabulário de papéis, classes de processo, limites de autoridade, domínios de falha e caminho de migração que o PHP Server 2.x publica em `GET /api/cluster/info`. O Server nativo 3.x é executado como um único processo e não publica manifesto de topologia.

## Início rápido {#quick-start}

:::info Alternativa gerenciada

Os preços são em USD por runtime. Dev não tem SLA
de disponibilidade. Os planos HA estão previstos e ainda não podem ser provisionados.

:::

### Imagem publicada e SQLite {#published-image--sqlite}

A forma mais rápida de executar o Server sem código-fonte é a imagem Docker publicada. A imagem nativa usa por padrão SQLite em `/app/database/database.sqlite`; monte `/app/database` em um volume para que o banco de dados sobreviva à substituição do contêiner:

```bash
server_image=%%artifact.serverDockerHubImage%%
export DW_AUTH_TOKEN=dev-token

docker volume create durable-workflow-server-quickstart

docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-server-quickstart:/app/database \
  -e DW_AUTH_TOKEN="$DW_AUTH_TOKEN" \
  "$server_image"

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
curl http://localhost:8080/api/health
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info \
  | jq '{version, implementation}'
```

Na primeira inicialização, o Server cria seu schema e o namespace `default`. O mesmo processo dispara temporizadores duráveis e agendamentos e executa suas rotinas de manutenção, inclusive a aplicação de timeouts de atividades, enquanto os workers dos SDKs estão parados. Não há comando de bootstrap, worker de fila nem agendador. O Server se recusa a iniciar sem `DW_AUTH_TOKEN`.

A API é vinculada à interface de loopback e `dev-token` serve apenas para este exercício. Para acesso remoto, use a implantação Compose com credenciais próprias, TLS e controles de rede.

Remova o contêiner e o banco de dados deste exercício ao terminar:

```bash
docker rm -f durable-workflow-server
docker volume rm durable-workflow-server-quickstart
```

### Imagem publicada e Compose {#published-image--compose}

Use o artefato Compose publicado para um conjunto sem código-fonte apoiado por MySQL. Baixe-o da release selecionada e fixe a imagem:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info \
  | jq '{version, implementation}'
```

O conjunto é formado pelo Server nativo e pelo MySQL. O Compose se recusa a iniciar até que `DW_AUTH_TOKEN` seja definido. O [guia de implantação](/docs/deployment#single-node-production) trata do arquivo de ambiente de produção, de backups e de atualizações.

Atualizar para native 3.10.0, inclusive de 3.9.x, exige o [upgrade explícito do esquema](../deployment.md#native-schema-upgrade-3-10) antes de reiniciar. Versões anteriores também precisam das etapas intermediárias. Faça backup do banco e do armazenamento externo de payloads; o rollback restaura esse backup.

### Portas {#ports}

| Serviço | Porta | Finalidade |
|---------|------|---------|
| API do Server | 8080 | Endpoints do plano de controle e do protocolo dos workers, publicados em `127.0.0.1` por padrão (`SERVER_BIND_ADDRESS`, `SERVER_PORT`) |
| MySQL | 3306 | Banco de dados, acessível apenas pela rede do Compose |

## Configuração {#configuration}

O Server é configurado com variáveis de ambiente. As opções principais estão resumidas abaixo. O contrato completo `DW_*` para operadores está documentado na [referência de configuração](/docs/polyglot/server-config-reference).

### Banco de dados {#database}

```bash
DB_CONNECTION=mysql
DB_HOST=mysql
DB_PORT=3306
DB_DATABASE=workflow
DB_USERNAME=workflow
DB_PASSWORD=secret
```

As bases declaradas são MySQL 8.0, PostgreSQL 13 e SQLite 3.35. A [tabela de bancos](./database-support.md) separa essas declarações de compatibilidade dos testes exatos de código e da qualificação de imagens publicadas. O Server nativo aceita `DB_CONNECTION=sqlite` (padrão), `mysql`, `mariadb` ou `pgsql`, e espera um banco MySQL ou PostgreSQL que ainda não aceita conexões.

### Cache e fila (somente PHP 2.x) {#cache-and-queue-php-2x-only}

O Server nativo não tem armazenamento de cache, fila Laravel nem conexão Redis; estas configurações se aplicam apenas ao PHP Server 2.x.

```bash
CACHE_STORE=redis
QUEUE_CONNECTION=redis

REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=null
REDIS_DB=0
```

O cache deve permitir [bloqueios atômicos](https://laravel.com/docs/12.x/cache#atomic-locks). Drivers de fila: Redis, Amazon SQS, Beanstalkd e banco de dados.

No PHP 2.x, bloqueios atômicos de cache são necessários para os [limites de admissão por fila](/docs/polyglot/task-queue-admission) e a contrapressão de consultas. Use Redis em implantações PHP com vários nós nas quais a admissão de workflows, atividades ou consultas precisa valer entre todos os processos do Server.

### Autenticação {#authentication}

O Server nativo usa autenticação por token. Um `DW_AUTH_TOKEN` compartilhado é obrigatório: o Server se recusa a iniciar sem ele e aceita esse token para todos os papéis.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=your-secret-token-here
```

Todas as requisições devem enviar `Authorization: Bearer your-secret-token-here`.

Para clientes com privilégios mínimos, adicione tokens limitados por papel e entregue a workers e aplicações o token mais restrito. Mantenha o token compartilhado em segredo, como o token de administrador; o Server nativo recusa `DW_AUTH_BACKWARD_COMPATIBLE=false`, portanto ele não pode ser desativado.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Os tokens de worker permitem registrar workers, fazer polling, enviar heartbeats e concluir trabalho. Os de operador permitem iniciar, listar, sinalizar, consultar, atualizar, reparar, cancelar, terminar, arquivar e observar workflows. Os de administrador permitem usar endpoints administrativos, como gestão de namespaces e retenção.

O Server nativo recusa o driver `signature`. Uma imagem de release também recusa `DW_AUTH_DRIVER=none`, que admitiria todas as requisições como administrador.

**Somente PHP 2.x — assinatura HMAC:**

```bash
DW_AUTH_DRIVER=signature
DW_SIGNATURE_KEY=your-signature-secret
```

As requisições devem incluir `X-Signature`, calculada como `hash_hmac('sha256', request_body, DW_SIGNATURE_KEY)`. O PHP 2.x também permite chaves de assinatura limitadas por papel:

```bash
DW_AUTH_DRIVER=signature
DW_WORKER_SIGNATURE_KEY=worker-signature-secret
DW_OPERATOR_SIGNATURE_KEY=operator-signature-secret
DW_ADMIN_SIGNATURE_KEY=admin-signature-secret
```

**Somente PHP 2.x — sem autenticação** (apenas desenvolvimento):

```bash
DW_AUTH_DRIVER=none
```

⚠️ **Não use `none` em produção.** Todos os endpoints passam a ser públicos.

### Pacote Workflow (somente PHP 2.x) {#workflow-package-php-2x-only}

A imagem Docker do PHP 2.x instala o pacote `durable-workflow/workflow`. A imagem nativa não o instala. Em builds PHP 2.x, escolha a versão:

```bash
# Build-time arg (set in docker-compose.yml or pass to docker build)
WORKFLOW_PACKAGE_REF=v2        # branch, tag, or commit
WORKFLOW_PACKAGE_SOURCE=       # custom Git remote (optional)
```

### Retenção {#retention}

O PHP Server usa a retenção por namespace para selecionar o histórico encerrado que pode ser limpo. A duração limitada padrão é configurada com:

```bash
DW_HISTORY_RETENTION_DAYS=30
```

Cada busca usa a política **atual** do namespace. Alterar a duração também afeta o histórico encerrado antes da mudança. Isso não dá a cada execução um novo período de retenção a partir da data de atualização.

| Alteração de política | Efeito sobre execuções encerradas retidas |
| --- | --- |
| Reduzir a retenção limitada | Execuções antigas podem se tornar elegíveis na próxima busca. |
| Ampliar a retenção limitada | Execuções ainda retidas podem deixar de ser elegíveis. O histórico já removido não é restaurado. |
| Mudar para `forever` | As buscas não selecionam execuções e as passagens explícitas as ignoram. |
| Mudar de `forever` para `bounded` | Informe `retention_days`; o histórico encerrado existente é avaliado com essa duração. |

Por exemplo, em **19 de outubro às 12:00 UTC**, uma execução encerrada em **1º de outubro às 12:00 UTC** tem 18 dias. Está fora de uma janela de 7 dias e dentro de uma de 90. Alterar de 90 para 7 dias a torna elegível imediatamente; a limpeza pode processá-la em uma passagem posterior. Uma execução encerrada exatamente no limite fica fora dessa seleção, que usa uma comparação estritamente anterior.

#### Revisar uma alteração de retenção {#review-a-retention-change}

Antes de reduzir a retenção, revise os instantes de encerramento e preserve o histórico necessário. Exporte execuções importantes pela [API de exportação de histórico](./server-api-reference.md#workflow-control-plane) e mantenha cópias recuperáveis do banco de dados e dos payloads externos. Uma exportação de replay precisa dos objetos referenciados e não substitui um backup do banco de dados e do armazenamento.

##### Visualizar e aplicar uma alteração de retenção {#preview-and-apply-a-retention-change}

O Server nativo 3.30.0 e posteriores pode mostrar o impacto de uma política proposta antes que ela entre em vigor e aplicá-la somente enquanto essa prévia ainda for válida. As duas rotas exigem uma credencial de administrador. O PHP Server 2.x e versões nativas anteriores não as oferecem. `PUT /api/namespaces/{namespace}`, descrito abaixo, não muda. Ele continua ativando uma política imediatamente, sem plano nem confirmação, então os clientes existentes continuam funcionando.

Solicite um plano com os valores propostos de `retention_mode` e `retention_days`. Os campos seguem as regras da atualização do namespace, e um campo omitido mantém o valor atual. O parâmetro opcional `scan_limit` (padrão 1000, no máximo 10000) limita cada contagem. O parâmetro opcional `hold_scan_limit` (padrão 100, no máximo 1000) limita quantas execuções são verificadas quanto a bloqueios.

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

O plano não grava nada. Ele não altera nenhuma política, não marca nenhuma execução, não busca nenhum objeto de payload e não remove nada. Revise estes campos da resposta `durable-workflow.v2.retention-plan.v1` antes de aplicá-lo:

| Campo | O que indica |
| --- | --- |
| `current_policy`, `proposed_policy` | Cada política com seu instante de corte. |
| `retroactive` | `true` quando a proposta torna elegíveis para remoção execuções encerradas que a política atual mantém, por exemplo com menos dias ou com uma política limitada que substitui `forever`. |
| `changes` | Execuções encerradas e não arquivadas que se tornam elegíveis (`newly_eligible`), deixam de ser (`no_longer_eligible`), continuam elegíveis (`unchanged_eligible`) ou continuam retidas (`unchanged_retained`). Cada grupo lista até cinco execuções de exemplo, as mais antigas primeiro. |
| `exclusions` | Execuções arquivadas além do corte proposto (`archived`), execuções encerradas que uma proposta `forever` mantém (`forever`) e execuções abertas (`not_terminal`). Também execuções elegíveis que uma remoção ignoraria agora por causa de uma atividade abandonada ainda aberta (`detached_activity_hold`), de uma referência de payload que o Server não consegue resolver (`external_payload_cleanup_unavailable`) ou de um bloqueio ativo de backup online (`backup_hold`). |
| `policy_revision`, `plan_revision` | Os valores que a aplicação deve devolver. `policy_revision` identifica a política atual do namespace. `plan_revision` vincula o plano a essa política e a esta proposta exata. |

Cada contagem traz `count`, `lower_bound` e `complete`. Uma contagem que atinge seu limite de busca tem `count: null` e `complete: false`, e a lista `incomplete` do plano a nomeia. Trate essa contagem como um mínimo, não como um número exato. Qualquer alteração do modo ou dos dias de retenção gera uma nova `policy_revision`. Outras atualizações do namespace, como uma mudança de descrição, também alteram `updated_at`, então normalmente geram uma nova revisão, mas apenas na precisão armazenada. PostgreSQL e MySQL arredondam `updated_at` para o segundo inteiro mais próximo e o MariaDB o trunca no segundo, então uma atualização que armazena o mesmo segundo da escrita anterior do namespace deixa a revisão inalterada. O Server grava os horários do SQLite com milissegundos.

O plano é uma busca de um instante, não um conjunto de remoção. Ele lê um único snapshot e descreve apenas aquele momento. Antes da próxima passagem de retenção, execuções podem ser encerradas, passar do corte, ser arquivadas ou ganhar e perder bloqueios, e a própria política pode mudar. O plano não é uma lista fixa das execuções que uma passagem posterior removerá.

Para aplicar o plano, envie a mesma proposta com `policy_revision` e `plan_revision` do plano. Uma proposta retroativa também precisa de `"confirm_retroactive_pruning": true`, porque a remoção é irreversível. Substitua as duas revisões deste exemplo pelos valores do seu plano:

```bash
curl -sS -X POST "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod/retention-plan/apply" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7,"policy_revision":"sha256:…","plan_revision":"sha256:…","confirm_retroactive_pruning":true}'
```

As verificações e a atualização da política rodam em uma única transação de escrita, então nenhuma outra alteração de política pode ocorrer entre elas. A aplicação não altera nada e é recusada quando:

| Status e motivo | Causa | Próximo passo |
| --- | --- | --- |
| `409 retention_policy_revision_stale` | O namespace mudou depois do plano. A resposta traz a `policy_revision` atual. | Solicite e revise um novo plano. |
| `409 retention_plan_revision_mismatch` | A política enviada não é a política planejada. | Envie a política planejada ou planeje esta política primeiro. |
| `422 retention_pruning_confirmation_required` | A proposta é retroativa e `confirm_retroactive_pruning` não é `true`. | Revise as execuções que se tornam elegíveis e seus backups, depois confirme. |
| Erros de validação `422`, `422 invalid_namespace_definition` | Falta uma revisão ou a proposta viola as regras da atualização do namespace. | Corrija a requisição e planeje novamente se a proposta mudar. |

Uma aplicação aceita responde com o schema `durable-workflow.v2.retention-apply.v1`. Ela informa `applied_at`, `retroactive`, `confirmed_retroactive_pruning`, a `previous_policy` com sua `previous_policy_revision` e a `policy` aplicada com sua nova `policy_revision`. Um plano que altera o modo ou os dias de retenção não pode ser aplicado duas vezes, porque aplicá-lo muda a revisão. Um plano que propõe o modo e os dias atuais deixa a política inalterada, mas ainda altera `updated_at`, o que pode deixar desatualizados outros planos pendentes do namespace. Aplicá-lo de novo só é aceito se o `updated_at` armazenado não mudou (no PostgreSQL, MySQL e MariaDB, o mesmo segundo armazenado), e então regrava a mesma política. Caso contrário, é recusado como desatualizado.

A aplicação altera apenas a política do namespace. Ela não marca, arquiva nem remove nenhuma execução, e não inicia um período de carência. A política fica ativa a partir de `applied_at`. Cada passagem de retenção posterior remove as execuções encerradas e não arquivadas além do corte vigente nessa passagem. Isso pode incluir execuções encerradas ou envelhecidas depois do plano, e ignora as que estiverem arquivadas ou bloqueadas nesse momento.

##### Atualizar a política diretamente {#update-the-retention-policy-directly}

Sem um plano, atualize o namespace com uma credencial de administrador. A nova política fica ativa imediatamente:

```bash
curl -sS -X PUT "$DURABLE_WORKFLOW_SERVER_URL/api/namespaces/orders-prod" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"retention_mode":"bounded","retention_days":7}'
```

Para `forever`, envie `{"retention_mode":"forever","retention_days":null}`. Voltar à retenção limitada exige uma duração explícita de 1 a 365 dias.

Inspecione a política atual do namespace e a lista limitada de execuções elegíveis:

```bash
curl -sS "$DURABLE_WORKFLOW_SERVER_URL/api/system/retention?limit=100" \
  -H "Authorization: Bearer $DW_ADMIN_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`cutoff` descreve a busca atual. `expired_run_count` conta os IDs retornados até `scan_limit`, não todo o trabalho pendente. `scan_pressure: true` significa que esse limite foi atingido. Essa leitura não remove histórico.

A atualização não é uma prévia nem um período de carência: heartbeats normais dos workers já podem acionar uma pequena passagem de retenção com frequência limitada após alterar a política. `history:prune` agendado e as passagens explícitas do sistema também podem processar execuções elegíveis. Faça backups e revise **antes** de reduzir a política.

#### Limpeza e proteções {#retention-cleanup-and-protections}

`POST /api/system/retention/pass` sem `run_ids` seleciona execuções expiradas sob a política atual até seu limite. Inspecione `pruned`, `skipped`, `failed` e os motivos por execução da resposta para distinguir a seleção da exclusão concluída.

:::warning IDs explícitos ignoram a busca por idade

No PHP Server, fornecer `run_ids` direciona diretamente essas execuções encerradas, inclusive as mais recentes que a janela de retenção limitada atual. Não há interseção com a lista de execuções expiradas. Revise cada alvo como uma operação destrutiva. Omita `run_ids` na limpeza normal por idade.

:::

As passagens de retenção ignoram execuções arquivadas e namespaces configurados como `forever`. Arquivar mantém o histórico no mesmo banco de dados, não é uma cópia independente. Outras restrições, como uma atividade destacada ainda aberta, também podem impedir a exclusão. Verifique o motivo retornado em vez de presumir que uma execução selecionada foi removida.

Para manter um registro além da janela limitada de 1 a 365 dias, escolha entre preservar o histórico no banco de dados ou manter exportações verificadas independentes. O [procedimento de histórico de longo prazo](../configuration/pruning-workflows.md#keeping-history-beyond-database-retention) explica seleção por `CloseTime`, paginação, bytes externos e reconciliação antes da remoção. A API publicada não permite desarquivar. Uma execução arquivada não pode ser removida depois pelas passagens de retenção do Server.

A limpeza remove histórico, detalhes relacionados e payloads externos elegíveis. Uma ampliação posterior da política não pode recuperá-los. O [guia de limpeza incorporada](../configuration/pruning-workflows.md) descreve um processo separado controlado pela aplicação; sua API de limpeza não aplica a política de retenção por namespace do Server. Para outro runtime, confirme o comportamento de retenção antes de aplicar este procedimento do PHP Server.

Uma exportação de histórico preserva referências externas, não cópias independentes dos objetos. No Server native 3.0.3 ou posterior, `dw workflow:history-archive` (dw 2.13.0 ou posterior, credencial de administrador) grava um arquivo autossuficiente verificado. Ele contém a exportação, os bytes exatos de cada objeto externo referenciado por ela, um manifesto com os digests desses objetos e um recibo. O arquivo continua legível depois que a retenção limpa a execução, e também sem o Server ou seu armazenamento de payloads. Consulte os [comandos de arquivo de histórico](./cli-reference.md#history-archives) e o [guia do formato de arquivo](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md) do Server. O Server native 3.30.0 adiciona apenas o verificador offline `durable-workflow-server history-archive verify`. Recuse também históricos já limpos em vez de confiar no indicador `history_complete`: o caso conhecido de falsa completude permanece aberto em [Workflow #856](https://github.com/durable-workflow/workflow/issues/856).

### Namespaces {#namespaces}

O Server nativo cria o namespace `default` ao criar seu schema na inicialização, e uma requisição que omite o cabeçalho de namespace usa `default`. O Server nativo se recusa a iniciar se `DW_DEFAULT_NAMESPACE` for definido com qualquer valor diferente de `default`. No PHP 2.x, o comando `server-bootstrap` executa migrações e cria o namespace, e `DW_DEFAULT_NAMESPACE` altera o namespace usado quando uma requisição omite o cabeçalho:

```bash
DW_DEFAULT_NAMESPACE=default
```

Crie namespaces pela API:

```bash
curl -X POST http://localhost:8080/api/namespaces \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "production",
    "description": "Production workflows",
    "retention_days": 90
  }'
```

## Verificações de saúde {#health-checks}

O Server nativo publica três endpoints de descoberta. `GET /api/health` e `GET /api/ready` não exigem credenciais. `GET /api/cluster/info` exige um token de worker, operador ou administrador. Nenhum dos três exige o cabeçalho de versão do plano de controle.

### Saúde da API {#api-health}

```bash
curl http://localhost:8080/api/health
```

Retorna `200 OK` quando o Server consegue executar uma consulta trivial no seu banco de dados:

```json
{"status":"serving","checks":{"database":true}}
```

Quando essa consulta falha, retorna `503 Service Unavailable` com `"status":"degraded"` e `"database":false`. Como uma indisponibilidade do banco de dados faz essa verificação falhar, não a use como sonda de liveness que dispara reinicializações. O chart Helm usa uma sonda de liveness TCP e aplica a prontidão em `/api/ready`.

### Prontidão {#readiness}

```bash
curl http://localhost:8080/api/ready
```

`/api/ready` é a condição de prontidão para implantar. Só retorna `200 OK` quando o loop interno de timers e manutenção está em execução e saudável e o Server consegue ler todas as tabelas exigidas pelo seu schema:

```json
{
  "status": "ready",
  "development": false,
  "checks": {
    "database": {
      "status": "ok",
      "mode": "schema_read",
      "write_capacity_verified": false,
      "tls": {
        "mode": null,
        "encrypted": null,
        "ca_verified": null,
        "hostname_verified": null,
        "evidence": "not_verified",
        "scope": "rust_to_configured_database_endpoint"
      }
    }
  },
  "qualification": "release"
}
```

Caso contrário, retorna `503 Service Unavailable` com `"status":"not_ready"` e `checks.database.status: "failed"`, sem o bloco `tls`.

- `checks.database.mode: "schema_read"` e `write_capacity_verified: false` indicam que a prontidão comprova que o schema pode ser lido, não que o banco de dados tem capacidade de escrita.
- `checks.database.tls` informa o que as configurações de [TLS do banco de dados](/docs/polyglot/server-config-reference#database-tls) garantem para a conexão. O exemplo mostra SQLite, em que TLS não se aplica.
- `development` é `false` e `qualification` é `"release"` em uma imagem publicada. Uma compilação a partir do código-fonte sem versão de release informa `true` e `"unpublished_execution_slice"`.

O Server nativo não tem verificações de migrações, veredito de segurança da implantação nem bloqueio de inicialização. Ele cria ou verifica seu schema na inicialização e se recusa a iniciar contra um banco de dados PHP ou desconhecido até que a [migração para o Server nativo](%%artifact.serverTakeoverRunbookUrl%%) tenha sido executada.

### Capacidades do Server {#server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

Retorna a identidade da compilação, os indicadores de capacidade, os manifestos de protocolo, os limites e a descoberta do namespace indicado por `X-Namespace` (ou pelo parâmetro de consulta `namespace`; na ausência de ambos, `default`). Saída resumida da imagem 3.5.0:

```json
{
  "version": "3.5.0",
  "implementation": "rust",
  "development": false,
  "server_id": "2145ce2abb12",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "php": ">=3.8.1,<4.0.0",
    "python": ">=2.13.0,<3.0.0",
    "rust": ">=4.10.3,<5.0.0",
    "cli": ">=2.0.0,<3.0.0"
  },
  "client_compatibility": {
    "schema": "durable-workflow.v2.client-compatibility",
    "version": 2,
    "authority": "protocol_manifests",
    "fail_closed": true,
    "...": "..."
  },
  "capabilities": {
    "workflow_tasks": true,
    "activity_tasks": true,
    "signals": true,
    "queries": true,
    "updates": true,
    "schedules": true,
    "child_workflow_start_turn": true,
    "condition_wait_occurrence_deadline": true,
    "timer_runtime_contract": false,
    "payload_codecs": ["avro"],
    "response_compression": []
  },
  "control_plane": {
    "version": "2",
    "request_contract": { "schema": "durable-workflow.v2.control-plane-request.contract", "version": 1, "...": "..." }
  },
  "worker_protocol": {
    "version": "1.20",
    "server_capabilities": {
      "supported_workflow_task_commands": ["schedule_activity", "start_timer", "complete_workflow", "..."],
      "query_tasks": true,
      "workflow_updates": true,
      "sticky_execution": { "supported": true, "...": "..." },
      "sticky_history_suffix": { "supported": true, "version": 1 },
      "activity_workflow_continuation": { "version": 1, "...": "..." },
      "...": "..."
    }
  },
  "namespace": { "name": "default", "exists": true, "status": "active", "...": "..." },
  "limits": { "max_payload_bytes": 2097152, "...": "..." },
  "structural_limits": { "...": "..." },
  "discovery": {
    "mode": "compatibility",
    "operator_metrics_path": "/api/system/operator-metrics",
    "task_repair_path": "/api/system/repair"
  },
  "native_unqualified": {
    "topology": "Native runs as one process role and publishes no topology manifest.",
    "...": "..."
  },
  "payload_codec": "avro",
  "qualified_for_php_takeover": false
}
```

Notas sobre os principais campos para o código cliente:

- A versão de compilação está em `version`, não em `server_version`. `implementation` é `"rust"` no Server nativo.
- Verifique `control_plane.version` e `worker_protocol.version` antes de chamar a API. O nativo 3.5.0 serve o plano de controle `2` e o protocolo dos workers `1.20`, e aceita requisições de workers que enviem qualquer versão de protocolo de `1.0` a `1.20`.
- Desde o 3.5.0, `worker_protocol.server_capabilities` anuncia `sticky_execution` e `sticky_history_suffix`. Desde o 3.4.0, anuncia `activity_workflow_continuation`. Desde o 3.31.2, esse objeto também inclui `2` em `supported_versions` e um membro `v2`. Os workers do PHP SDK 3.38.0 e posteriores usam a versão 2 por padrão quando o Server a anuncia e, caso contrário, concluem as atividades pelo caminho comum. Os workers de versões anteriores do PHP SDK só usam a capacidade depois de ativá-la explicitamente. No nosso benchmark com 200 workflows de cinco etapas, a versão 2 reduziu o tempo total mediano em 27–29% ([medição](https://github.com/durable-workflow/server/issues/1181#issuecomment-7236357754)).
- Os comandos de tarefas de workflow ficam em `worker_protocol.server_capabilities.supported_workflow_task_commands`.
- Um indicador de capacidade definido como `false` identifica um recurso ou contrato publicado que o Server nativo não oferece. `response_compression` está vazio porque o Server nativo envia respostas sem compressão.
- `native_unqualified` lista cada membro da resposta do PHP 2.x que o Server nativo omite, com o motivo. Inclui `topology`.
- Desde a 3.1.0, o Server nativo também oferece `supported_sdk_versions` e `client_compatibility`, que os comandos `server:info` e `doctor` da CLI leem. `client_compatibility.authority` é `"protocol_manifests"`: verifique os manifestos de protocolo, não as faixas de SDK, antes de chamar a API.
- O único codec de payloads é Avro: `capabilities.payload_codecs` é exatamente `["avro"]`.
- `qualified_for_php_takeover` é sempre `false`. Ele descreve o Server em execução, que nunca assume um banco de dados na inicialização, e não se o `upgrade-takeover` aceitará o seu.
- A resposta também traz os manifestos `auth_composition_contract`, `principal_attribution_contract`, `service_catalog_read_contract` e `message_streams_contract`.

## Saúde, prontidão e topologia do PHP Server 2.x {#php-server-2x-health-readiness-and-topology}

O PHP Server 2.x, congelado na versão 2.11.8, publica uma superfície de descoberta maior que a do Server nativo. Tudo nesta seção se aplica somente ao PHP 2.x; o Server nativo não publica nada disso.

### Saúde da API no PHP 2.x {#php-2x-api-health}

`GET /api/health` retorna `200 OK` com o resumo da topologia do nó:

```json
{
  "status": "serving",
  "timestamp": "2026-04-15T12:00:00Z",
  "checks": {
    "database": "ok"
  },
  "topology": {
    "schema": "durable-workflow.v2.role-topology",
    "version": 4,
    "current_shape": "standalone_server",
    "current_process_class": "server_http_node",
    "current_roles": ["api_ingress", "control_plane", "matching", "history_projection"],
    "execution_mode": "remote_worker_protocol",
    "matching_role": {
      "queue_wake_enabled": true,
      "shape": "in_worker",
      "wake_owner": "worker_loop",
      "task_dispatch_mode": "poll",
      "partition_primitives": ["connection", "queue", "compatibility", "namespace"],
      "backpressure_model": "lease_ownership",
      "discovery_limits": {
        "poll_batch_cap": 100,
        "availability_ceiling_seconds": 1,
        "wake_signal_ttl_seconds": 60,
        "workflow_task_lease_seconds": 300,
        "activity_task_lease_seconds": 300
      }
    }
  }
}
```

### Resumo público da topologia {#public-topology-summary}

`GET /api/health` e `GET /api/ready`, sem autenticação, publicam o resumo `topology` do nó que responde. Esse bloco público é menor que `/api/cluster/info`, mas inclui os campos necessários para identificar nós de papéis separados antes da autenticação do plano de controle ou da resolução do namespace:

- `topology.schema`
- `topology.version`
- `topology.current_shape`
- `topology.current_process_class`
- `topology.current_roles`
- `topology.execution_mode`
- `topology.matching_role.queue_wake_enabled`
- `topology.matching_role.shape`
- `topology.matching_role.wake_owner`
- `topology.matching_role.task_dispatch_mode`
- `topology.matching_role.partition_primitives`
- `topology.matching_role.backpressure_model`
- `topology.matching_role.discovery_limits.poll_batch_cap`
- `topology.matching_role.discovery_limits.availability_ceiling_seconds`
- `topology.matching_role.discovery_limits.wake_signal_ttl_seconds`
- `topology.matching_role.discovery_limits.workflow_task_lease_seconds`
- `topology.matching_role.discovery_limits.activity_task_lease_seconds`

`topology.matching_role.discovery_limits` é o contrato numérico fixado do papel de correspondência compilado no pacote Workflow: `poll_batch_cap` é o máximo de linhas prontas retornadas por polling; `availability_ceiling_seconds` é a tolerância entre backends aplicada a `available_at` para suportar diferenças inferiores a um segundo em tarefas recém-disponíveis; `wake_signal_ttl_seconds` é o TTL padrão de sinais de `CacheLongPollWakeStore`; e `workflow_task_lease_seconds` / `activity_task_lease_seconds` são as durações padrão de seus leases. Reduzir esses valores é uma alteração de protocolo, pois workers e ferramentas os leem como o contrato oficial de correspondência.

O mesmo resumo aparece em `/api/ready` mesmo quando a implantação não está pronta. Assim, as sondas podem distinguir respostas de `server_http_node`, `scheduler_node`, `matching_node` e `execution_node` enquanto há bloqueios de inicialização.

### Prontidão no PHP 2.x {#php-2x-readiness}

```bash
curl http://localhost:8080/api/ready
```

`/api/ready` é a condição de prontidão para implantar. Só retorna `200 OK` se os pré-requisitos de inicialização e a segurança da implantação estiverem prontos ou em estado de aviso.

Interprete os campos legíveis por máquina assim:

- `checks.migrations.repository_exists` e `checks.migrations.pending_migrations` indicam se o repositório de migrações existe e quais registros continuam pendentes.
- `checks.migrations.adoptable_migrations` lista migrações de criação de tabelas que só precisam ser incorporadas ao histórico de migrações. É uma `warning`, não uma interrupção obrigatória, portanto o Server pode continuar pronto enquanto os operadores agendam essa incorporação.
- `checks.migrations.blocking_migrations` lista registros necessários à segurança da implantação que devem ser aplicados antes de admitir tráfego. Se a lista não estiver vazia, a prontidão é bloqueada com `checks.migrations.status = "pending"`.
- `checks.migrations.missing_tables` informa as tabelas duráveis ainda ausentes, e `checks.migrations.operator_surface` indica se a interface do operador v2 pode explicar a segurança da implantação após a inicialização.
- `checks.migrations.readiness_contract.version` fixa a revisão do contrato de inicialização e adoção de migrações que os scripts devem interpretar.
- `checks.workflow_v2` reflete a avaliação de segurança da implantação em todos os namespaces. Se ainda não puder ser avaliada, retorna `status: "blocked"` com `blocked_by`, `message` e `remediation` para corrigir o pré-requisito em vez de perseguir sintomas nas filas.

### Bloqueio de inicialização de workflows {#workflow-bootstrap-gate}

`checks.workflow_v2.status: "blocked"` também bloqueia rotas, não é apenas um sinal de prontidão. Enquanto a inicialização v2 está bloqueada, o Server recusa rotas de início e alteração de workflows, alteração de agendamentos, adaptadores de ponte e protocolo dos workers com HTTP `503` e `reason: "workflow_v2_blocked"`. A verificação ocorre após validar o papel e a versão do protocolo, mas antes de resolver o namespace, portanto requisições bloqueadas nunca descobrem sua existência.

A resposta de bloqueio de inicialização sempre inclui:

- `reason: "workflow_v2_blocked"` para que os clientes decidam por um nome legível por máquina e não por uma mensagem em prosa.
- `blocked_by`: lista ordenada de pré-requisitos que bloqueiam a prontidão, por exemplo `migrations`.
- `remediation`: instruções para o operador resolver os bloqueios, refletidas de `checks.workflow_v2.remediation` em `/api/ready`.

Famílias de rotas sujeitas ao bloqueio de inicialização:

- **Início e alteração de workflows**: rotas de início, comandos e comandos de uma execução específica em `/api/workflows`.
- **Alteração de agendamentos**: `POST /api/schedules`, `PUT /api/schedules/{scheduleId}`, `DELETE /api/schedules/{scheduleId}`, `POST /api/schedules/{scheduleId}/pause`, `POST /api/schedules/{scheduleId}/resume`, `POST /api/schedules/{scheduleId}/trigger` e `POST /api/schedules/{scheduleId}/backfill`.
- **Adaptadores de ponte**: `POST /api/bridge-adapters/webhook/{adapter}`.
- **Protocolo dos workers**: todas as rotas `/api/worker` e `/api/worker/*`, incluindo registro, heartbeat e operações de tarefas de workflow, consulta e atividade. Elas retornam o bloqueio no envelope do protocolo dos workers e preservam `X-Durable-Workflow-Protocol-Version` para que os SDKs interpretem o mesmo `reason: "workflow_v2_blocked"` do plano de controle.

As **leituras** de agendamentos são excluídas de propósito para permitir inspecioná-los durante a recuperação: `GET /api/schedules`, `GET /api/schedules/{scheduleId}` e `GET /api/schedules/{scheduleId}/history` continuam disponíveis enquanto o bloqueio de inicialização impede outras rotas.

### Capacidades do Server no PHP 2.x {#php-2x-server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

Retorna a versão de compilação do Server, as versões de SDKs aceitas, as capacidades do motor, a política de compatibilidade dos clientes e os manifestos do plano de controle e do protocolo dos workers com versões independentes:

```json
{
  "server_id": "server-1",
  "version": "2.0.0",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "php": ">=1.0",
    "python": ">=0.2,<1.0",
    "cli": ">=0.1,<1.0"
  },
  "client_compatibility": {
    "schema": "durable-workflow.v2.client-compatibility",
    "version": 1,
    "authority": "protocol_manifests",
    "top_level_version_role": "informational",
    "fail_closed": true
  },
  "capabilities": {
    "workflow_tasks": true,
    "activity_tasks": true,
    "signals": true,
    "queries": true,
    "updates": true,
    "schedules": true,
    "child_workflow_retry_policy": true,
    "child_workflow_timeouts": true,
    "payload_codecs": ["avro"],
    "response_compression": ["gzip", "deflate"]
  },
  "control_plane": {
    "version": "2",
    "header": "X-Durable-Workflow-Control-Plane-Version",
    "request_contract": { "schema": "durable-workflow.v2.control-plane-request.contract", "version": 1, "...": "..." },
    "response_contract": { "schema": "durable-workflow.v2.control-plane-response.contract", "version": 1, "...": "..." }
  },
  "worker_protocol": {
    "version": "1.0",
    "server_capabilities": {
      "long_poll_timeout": 30,
      "supported_workflow_task_commands": [
        "complete_workflow",
        "fail_workflow",
        "continue_as_new",
        "schedule_activity",
        "start_timer",
        "start_child_workflow"
      ],
      "workflow_task_poll_request_idempotency": true,
      "poll_status": true,
      "history_page_size_default": 500,
      "history_page_size_max": 1000,
      "activity_retry_policy": true,
      "activity_timeouts": true,
      "child_workflow_retry_policy": true,
      "child_workflow_timeouts": true,
      "parent_close_policy": true,
      "non_retryable_failures": true,
      "response_compression": ["gzip", "deflate"],
      "history_compression": {
        "supported_encodings": ["gzip"],
        "compression_threshold": 8192
      }
    }
  }
}
```

Use `client_compatibility.authority: "protocol_manifests"` como regra para verificar clientes. `version` no nível superior identifica a compilação. Os clientes CLI e SDK devem recusar a operação se `control_plane.version`, `control_plane.request_contract` ou `worker_protocol.version` estiver ausente ou não for aceito.

### Topologia de papéis e formato da implantação {#role-topology-and-deployment-shape}

A referência de cada campo deste manifesto está em [Topologia de papéis do Server](/docs/polyglot/server-role-topology). Esta seção mantém o exemplo `cluster/info`; use a página específica para reunir topologias aceitas, limites de autoridade, domínios de falha, limites de escala e contrato de migração.

`GET /api/cluster/info` também publica um manifesto `topology`. É o mapa de papéis legível por máquina do nó que responde. Operadores e automação podem ler um único contrato sem deduzir as funções do nó a partir de nomes de contêineres ou procedimentos de implantação.

```json
{
  "topology": {
    "schema": "durable-workflow.v2.role-topology",
    "version": 2,
    "supported_shapes": [
      "embedded",
      "standalone_server",
      "split_control_execution"
    ],
    "role_vocabulary": [
      "api_ingress",
      "control_plane",
      "matching",
      "history_projection",
      "scheduler",
      "execution_plane"
    ],
    "current_shape": "standalone_server",
    "current_process_class": "server_http_node",
    "current_roles": [
      "api_ingress",
      "control_plane",
      "matching",
      "history_projection"
    ],
    "execution_mode": "remote_worker_protocol",
    "matching_role": {
      "queue_wake_enabled": true,
      "shape": "in_worker",
      "wake_owner": "worker_loop",
      "task_dispatch_mode": "poll",
      "partition_primitives": [
        "connection",
        "queue",
        "compatibility",
        "namespace"
      ],
      "backpressure_model": "lease_ownership",
      "discovery_limits": {
        "poll_batch_cap": 100,
        "availability_ceiling_seconds": 1,
        "wake_signal_ttl_seconds": 60,
        "workflow_task_lease_seconds": 300,
        "activity_task_lease_seconds": 300
      }
    },
    "shape_assignments": {
      "embedded": {
        "process_classes": [
          {
            "name": "application_process",
            "roles": [
              "control_plane",
              "matching",
              "history_projection",
              "scheduler",
              "execution_plane"
            ]
          }
        ]
      },
      "standalone_server": {
        "process_classes": [
          {
            "name": "server_http_node",
            "roles": [
              "api_ingress",
              "control_plane",
              "matching",
              "history_projection"
            ]
          },
          {
            "name": "scheduler_node",
            "roles": ["scheduler"]
          },
          {
            "name": "worker_node",
            "roles": ["execution_plane"]
          }
        ]
      },
      "split_control_execution": {
        "process_classes": [
          {
            "name": "ingress_node",
            "roles": ["api_ingress"]
          },
          {
            "name": "control_plane_node",
            "roles": ["control_plane", "history_projection"]
          },
          {
            "name": "scheduler_node",
            "roles": ["scheduler"]
          },
          {
            "name": "matching_node",
            "roles": ["matching"]
          },
          {
            "name": "execution_node",
            "roles": ["execution_plane"]
          }
        ]
      }
    },
    "authority_boundaries": {
      "control_plane": {
        "writes": [
          "workflow_instances",
          "workflow_runs.status",
          "workflow_tasks.lifecycle"
        ]
      },
      "execution_plane": {
        "writes": [
          "workflow_tasks.outcomes",
          "activity_attempts",
          "worker_compatibility_heartbeats"
        ]
      },
      "matching": {
        "writes": [
          "workflow_tasks.leases",
          "activity_tasks.leases"
        ]
      },
      "history_projection": {
        "writes": [
          "history_events",
          "workflow_run_summaries",
          "workflow_history_exports"
        ]
      },
      "scheduler": {
        "writes": [
          "workflow_schedules.fire_state",
          "workflow_starts.scheduled"
        ]
      },
      "api_ingress": {
        "writes": ["worker_registrations"]
      }
    },
   "failure_domains": {
      "control_plane_down": {
        "effect": "workers_continue_claimed_tasks_only_until_lease_expiry",
        "operator_signal": "operator_commands_fail_fast"
      },
      "execution_plane_down": {
        "effect": "ready_tasks_accumulate_without_loss",
        "operator_signal": "operators_see_ready_depth_growth"
      },
      "matching_down": {
        "effect": "claim_falls_back_to_direct_ready_task_discovery",
        "operator_signal": "ready_depth_rises_while_claim_rate_falls"
      },
      "history_projection_down": {
        "effect": "projection_reads_may_stale_while_durable_writes_continue",
        "operator_signal": "projection_lag_seconds_may_increase"
      },
      "scheduler_down": {
        "effect": "scheduled_workflows_stop_firing_and_record_missed_runs",
        "operator_signal": "operators_see_missed_schedule_state"
      },
      "api_ingress_down": {
        "effect": "external_http_traffic_stops_at_the_edge",
        "operator_signal": "embedded_in_process_calls_may_continue"
      }
    },
    "scaling_boundaries": {
      "api_ingress": "incoming_http_request_rate",
      "control_plane": "operator_commands_and_run_lifecycle_transitions",
      "matching": "ready_task_rate_and_poller_count",
      "history_projection": "durable_event_rate",
      "scheduler": "active_schedule_count",
      "execution_plane": "workflow_and_activity_task_rate"
    },
    "migration_path": [
      {
        "step": "audit_role_boundaries",
        "result": "tooling flags cross-role writes before runtime shape changes",
        "reversible": true
      },
      {
        "step": "expose_role_bindings",
        "result": "container seams allow out-of-process adapters without patching the package",
        "reversible": true
      },
      {
        "step": "introduce_dedicated_matching_shape",
        "result": "matching can run as its own process class without changing the claim contract",
        "reversible": true
      },
      {
        "step": "split_history_projection",
        "result": "history and projections can move out of process without introducing a second writer",
        "reversible": true
      },
      {
        "step": "split_scheduler",
        "result": "schedule firing can move behind leader election while single-replica deployments stay legal",
        "reversible": true
      },
      {
        "step": "optional_execution_partitioning",
        "result": "workers can partition by namespace, connection, queue, and compatibility",
        "reversible": true
      }
    ],
    "kernel_invariants": [
      {
        "id": "single_persistence_engine",
        "summary": "one workflow database backs every topology shape; role split does not introduce a second persistence engine",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "single_worker_protocol",
        "summary": "one HTTP worker protocol carries claim, complete, fail, and heartbeat traffic across every topology; role split does not fork the worker contract",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "single_history_writer",
        "summary": "history_events has exactly one durable writer per logical event regardless of where the history/projection role runs",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "single_control_authority_per_run",
        "summary": "every mutation of a given workflow run routes through one control-plane authority; per-run row locks serialise transitions across replicas",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "embedded_topology_remains_supported",
        "summary": "the embedded shape where one process fills every role MUST stay legal; existing embedded hosts are never forced to migrate",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      },
      {
        "id": "role_split_is_topology_only",
        "summary": "splitting roles is a topology change, not a product fork; collapsing the roles back onto a single process is always a legal topology",
        "applies_to": ["embedded", "standalone_server", "split_control_execution"]
      }
    ]
  },
  "coordination_health": {
    "schema": "durable-workflow.v2.coordination-health.contract",
    "version": 2,
    "namespace_scope": "all_namespaces",
    "status": "ok",
    "http_status": 200,
    "warning_checks": [],
    "error_checks": [],
    "categories": {
      "correctness": "ok"
    },
    "checks": [
      {
        "name": "worker_compatibility",
        "status": "ok",
        "category": "correctness",
        "message": null
      },
      {
        "name": "activity_path",
        "status": "ok",
        "category": "correctness",
        "message": null
      }
    ],
    "routing_drains": {
      "queues_with_drains": 0,
      "draining_build_id_count": 0,
      "active_worker_count": 0,
      "draining_worker_count": 0,
      "stale_worker_count": 0,
      "queues": []
    }
  }
}
```

Interprete `topology.version` como a versão do esquema do manifesto de papéis, não como sinônimo da versão de compilação do Server. A automação deve verificar esse campo antes de presumir campos adicionados em revisões posteriores. O contrato público atual inclui `supported_shapes`, `role_vocabulary`, `current_shape`, `current_process_class`, `current_roles`, `execution_mode`, `matching_role`, `role_catalog`, `shape_assignments`, `authority_boundaries`, `authority_surfaces`, `failure_domains`, `supported_topologies`, `scaling_boundaries`, `migration_path` e `kernel_invariants`.

Interprete os campos assim:

- `supported_shapes` lista as topologias aceitas do produto.
- `role_vocabulary` é a lista fixa de papéis v2. É o vocabulário canônico para automação e diagnósticos.
- `current_shape`, `current_process_class` e `current_roles` descrevem o nó consultado agora. Use `current_process_class` como sua identidade declarada e compare o conjunto de papéis com `shape_assignments` dessa topologia para validá-la.
- `execution_mode` distingue a execução local de fila incorporada (`local_queue_worker`) da execução do Server independente pelo protocolo dos workers (`remote_worker_protocol`).
- `matching_role.queue_wake_enabled`, `matching_role.shape`, `matching_role.wake_owner`, `matching_role.task_dispatch_mode`, `matching_role.partition_primitives` e `matching_role.backpressure_model` indicam se o nó mantém o despertar dentro do worker ou espera que um loop dedicado de reparo ou correspondência faça a varredura, quais eixos de roteamento permanecem estáveis e qual limite durável de admissão a camada de correspondência aplica.
- `matching_role.discovery_limits` fixa os valores numéricos de correspondência compilados no pacote: `poll_batch_cap`, máximo de linhas prontas por polling; `availability_ceiling_seconds`, tolerância entre backends de `available_at` a diferenças inferiores a um segundo; `wake_signal_ttl_seconds`, TTL padrão de sinais de despertar do long polling; `workflow_task_lease_seconds`, lease padrão de tarefa de workflow; e `activity_task_lease_seconds`, lease padrão de tarefa de atividade. Eles permitem conferir o contrato sem buscar no código do pacote. Reduzir um valor é uma alteração de protocolo.
- `role_catalog` e `authority_surfaces` indicam as interfaces e os caminhos de alteração durável controlados por cada papel nesta revisão do manifesto.
- `shape_assignments` associa cada topologia aceita às classes de processo e conjuntos de papéis que ela pode executar.
- `supported_topologies` resume as famílias de implantação aceitas e as classes de nó esperadas por cada uma.
- `authority_boundaries` indica quais escritas duráveis cada papel deve alterar, para detectar desvios entre papéis antes de dividir uma implantação.
- `failure_domains` descreve o primeiro sinal de degradação visível ao operador quando um papel falha, em vez de deixá-lo implícito em um procedimento.
- `scaling_boundaries` identifica a principal dimensão de carga de cada papel ao dividir a topologia.
- As rotas hospedadas autenticadas recusam a operação se o nó não hospedar essa interface HTTP de controle. O Server retorna `503` com `reason: "topology_role_unavailable"`, `current_shape`, `current_process_class`, `current_roles`, `required_roles` e `missing_roles` para redirecionar o cliente a um nó que exponha a interface.
- `coordination_health` é o resumo de segurança da implantação de toda a frota publicado na mesma chamada. Usa o escopo `all_namespaces`, resume estado e resposta HTTP, lista nomes normalizados de verificações de aviso e erro que também alimentam a prontidão, e adiciona `blocked_by`, `message` e `remediation` quando pré-requisitos impedem avaliar a segurança.
- `coordination_health.checks[]` sempre inclui a verificação fixa `activity_path` junto de `worker_compatibility`, `task_transport`, `routing_health`, `durable_resume_paths` e verificações de projeções e agendador. `activity_path` é o equivalente de `task_transport` para atividades: mostra prazos de agendamento a início, início a encerramento, agendamento a encerramento ou heartbeat vencidos sem aplicação (`timeout_overdue`, `oldest_timeout_overdue_at`, `max_timeout_overdue_age_ms`) e novas tentativas persistentes pendentes (`retrying`, `oldest_retrying_started_at`, `max_retrying_age_ms`). Renomear a verificação é uma alteração de protocolo.
- `coordination_health.routing_drains` resume coortes de compilação em drenagem entre filas e namespaces. Se `queues_with_drains` for maior que zero, a frota está afastando tráfego intencionalmente de pelo menos uma coorte em drenagem.
- `migration_path` lista os passos ordenados da distribuição independente atual para limites de papéis mais isolados sem introduzir outro motor. `reversible: true` em cada entrada declara que voltar a uma topologia menos isolada continua válido.
- `kernel_invariants` lista as garantias duráveis que a divisão de papéis precisa preservar em qualquer topologia aceita: `single_persistence_engine`, `single_worker_protocol`, `single_history_writer`, `single_control_authority_per_run`, `embedded_topology_remains_supported` e `role_split_is_topology_only`. `applies_to` de cada entrada lista as topologias cobertas. A automação PODE usá-lo para verificar que uma mudança preserva o núcleo antes de aplicá-la.

Assim, a divisão de papéis é uma mudança de topologia, não outro motor nem outra API de plano de controle. Ao passar de uma frota `standalone_server` reduzida para `split_control_execution`, os operadores continuam lendo a mesma interface de descoberta. `current_shape`, `current_roles`, `execution_mode`, `matching_role`, `shape_assignments`, `authority_boundaries`, `failure_domains`, `scaling_boundaries` e `migration_path` são versionados juntos em um manifesto para que as ferramentas interpretem a mesma topologia publicada pelo Server.

A mesma restrição é exposta de forma legível por máquina em `topology.kernel_invariants`, para que a automação verifique antes da mudança que ela não introduz outro motor de persistência, uma bifurcação do protocolo dos workers, outro gravador de histórico ou uma migração irreversível.

O bloqueio de rotas hospedadas afeta apenas endpoints autenticados de API e workers. `GET /api/health`, `GET /api/ready` e `GET /api/cluster/info` autenticado continuam disponíveis para descoberta, liveness e inspeção de topologia mesmo em processos `scheduler_node`, `matching_node` e `execution_node` que não hospedam a interface HTTP de controle.

Para handlers externos independentes do transporte, o mesmo endpoint publica `worker_protocol.external_execution_surface_contract`. Esse manifesto define a [interface de execução externa no nível de atividade](/docs/polyglot/external-execution), vincula os contratos de entrada e resultado das tarefas externas e mantém o replay do workflow, `ContinueAsNew`, a ordem de sinais, atualizações e consultas e a interpretação do histórico dentro de runtimes reais.

Notas de campos para clientes:

- A versão da aplicação é `version`, não `server_version`.
- As capacidades de comandos de tarefas de workflow ficam em `worker_protocol.server_capabilities.supported_workflow_task_commands`, não no nível superior de `worker_protocol`. O mesmo objeto aninhado aparece em cada resposta do plano dos workers por `server_capabilities`.
- `worker_protocol.server_capabilities.poll_status` indica que as respostas de polling mantêm `poll_status` mesmo sem lease. Os workers podem distinguir `empty`, `throttled`, `unavailable` e `draining` sem interpretar mensagens de erro em prosa.
- As opções de comandos dos workers, incluindo políticas de novas tentativas, tempos limite, política de encerramento do pai e falhas não repetíveis, também aparecem em `server_capabilities` para negociar o comportamento sem outra consulta de informações do cluster.
- O único codec de payloads v2 fica em `capabilities.payload_codecs` e a lista é exatamente `['avro']`. Os serializadores PHP v1 de importação e drenagem são mecanismos internos de migração e nunca aparecem nas capacidades do runtime.

## Conectar workers {#connecting-workers}

Os workers fazem polling no Server e executam código de workflow ou atividades. Consulte a referência do [protocolo dos workers](/docs/polyglot/worker-protocol) para o contrato completo. Para a matriz de papéis de rotas, regras de namespace e dados exatos de registro, consulte [Namespace, autenticação e registro de workers](/docs/polyglot/namespace-auth-workers).

### Workers PHP {#php-workers}

As aplicações PHP independentes de frameworks e os workers remotos usam o SDK do Server independente. Não instalam Laravel nem o pacote Workflow incorporado:

<!-- docs-example id="server.php-sdk.install" -->
```bash
composer require %%artifact.phpSdkComposerPackage%%
```

Crie um cliente e registre funções de workflow ou atividade em um worker:

```php
use DurableWorkflow\Client;
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\WorkflowContext;

$client = new Client(
    'http://localhost:8080',
    token: getenv('DURABLE_WORKFLOW_AUTH_TOKEN') ?: null,
    namespace: 'default',
);

$worker = new Worker($client, taskQueue: 'polyglot-php');
$worker->registerWorkflow(
    'invoice',
    static function (WorkflowContext $context, string $invoiceId): array {
        $context->activity('charge-card', [$invoiceId]);

        return ['invoice_id' => $invoiceId, 'status' => 'paid'];
    },
);
$worker->run();
```

Consulte o [guia do SDK PHP](/docs/polyglot/php/) para cliente, autenticação, payloads e ciclo de vida do worker. O pacote separado `durable-workflow/workflow` é o runtime incorporado ao Laravel e o motor hospedado na imagem publicada do Server. Os workflows incorporados executam tarefas do pacote pelo worker da aplicação e não precisam deste Server.

### Workers Python {#python-workers}

Os workers Python usam o SDK `durable-workflow`:

```bash
pip install %%artifact.pythonPackagePin%%
```

Consulte o guia do [SDK Python](/docs/polyglot/python) para configurar workers.

### Workers em outras linguagens {#custom-language-workers}

Qualquer linguagem pode implementar um worker:
1. Registrando-o com `POST /api/worker/register`
2. Fazendo polling por `POST /api/worker/workflow-tasks/poll`, `POST /api/worker/activity-tasks/poll` ou `POST /api/worker/query-tasks/poll`
3. Concluindo tarefas com `POST /api/worker/workflow-tasks/{id}/complete`, `POST /api/worker/activity-tasks/{id}/complete` ou `POST /api/worker/query-tasks/{id}/complete`

Todas as requisições exigem:
- `Authorization: Bearer $TOKEN`
- `X-Namespace: your-namespace`
- `X-Durable-Workflow-Protocol-Version: 1.0`

O Server verifica se o namespace existe. Registre-o por `POST /api/namespaces` antes de direcionar workers ou clientes a ele. Caso contrário, retorna `404` com `reason: "namespace_not_found"`.

Consulte o [README do Server](https://github.com/durable-workflow/server#getting-started-end-to-end-workflow) para um passo a passo com curl.

Consulte [Admissão de filas](/docs/polyglot/task-queue-admission) para ajustar slots de registro, limites de leases ativos do Server, orçamentos de despacho por minuto e contrapressão de consultas.

## CLI {#cli}

A [CLI do Durable Workflow](/docs/polyglot/cli) oferece uma interface de shell para o Server:

```bash
# Install — Linux and macOS
curl -fsSL https://durable-workflow.com/install.sh | sh

# Install — macOS (Homebrew alternative)
brew install durable-workflow/tap/dw

# Install — Windows (PowerShell)
# irm https://durable-workflow.com/install.ps1 | iex

# Configure
export DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080
export DURABLE_WORKFLOW_AUTH_TOKEN=your-token
export DURABLE_WORKFLOW_NAMESPACE=default

# Use
dw server:health
dw workflow:list
dw workflow:start --type=my-workflow --input='["value"]'
dw workflow:start --type=my-workflow --input-file=input.json
```

Consulte a [página de instalação da CLI](/docs/polyglot/cli#install) para um instalador que detecta a plataforma e downloads diretos de binários.

Os comandos de filas mostram o estado de admissão de tarefas de workflow, atividade e consulta. Use-os para distinguir workers ausentes, slots saturados, limites do Server por leases ativos ou ritmo de despacho e excesso de consultas pendentes.

## Interface de operação (Waterline) {#operator-ui-waterline}

O Server 3.52.0 e versões posteriores servem o Waterline, a interface de operação, na própria porta. Ele vem desativado por padrão. Ative-o com uma única configuração:

```dotenv
DW_WATERLINE_ENABLED=true
```

Depois, abra `https://<server>/waterline/` e entre com um token `viewer`, `operator` ou `admin`. `DW_WATERLINE_PATH` o move para outro caminho absoluto. A interface está disponível somente em inglês, não carrega nada de outros hosts e não envia telemetria. [Monitoramento](/docs/monitoring#built-in-waterline) resume login, sessões e proxies.

A imagem de serviço separada `durableworkflow/waterline` está obsoleta a partir da 3.52.0 e recebe correções de segurança até 2027-06-30. Saia dela com [Como migrar para o Waterline integrado ao Server](/docs/waterline-migration/).

## Implantação {#deployment}

Use o [guia de implantação autogerenciada](/docs/deployment) para escolher uma topologia aceita antes de receber tráfego de produção. Ele distingue desenvolvimento local, produção em um nó, clusters pequenos, manifestos Kubernetes diretos e topologias orientadas pelo suporte.

O contrato de cluster pequeno autogerenciado é um contrato do PHP Server 2.x e é deliberadamente limitado: 2 ou 3 nós API sem estado atrás de um balanceador, um banco MySQL ou PostgreSQL externo compartilhado, Redis compartilhado, workers escalados separadamente e um único agendador ou processo de manutenção. Escolha atualizações com parada total ou [graduais](/docs/rolling-upgrades) conforme a versão. Esse contrato estabelece requisitos de diferença de versões, esquema, drenagem, prontidão e reversão. Clusters SQLite, implantações com vários nós sem Redis, agendadores duplicados, operação multirregião ativa/ativa e failover específico do provedor ficam de fora até serem validados separadamente. Nenhuma receita Compose nativa de cluster pequeno foi publicada; para mais de uma réplica do Server nativo, use o modo nativo do chart Helm, versionado à parte, documentado no [guia de implantação](/docs/deployment#helm-chart-for-kubernetes). O material multirregião ativo/passivo do [guia de autogerenciamento](/docs/deployment#activepassive-multi-region) orienta avaliações com suporte, não prova um contrato 2.0 de autosserviço. Cada região candidata deve partir de uma topologia documentada de uma região ou cluster pequeno.

Para implantações autogerenciadas, comece com imagens publicadas em vez de compilações da árvore de código-fonte:

- Docker Hub: `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry: `%%artifact.serverGhcrImage%%`
- Compose de imagem publicada: [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%)
- Chart Helm: `%%artifact.helmChartInstallIdentity%%`
- Manifestos Kubernetes diretos (formato PHP 2.x): [`k8s/`](https://github.com/durable-workflow/server/tree/main/k8s)

Implantações de produção devem fixar uma tag de versão ou digest, usar credenciais por papel, deixar o Server nativo verificar seu schema na inicialização (no PHP 2.x, executar inicialização e migrações) antes do tráfego e comprovar prontidão com `/api/ready`, `/api/cluster/info` e registro de workers. Não mude o tráfego com base apenas em `/api/health`.

## Referência da API {#api-reference}

Para uma referência completa de endpoints, cabeçalhos obrigatórios, papéis, protocolo dos workers, armazenamento externo e motivos de erro, consulte a [referência da API do Server](/docs/polyglot/server-api-reference).

O Server expõe três interfaces API:

### Plano de controle {#control-plane}

Inicie, descreva, sinalize, consulte, atualize, cancele e termine workflows. Gerencie namespaces, filas, agendamentos, atributos de pesquisa e workers. Cada requisição do plano de controle exige `X-Durable-Workflow-Control-Plane-Version: 2`. Se faltar, ela é recusada com `missing_control_plane_version`.

Endpoints principais:
- `POST /api/workflows`: iniciar um workflow
- `GET /api/workflows/{id}`: descrever um workflow
- `POST /api/workflows/{id}/signal/{name}`: enviar um sinal
- `POST /api/workflows/{id}/query/{name}`: executar uma consulta
- `POST /api/workflows/{id}/update/{name}`: executar uma atualização
- `POST /api/workflows/{id}/cancel`: encerrar a execução imediatamente como cancelada
- `POST /api/workflows/{id}/terminate`: terminar imediatamente
- `GET /api/workflows/{id}/runs/{runId}/history`: listar eventos da execução
- `GET /api/workflows/{id}/runs/{runId}/history/export`: exportar um pacote de replay
- `GET /api/namespaces`, `POST /api/namespaces`, `GET|PUT /api/namespaces/{namespace}`: gestão de namespaces
- `GET /api/workers`, `GET|DELETE /api/workers/{id}`: gestão da frota de workers
- `GET /api/task-queues`, `GET /api/task-queues/{taskQueue}`: tarefas pendentes, pollers, leases e admissão de filas
- `GET|POST /api/schedules`, `GET|PUT|DELETE /api/schedules/{id}`, `POST /api/schedules/{id}/{pause|resume|trigger|backfill}`: gestão de agendamentos
- `GET|POST|DELETE /api/search-attributes`: gestão de atributos de pesquisa
- `GET|POST|PUT|DELETE /api/service-endpoints...`: catálogo de serviços apenas para administradores, serviços aninhados, vínculos de operações e snapshots duráveis de chamadas
- `POST /api/system/repair/pass`, `POST /api/system/activity-timeouts/pass`, `POST /api/system/retention/pass`: passagens do operador

As respostas do plano de controle, incluindo listas de histórico, contêm metadados aninhados `control_plane` que identificam a operação e a versão do contrato de resposta. A exportação de histórico não usa esse envelope: retorna o pacote de replay sem alterações para que sua soma de integridade e assinatura opcional cubram o artefato exato recebido.

Falhas de validação retornam HTTP 422 com `reason: validation_failed`, `errors` e `validation_errors`. As rotas de operações também refletem esses dados em `control_plane.reason` e `control_plane.validation_errors`. As rotas direcionadas a uma execução específica refletem o `run_id` da URL na resposta e em `control_plane.run_id`, para distinguir comandos de instância dos direcionados a uma execução selecionada.

A visibilidade de filas permite determinar se o atraso vem do crescimento de tarefas pendentes, slots indisponíveis ou limites de admissão. `GET /api/task-queues` retorna um resumo por fila e `GET /api/task-queues/{taskQueue}` o amplia com `pollers` e `current_leases`. Ambas as rotas expõem `stats.approximate_backlog_count`, `stats.approximate_backlog_age_seconds` e contadores de prontidão e leases por tipo em `stats.workflow_tasks.*` / `stats.activity_tasks.*`. O detalhe também inclui `admission` para separar pressão de capacidade e limites do Server sobre filas ou consultas. As taxas globais de entrada e despacho ficam em `operator_metrics.backlog.tasks_added_last_minute` e `operator_metrics.backlog.tasks_dispatched_last_minute`. As rotas de filas expõem `stats.tasks_added_last_minute` e `stats.tasks_dispatched_last_minute` para comparar uma única fila.

### Protocolo dos workers {#worker-protocol}

Os workers se registram, fazem polling, enviam heartbeats e concluem tarefas. É necessário `X-Durable-Workflow-Protocol-Version: 1.0`.

Endpoints principais:
- `POST /api/worker/register`: registrar um worker
- `POST /api/worker/workflow-tasks/poll`: long polling de tarefas de workflow
- `POST /api/worker/workflow-tasks/{id}/complete`: concluir uma tarefa de workflow
- `POST /api/worker/query-tasks/poll`: long polling de consultas de workflow roteadas pelo Server
- `POST /api/worker/query-tasks/{id}/complete`: concluir uma tarefa de consulta de workflow
- `POST /api/worker/query-tasks/{id}/fail`: falhar ou recusar uma tarefa de consulta de workflow
- `POST /api/worker/activity-tasks/poll`: long polling de tarefas de atividade
- `POST /api/worker/activity-tasks/{id}/complete`: concluir uma tarefa de atividade

Consulte a referência do [protocolo dos workers](/docs/polyglot/worker-protocol) para detalhes.

### Descoberta sem versão {#discovery-unversioned}

Os únicos endpoints que **não** exigem `X-Durable-Workflow-Control-Plane-Version` são os de descoberta e as verificações de saúde:

- `GET /api/health`: verificação de liveness do banco de dados, sem autenticação
- `GET /api/ready`: condição de prontidão, sem autenticação
- `GET /api/cluster/info`: capacidades do Server, versões de protocolo e o único codec de payloads Avro. Os clientes devem consultá-lo primeiro para descobrir as versões aceitas do plano de controle e do protocolo dos workers.

## Solução de problemas {#troubleshooting}

### Os workers não recebem tarefas {#workers-not-receiving-tasks}

**Verifique:**
1. Os workers foram registrados? `curl http://localhost:8080/api/workers -H "Authorization: Bearer $TOKEN" -H "X-Durable-Workflow-Control-Plane-Version: 2" -H "X-Namespace: default"`
2. Fazem polling na fila correta?
3. O workflow foi iniciado com essa fila?
4. Somente PHP 2.x: o cache é compartilhado entre as instâncias do Server?

### As conexões de long polling expiram imediatamente {#long-poll-connections-timing-out-immediately}

**Verifique:**
1. O tempo limite do balanceador supera o do long polling, que é de 60 s por padrão?
2. Somente PHP 2.x: o driver de cache permite bloqueios atômicos? Teste `php artisan workflow:v2:doctor --strict`
3. Somente PHP 2.x: o Server consegue acessar o Redis?

### Erros de conexão ao banco de dados {#database-connection-errors}

**Verifique:**
1. O host e a porta do banco de dados estão corretos?
2. As credenciais são válidas?
3. O banco de dados existe?
4. Nativo: o Server registra uma recusa de schema na inicialização? Ele recusa um banco PHP ou desconhecido até que a [migração para o Server nativo](%%artifact.serverTakeoverRunbookUrl%%)
   tenha sido executada. PHP 2.x: as migrações executaram? `php artisan migrate:status`

### Falhas de autenticação {#auth-failures}

**Verifique:**
1. `DW_AUTH_DRIVER` corresponde ao método do cliente?
2. O token (ou, no PHP 2.x, o segredo HMAC) é igual no Server e no cliente?
3. `Authorization: Bearer $TOKEN` ou os cabeçalhos de assinatura HMAC são enviados?

## Saiba mais {#learn-more}

- [Referência do protocolo dos workers](/docs/polyglot/worker-protocol): contrato completo dos workers
- [Migração da incorporação para o Server](/docs/polyglot/embedded-to-server): adotar o Server a partir de uma aplicação Laravel v2 incorporada
- [SDK Python](/docs/polyglot/python): criar workers Python
- [CLI](/docs/polyglot/cli): interface de linha de comando
- [Repositório do Server](https://github.com/durable-workflow/server): código, issues e versões
