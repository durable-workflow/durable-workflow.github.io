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

O Server guarda o estado dos seus workflows e distribui o trabalho aos seus
workers. Ele é um único programa, publicado como imagem de container, e armazena
tudo em um único banco de dados. Seus clientes e workers falam com ele por HTTP,
em [Go](./go.md), [PHP](./php.md), [Python](./python.md), [Rust](./rust.md),
[TypeScript](./typescript.md) ou qualquer combinação dessas linguagens.

Se você ainda não executou nenhum workflow, comece pelos
[Primeiros passos](/docs/quickstart/). Para sair do pacote Laravel
`durable-workflow/workflow`, leia
[Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/).
Para sair do PHP Server 2.x, leia
[Mover cargas entre runtimes](./runtime-migration.md#php-server-2).

## Início rápido {#quick-start}

| Você quer | Use |
| --- | --- |
| experimentar na sua máquina | [SQLite](#published-image--sqlite) |
| um Server com PostgreSQL | [PostgreSQL](#published-image-postgresql) |
| um Server com MySQL | [MySQL](#published-image-mysql) ou o [arquivo Compose](#published-image--compose) |
| produção | o [guia de implantação](/docs/deployment/) |

Na primeira inicialização, o Server cria suas tabelas e o namespace `default`.
Ele não inicia sem `DW_AUTH_TOKEN`. Seus clientes e workers enviam esse token.
Nestes exemplos ele é `dev-token`, e o Server só pode ser acessado da sua própria
máquina.

### Imagem publicada e SQLite {#published-image--sqlite}

```bash
docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-quickstart:/app/database \
  -e DW_AUTH_TOKEN=dev-token \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

O banco de dados é um único arquivo no volume, então ele continua lá quando você
troca o container. Se o Server não estiver pronto depois de um minuto,
`docker logs durable-workflow-server` mostra o motivo.

### Imagem publicada e PostgreSQL {#published-image-postgresql}

```bash
docker network create durable-workflow

docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/postgresql/data \
  -e POSTGRES_DB=durable_workflow \
  -e POSTGRES_USER=durable_workflow \
  -e POSTGRES_PASSWORD=change-me \
  postgres:17

docker run -d --name durable-workflow-server --network durable-workflow \
  -p 127.0.0.1:8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DB_CONNECTION=pgsql \
  -e DB_HOST=durable-workflow-db \
  -e DB_DATABASE=durable_workflow \
  -e DB_USERNAME=durable_workflow \
  -e DB_PASSWORD=change-me \
  %%artifact.serverDockerHubImage%%

until curl -sf http://localhost:8080/api/ready >/dev/null; do sleep 1; done
echo "The Server is ready."
```

Isto também funciona com o PostgreSQL 18. A imagem dele guarda os dados em outro
lugar, então use com ela `-v durable-workflow-db:/var/lib/postgresql`. Para usar
um banco de dados que você já tem, omita o segundo comando e ajuste os valores
`DB_` aos do seu banco.

### Imagem publicada e MySQL {#published-image-mysql}

Use os comandos do PostgreSQL, mas com este banco de dados e com
`DB_CONNECTION=mysql` para o Server:

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

O Server cria triggers no banco de dados. Quando o MySQL grava um log binário,
o que o MySQL 8 faz por padrão, um usuário comum só pode criá-los com
`log_bin_trust_function_creators=1`. Sem isso, o Server para na primeira
inicialização com `native_child_checkpoint_trigger_privilege_required`. Em um
MySQL gerenciado, defina `log_bin_trust_function_creators` no grupo de parâmetros.

### Imagem publicada e Compose {#published-image--compose}

O arquivo Compose publicado inicia o Server com MySQL 8.0:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

O [guia de implantação](/docs/deployment#single-node-production) trata das
configurações de produção, dos backups e das atualizações. Antes de atualizar um
Server existente, leia
[atualizações de schema](../deployment.md#native-schema-upgrade-3-10).

### Limpe o ambiente {#clean-up}

Isto remove o Server e o banco de dados destes exemplos, com todos os dados:

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

### Portas {#ports}

| Serviço | Porta | Finalidade |
|---------|------|---------|
| API do Server e Waterline | 8080 | Clientes, workers e a página web. O arquivo Compose publica a porta em `127.0.0.1` (`SERVER_BIND_ADDRESS`, `SERVER_PORT`) |
| Banco de dados | 3306 ou 5432 | Nos exemplos acima, acessível apenas pela rede do Docker |

## Configuração {#configuration}

O Server é configurado com variáveis de ambiente. As configurações principais estão resumidas abaixo. Todas as configurações `DW_*` para operadores estão na [referência de configuração](/docs/polyglot/server-config-reference).

### Banco de dados {#database}

```bash
DB_CONNECTION=mysql
DB_HOST=mysql
DB_PORT=3306
DB_DATABASE=workflow
DB_USERNAME=workflow
DB_PASSWORD=secret
```

`DB_CONNECTION` é `sqlite` (o padrão), `mysql`, `mariadb` ou `pgsql`. `DB_PORT`
só é necessário quando seu banco de dados não usa a porta habitual. O Server
espera por um banco de dados que ainda não aceita conexões.
[Compatibilidade de bancos de dados](./database-support.md) lista as versões.

### Autenticação {#authentication}

O Server nativo usa autenticação por token. Um `DW_AUTH_TOKEN` compartilhado é obrigatório, e o Server se recusa a iniciar sem ele. Enquanto for o único token, ele pode fazer tudo.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=your-secret-token-here
```

Todas as requisições devem enviar `Authorization: Bearer your-secret-token-here`.

Para clientes com privilégios mínimos, adicione tokens limitados por papel e entregue a workers e aplicações o token mais restrito. O token compartilhado passa então a funcionar como token de administrador e não pode buscar trabalho por polling. Mantenha-o em segredo.

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

Os tokens de worker permitem registrar workers, fazer polling, enviar heartbeats e concluir trabalho. Os de operador permitem iniciar, listar, consultar, atualizar, reparar, cancelar, terminar, arquivar e observar workflows, e enviar sinais a eles. Os de administrador permitem usar endpoints administrativos, como gestão de namespaces e retenção.

Uma imagem de release recusa `DW_AUTH_DRIVER=none`, que admitiria todas as requisições como administrador.

### Retenção {#retention}

O Server usa a retenção por namespace para selecionar o histórico encerrado que pode ser limpo. A duração limitada padrão é configurada com:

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

Antes de reduzir a retenção, revise as datas de encerramento e preserve o histórico necessário. Exporte execuções importantes pela [API de exportação de histórico](./server-api-reference.md#workflow-control-plane) e mantenha cópias recuperáveis do banco de dados e dos payloads externos. Uma exportação de replay precisa dos objetos referenciados e não substitui um backup do banco de dados e do armazenamento.

##### Visualizar e aplicar uma alteração de retenção {#preview-and-apply-a-retention-change}

O Server nativo 3.30.0 e posteriores pode mostrar o impacto de uma política proposta antes que ela entre em vigor e aplicá-la somente enquanto essa prévia ainda for válida. As duas rotas exigem uma credencial de administrador. `PUT /api/namespaces/{namespace}`, descrito abaixo, não muda. Ele continua ativando uma política imediatamente, sem plano nem confirmação, então os clientes existentes continuam funcionando.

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
| `policy_revision`, `plan_revision` | Os valores que você deve devolver ao aplicar o plano. `policy_revision` identifica a política atual do namespace. `plan_revision` vincula o plano a essa política e a esta proposta exata. |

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

As verificações e a atualização da política rodam em uma única transação de escrita, então nenhuma outra alteração de política pode ocorrer entre elas. O Server se recusa a aplicar o plano, sem alterar nada, quando:

| Status e motivo | Causa | Próximo passo |
| --- | --- | --- |
| `409 retention_policy_revision_stale` | O namespace mudou depois do plano. A resposta traz a `policy_revision` atual. | Solicite e revise um novo plano. |
| `409 retention_plan_revision_mismatch` | A política enviada não é a política planejada. | Envie a política planejada ou planeje esta política primeiro. |
| `422 retention_pruning_confirmation_required` | A proposta é retroativa e `confirm_retroactive_pruning` não é `true`. | Revise as execuções que se tornam elegíveis e seus backups, depois confirme. |
| Erros de validação `422`, `422 invalid_namespace_definition` | Falta uma revisão ou a proposta viola as regras da atualização do namespace. | Corrija a requisição e planeje novamente se a proposta mudar. |

Quando o plano é aplicado, a resposta usa o schema `durable-workflow.v2.retention-apply.v1`. Ela informa `applied_at`, `retroactive`, `confirmed_retroactive_pruning`, a `previous_policy` com sua `previous_policy_revision` e a `policy` aplicada com sua nova `policy_revision`. Um plano que altera o modo ou os dias de retenção não pode ser aplicado duas vezes, porque aplicá-lo muda a revisão. Um plano que propõe o modo e os dias atuais deixa a política inalterada, mas ainda altera `updated_at`, o que pode deixar desatualizados outros planos pendentes do namespace. Aplicá-lo de novo só é aceito se o `updated_at` armazenado não mudou (no PostgreSQL, MySQL e MariaDB, o mesmo segundo armazenado), e então regrava a mesma política. Caso contrário, é recusado como desatualizado.

Aplicar o plano altera apenas a política do namespace. Isso não marca, arquiva nem remove nenhuma execução, e não inicia um período de carência. A política fica ativa a partir de `applied_at`. Cada passagem de retenção posterior remove as execuções encerradas e não arquivadas além do corte vigente nessa passagem. Isso pode incluir execuções encerradas ou envelhecidas depois do plano, e ignora as que estiverem arquivadas ou bloqueadas nesse momento.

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

A atualização não é uma prévia nem um período de carência: heartbeats normais dos workers já podem acionar uma pequena passagem de retenção com frequência limitada após alterar a política. O loop de manutenção do Server, executado a cada minuto, e as passagens explícitas do sistema também podem processar execuções elegíveis. Faça backups e revise **antes** de reduzir a política.

#### Limpeza e proteções {#retention-cleanup-and-protections}

`POST /api/system/retention/pass` sem `run_ids` seleciona execuções expiradas sob a política atual até seu limite. Inspecione `pruned`, `skipped`, `failed` e os motivos por execução da resposta para distinguir a seleção da exclusão concluída.

:::warning IDs explícitos ignoram a busca por idade

Informar `run_ids` atinge diretamente essas execuções encerradas, inclusive as mais recentes que a janela de retenção limitada atual. O Server não verifica se elas expiraram. Confira cada execução indicada, porque a remoção é definitiva. Omita `run_ids` na limpeza normal por idade.

:::

As passagens de retenção ignoram execuções arquivadas e namespaces configurados como `forever`. Arquivar mantém o histórico no mesmo banco de dados, não é uma cópia independente. Outras restrições, como uma atividade destacada ainda aberta, também podem impedir a exclusão. Verifique o motivo retornado em vez de presumir que uma execução selecionada foi removida.

Para manter um registro além da janela limitada de 1 a 365 dias, escolha entre preservar o histórico no banco de dados ou manter exportações verificadas independentes. O [procedimento de histórico de longo prazo](../retention.md#keeping-history-beyond-database-retention) explica seleção por `CloseTime`, paginação, bytes externos e reconciliação antes da remoção. A API publicada não permite desarquivar. Uma execução arquivada não pode ser removida depois pelas passagens de retenção do Server.

Uma exportação de histórico preserva referências externas, não cópias independentes dos objetos. No Server nativo 3.0.3 ou posterior, `dw workflow:history-archive` (dw 2.13.0 ou posterior, credencial de administrador) grava um arquivo autossuficiente verificado. Ele contém a exportação, os bytes exatos de cada objeto externo referenciado por ela, um manifesto com os digests desses objetos e um recibo. O arquivo continua legível depois que a retenção limpa a execução, e também sem o Server ou seu armazenamento de payloads. Consulte os [comandos de arquivo de histórico](./cli-reference.md#history-archives) e o [guia do formato de arquivo](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md) do Server. O Server nativo 3.30.0 adiciona apenas o verificador offline `durable-workflow-server history-archive verify`. Recuse também históricos já limpos em vez de confiar no indicador `history_complete`: o caso conhecido de falsa completude permanece aberto em [Workflow #856](https://github.com/durable-workflow/workflow/issues/856).

A limpeza remove o histórico, os detalhes relacionados e os payloads externos elegíveis. Uma ampliação posterior da política não pode recuperá-los.

### Namespaces {#namespaces}

O Server nativo cria o namespace `default` ao criar seu schema na inicialização, e uma requisição que omite o cabeçalho de namespace usa `default`.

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

O Server cria ou verifica seu schema na inicialização e se recusa a iniciar com um banco de dados que não conhece.

### Capacidades do Server {#server-capabilities}

```bash
curl http://localhost:8080/api/cluster/info \
  -H "Authorization: Bearer $TOKEN"
```

Retorna a identidade da compilação, os indicadores de capacidade, os manifestos de protocolo, os limites e a descoberta do namespace indicado por `X-Namespace` (ou pelo parâmetro de consulta `namespace`; na ausência de ambos, `default`). Saída resumida:

```json
{
  "version": "3.74.0",
  "implementation": "rust",
  "default_namespace": "default",
  "supported_sdk_versions": {
    "go": ">=1.0.0,<2.0.0",
    "php": ">=3.8.1,<4.0.0",
    "python": ">=2.13.0,<3.0.0",
    "rust": ">=4.10.3,<7.0.0",
    "typescript": ">=0.1.1,<1.0.0",
    "cli": ">=2.0.0,<3.0.0"
  },
  "capabilities": {
    "workflow_tasks": true,
    "signals": true,
    "schedules": true,
    "payload_codecs": ["avro"],
    "response_compression": ["gzip", "deflate"],
    "...": "..."
  },
  "control_plane": { "version": "2", "...": "..." },
  "worker_protocol": {
    "version": "1.20",
    "server_capabilities": { "query_tasks": true, "workflow_updates": true, "...": "..." },
    "...": "..."
  },
  "namespace": { "name": "default", "exists": true, "status": "active", "...": "..." },
  "limits": { "max_payload_bytes": 2097152, "...": "..." },
  "...": "..."
}
```

Os SDKs leem isso por você. Se você escrever seu próprio cliente:

- A versão do Server é `version`. Não tome decisões com base nela, e sim em `control_plane.version`, `worker_protocol.version` e nos indicadores de capacidade.
- O Server aceita requisições de workers com uma versão de protocolo de `1.0` até a indicada em `worker_protocol.version`.
- Uma capacidade com o valor `false` é uma que este Server não tem.
- `worker_protocol.server_capabilities.supported_workflow_task_commands` lista os comandos com que uma tarefa de workflow pode ser concluída.
- Os payloads são sempre Avro.

## Conectar workers {#connecting-workers}

Os workers fazem polling no Server e executam código de workflow ou atividades. Consulte a referência do [protocolo dos workers](/docs/polyglot/worker-protocol) para o contrato completo. Para a matriz de papéis de rotas, regras de namespace e dados exatos de registro, consulte [Namespace, autenticação e registro de workers](/docs/polyglot/namespace-auth-workers).

### Workers PHP {#php-workers}

As aplicações PHP independentes de frameworks e os workers remotos usam o SDK do Server independente. Não precisam de Laravel:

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

Consulte o [guia do SDK PHP](/docs/polyglot/php/) para cliente, autenticação, payloads e ciclo de vida do worker, e a ponte Laravel dele para aplicações Laravel.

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

Consulte [Admissão de filas](/docs/polyglot/task-queue-admission) para ver se os workers têm slots livres e para executar menos tarefas ao mesmo tempo.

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

Os comandos de filas mostram o estado de admissão de tarefas de workflow, atividade e consulta. Eles indicam se faltam workers, se todos os slots deles estão ocupados ou se há consultas demais esperando.

## Interface de operação (Waterline) {#operator-ui-waterline}

O Waterline é a página web do Server. Ele lista seus workflows e mostra cada etapa de uma execução. Vem desativado por padrão. Ative-o ao iniciar o Server:

```dotenv
DW_WATERLINE_ENABLED=true
```

Depois, abra `/waterline/` no endereço do próprio Server, por exemplo `https://server.example.com/waterline/`, e entre com um token `viewer`, `operator` ou `admin`, ou com `DW_AUTH_TOKEN`. Enquanto o Waterline está desativado, esse endereço só responde `Invalid or missing authentication token.`

Na sua própria máquina, sem HTTPS, defina também `DW_WATERLINE_COOKIE_SECURE=false`; sem isso, alguns navegadores descartam o login. Depois, abra `http://localhost:8080/waterline/`.

`DW_WATERLINE_PATH` move a página para outro caminho absoluto. Ela está disponível somente em inglês, não carrega nada de outros hosts e não envia telemetria. [Monitoramento](/docs/monitoring#built-in-waterline) trata das sessões e dos proxies.

A imagem de serviço separada `durableworkflow/waterline` está obsoleta a partir da 3.52.1 e recebe correções de segurança até 2027-06-30. Saia dela com [Como migrar para o Waterline integrado ao Server](/docs/waterline-migration/).

## Implantação {#deployment}

Use o [guia de implantações auto-hospedadas](/docs/deployment) para escolher uma topologia suportada antes de implantar tráfego de produção. Ele distingue desenvolvimento local, produção em nó único, implantações em cluster pequeno, o chart Helm para Kubernetes e topologias com suporte.

O contrato por conta própria de cluster pequeno é deliberadamente restrito: 2–3 réplicas nativas do Server atrás de um balanceador sem estado, um banco MySQL ou PostgreSQL externo compartilhado, um volume compartilhado para os objetos de payload externos e workers escalados de forma independente. Cada réplica executa a API e sua manutenção, então não há Redis, worker de fila nem agendador. Substitua as réplicas uma a uma dentro de uma linha minor nativa segundo o [contrato de atualização gradual](/docs/rolling-upgrades), e pare todas as réplicas para uma release que precise de `schema-upgrade`. Clusters SQLite, múltiplas regiões ativo/ativo e failover específico de provedor ficam fora desse contrato até serem validados separadamente. A seção [Implantações em cluster pequeno](/docs/deployment#small-clustered-deployments) traz o contrato completo, e o chart Helm cobre o Kubernetes. O material de múltiplas regiões ativo/passivo do [guia de auto-hospedagem](/docs/deployment#activepassive-multi-region) é um guia de avaliação com suporte, não um contrato por conta própria comprovado; cada região candidata ainda deve partir da forma documentada de região única ou cluster pequeno.

Para implantações de servidor auto-hospedadas, comece pelas imagens publicadas em vez de builds da árvore de código:

- Docker Hub: `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry: `%%artifact.serverGhcrImage%%`
- Compose com imagem publicada: [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%)
- Chart Helm: `%%artifact.helmChartInstallIdentity%%`

Implantações de produção devem fixar uma tag de versão ou um digest de imagem, usar credenciais por papel, deixar o Server nativo verificar seu esquema na inicialização antes de servir tráfego e comprovar a prontidão com `/api/ready`, `/api/cluster/info` e o registro de workers. Não mude o tráfego de produção com base apenas em `/api/health`.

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

A visibilidade de filas permite determinar se uma fila está atrasada porque as tarefas pendentes crescem ou porque os workers não têm slots disponíveis. `GET /api/task-queues` retorna um resumo por fila e `GET /api/task-queues/{taskQueue}` o amplia com `pollers` e `current_leases`. Ambas as rotas expõem `stats.approximate_backlog_count`, `stats.approximate_backlog_age_seconds` e contadores de prontidão e leases por tipo em `stats.workflow_tasks.*` / `stats.activity_tasks.*`. O detalhe também inclui o objeto `admission`, para que a automação veja se os workers ou as tarefas de consulta estão no limite. As taxas globais de entrada e despacho ficam em `operator_metrics.backlog.tasks_added_last_minute` e `operator_metrics.backlog.tasks_dispatched_last_minute`. As rotas de filas expõem `stats.tasks_added_last_minute` e `stats.tasks_dispatched_last_minute` para fazer a mesma comparação em uma única fila.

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

### As conexões de long polling expiram imediatamente {#long-poll-connections-timing-out-immediately}

**Verifique:**
1. O timeout do seu proxy ou balanceador de carga é maior que os polls dos workers? Consulte
   [limites de tempo](../deployment.md#worker-long-poll-timeout-budgets).

### Erros de conexão ao banco de dados {#database-connection-errors}

**Verifique:**
1. O host e a porta do banco de dados estão corretos?
2. As credenciais são válidas?
3. O banco de dados existe?
4. O Server registra `native_child_checkpoint_trigger_privilege_required`? Então o
   MySQL precisa de [mais uma configuração](#published-image-mysql).
5. O Server registra uma recusa de schema na inicialização? Ele recusa um banco de
   dados que não conhece. Para um banco do Server 2.x, consulte
   [Mover cargas entre runtimes](./runtime-migration.md#php-server-2).

### Falhas de autenticação {#auth-failures}

**Verifique:**
1. `DW_AUTH_DRIVER` corresponde ao método do cliente?
2. O token é igual no Server e no cliente?
3. O cabeçalho de autenticação é enviado? `Authorization: Bearer $TOKEN`

## Saiba mais {#learn-more}

- [Referência do protocolo dos workers](/docs/polyglot/worker-protocol): contrato completo dos workers
- [Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/): migrar uma aplicação Laravel incorporada ou v1 para o Server
- [SDK Python](/docs/polyglot/python): criar workers Python
- [CLI](/docs/polyglot/cli): interface de linha de comando
- [Repositório do Server](https://github.com/durable-workflow/server): código, issues e versões
