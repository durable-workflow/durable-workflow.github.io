---
sidebar_position: 2
title: Instalar o Server
description: Inicie o Durable Workflow Server com SQLite, PostgreSQL ou MySQL, defina seus tokens e namespaces, ative sua página web e resolva problemas na inicialização.
tags:
  - server
  - docker
keywords:
  - durable workflow server
  - docker
  - postgresql
  - mysql
---

# Instalar o Server {#server}

O Server guarda o estado dos seus workflows e distribui trabalho aos seus
workers. Ele é um único programa, publicado como imagem de contêiner, e armazena
tudo em um único banco de dados.

Se você ainda não executou nenhum workflow, comece pelos [Primeiros
passos](/docs/quickstart/). Para produção, leia [Executar o Server em
produção](../deployment.md).

## Inicie o Server {#quick-start}

| Você quer | Use |
| --- | --- |
| experimentá-lo na sua máquina | [SQLite](#published-image--sqlite) |
| um Server com PostgreSQL | [PostgreSQL](#published-image-postgresql) |
| um Server com MySQL | [MySQL](#published-image-mysql) ou o [arquivo do Compose](#published-image--compose) |

Nestes exemplos o token é `dev-token`, e o Server só pode ser acessado da sua
própria máquina, em `http://localhost:8080`.

### Com SQLite {#published-image--sqlite}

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

O banco de dados é um arquivo no volume, então ele é preservado quando você
troca o contêiner.

### Com PostgreSQL {#published-image-postgresql}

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

Isso também funciona com o PostgreSQL 18. A imagem dele guarda os dados em outro
lugar, então use para ela `-v durable-workflow-db:/var/lib/postgresql`. Para
usar um banco de dados que você já tem, pule o segundo comando e coloque os seus
valores nas variáveis `DB_`.

### Com MySQL {#published-image-mysql}

Use os comandos do PostgreSQL, mas com este banco de dados e com
`DB_CONNECTION=mysql` para o Server. Se você já experimentou o PostgreSQL,
[remova-o](#clean-up) primeiro, porque os dois usam os mesmos nomes:

```bash
docker run -d --name durable-workflow-db --network durable-workflow \
  -v durable-workflow-db:/var/lib/mysql \
  -e MYSQL_DATABASE=durable_workflow \
  -e MYSQL_USER=durable_workflow \
  -e MYSQL_PASSWORD=change-me \
  -e MYSQL_RANDOM_ROOT_PASSWORD=yes \
  mysql:8.4 --log-bin-trust-function-creators=1
```

A última configuração é necessária porque o Server cria triggers no banco de
dados. Em um MySQL gerenciado, defina `log_bin_trust_function_creators` no grupo
de parâmetros.

### Com Compose {#published-image--compose}

Isto inicia o Server com MySQL:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

### Remova tudo {#clean-up}

Isto remove o Server e o banco de dados destes exemplos, com todos os dados:

```bash
docker rm -f durable-workflow-server durable-workflow-db
docker volume rm -f durable-workflow-quickstart durable-workflow-db
docker network rm -f durable-workflow
```

## Configurações {#configuration}

Todas as configurações são variáveis de ambiente. A maioria das instalações
precisa destas:

| Configuração | Significado |
| --- | --- |
| `DW_AUTH_TOKEN` | Obrigatório. O token que pode fazer tudo, até você definir [tokens para cada função](#authentication) |
| `DB_CONNECTION` | `sqlite`, `mysql`, `mariadb` ou `pgsql` |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | Seu banco de dados |
| `DW_WATERLINE_ENABLED` | `true` ativa a [página web](#operator-ui-waterline) |
| `DW_HISTORY_RETENTION_DAYS` | Por quanto tempo os namespaces novos mantêm workflows encerrados; 30 dias se você não definir |

A [referência de configuração](./server-config-reference.md) traz todas elas.

## Tokens {#authentication}

Cada cliente e cada worker envia um token como `Authorization: Bearer <token>`.
O `dw` e os SDKs de Go, PHP e Python o leem de `DURABLE_WORKFLOW_AUTH_TOKEN`, e
os workers deles olham primeiro `DURABLE_WORKFLOW_WORKER_TOKEN`. Em Rust e
TypeScript, seu programa passa o token.

Só com `DW_AUTH_TOKEN`, todo mundo pode fazer tudo. Antes que outras pessoas
usem o Server, dê a cada programa [apenas o token de que ele
precisa](../deployment.md#security):

```bash
DW_WORKER_TOKEN=worker-secret      # run tasks
DW_OPERATOR_TOKEN=operator-secret  # start, signal and cancel workflows
DW_ADMIN_TOKEN=admin-secret        # namespaces and settings
```

Assim que você define um deles, `DW_AUTH_TOKEN` não serve mais para executar
workers.

## Namespaces {#namespaces}

Um namespace separa os workflows de uma equipe ou aplicação de todos os outros.
O Server cria o `default`, e tudo o usa, a menos que você indique outro. Para
ter mais um:

```bash
dw namespace:create production --description="Production workflows" --retention=90
export DURABLE_WORKFLOW_NAMESPACE=production
```

Crie-o antes que um worker ou cliente o use, ou o Server responde
`namespace_not_found`. Os detalhes estão em [Namespaces e
tokens](./namespace-auth-workers.md).

## A página web {#operator-ui-waterline}

O Waterline é a página web do Server. Ele lista seus workflows e mostra cada
etapa de uma execução. Ative-o ao iniciar o Server:

```dotenv
DW_WATERLINE_ENABLED=true
```

Depois abra `/waterline/` no endereço do Server e entre com um dos tokens dele.

Na sua própria máquina sem HTTPS, defina também
`DW_WATERLINE_COOKIE_SECURE=false`, ou alguns navegadores esquecem o login na
mesma hora. A página fica então em `http://localhost:8080/waterline/`. Em
[Monitoramento](../monitoring.md#built-in-waterline) há mais configurações.

## Se algo não funcionar {#troubleshooting}

Olhe primeiro o log do Server, por exemplo com
`docker logs durable-workflow-server`.

| Problema | Motivo |
| --- | --- |
| O Server para na primeira inicialização com `native_child_checkpoint_trigger_privilege_required` | O MySQL precisa de [mais uma configuração](#published-image-mysql) |
| Ele para com `native_schema_upgrade_required` | O banco de dados é de uma versão mais antiga. [Atualize o esquema](../deployment.md#upgrading) |
| Ele para porque não reconhece o banco de dados | O banco de dados é do Server 2.x ou pertence a outra coisa. Consulte [Mover cargas entre runtimes](./runtime-migration.md#php-server-2) |
| Toda requisição recebe 401 | O token está faltando ou não é o do Server |
| Um worker recebe 403 | Ele usa `DW_AUTH_TOKEN` embora você tenha definido um dos [tokens para cada função](#authentication) |
| Um workflow não começa a rodar | Nenhum worker escuta a fila de tarefas dele. Compare a fila em `dw workflow:list` com `dw worker:list` |
| Workers relatam 502 ou 504 de vez em quando | Um [proxy](../deployment.md#worker-long-poll-timeout-budgets) fecha as requisições deles cedo demais |
