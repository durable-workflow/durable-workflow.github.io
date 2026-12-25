---
title: Executar o Server em produção
description: Instale o Server para produção em uma máquina, em várias ou no Kubernetes, com tokens, HTTPS, backups e atualizações.
tags:
  - deployment
  - operations
  - kubernetes
  - docker
keywords:
  - produção
  - docker compose
  - helm
  - backup
  - atualização
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Executar o Server em produção {#self-hosting-deployments}

O Server é um programa e um banco de dados. Ele não precisa de agendador, fila
nem Redis, e cria suas tabelas na primeira inicialização. Seus workers são
programas separados que se conectam a ele.

Escolha onde ele vai rodar:

| Você tem | Use |
| --- | --- |
| Uma máquina | [Docker Compose](#single-node-production) com MySQL. A escolha mais comum para começar |
| Kubernetes | [O chart do Helm](#helm-chart-for-kubernetes) com seu próprio banco de dados |
| Várias máquinas, porque a API precisa continuar no ar quando uma delas para | [Vários Servers](#small-clustered-deployments) atrás de um balanceador de carga |

Para experimentar o Server na sua própria máquina, a [página do
Server](./polyglot/server.md) tem comandos mais curtos.

## Escolha um banco de dados {#database}

| Banco de dados | Versões que testamos | Bom para |
| --- | --- | --- |
| SQLite | embutido | Um único Server, para experimentar |
| PostgreSQL | 17 e 18 | Produção |
| MySQL | 8.0 e 8.4 | Produção |
| MariaDB | 10.11 | Quando você já o usa. Teste antes com a sua carga |

Use uma versão que o fornecedor ainda mantém. Não testamos TiDB, Vitess,
PlanetScale nem outros bancos de dados distribuídos.

## Uma máquina {#single-node-production}

1. Baixe o arquivo do Compose:

   ```bash
   curl -fsSLO %%artifact.serverComposeUrl%%
   ```

2. Salve suas configurações como `durable-workflow.prod.env`, fora do controle
   de versão. Substitua cada valor que começa com `replace`, por exemplo pela
   saída de `openssl rand -hex 32`:

   ```env
   %%artifact.serverImageEnv%%

   DB_DATABASE=durable_workflow
   DB_USERNAME=workflow
   DB_PASSWORD=replace-with-random-password
   DB_ROOT_PASSWORD=replace-with-random-root-password

   DW_AUTH_TOKEN=replace-with-random-shared-token
   DW_WORKER_TOKEN=replace-with-worker-token
   DW_OPERATOR_TOKEN=replace-with-operator-token
   DW_ADMIN_TOKEN=replace-with-admin-token
   ```

3. Inicie o Server:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml up -d --wait
   ```

4. Verifique se ele responde:

   ```bash
   curl http://localhost:8080/api/ready
   ```

O Server escuta apenas em `127.0.0.1:8080`, e o MySQL não pode ser acessado de
fora. Agora siga as duas próximas seções antes que outras pessoas o usem.

## Tokens e HTTPS {#security}

- **Coloque um proxy reverso com HTTPS na frente do Server.** Ele não oferece
  HTTPS por conta própria. Dê ao proxy tempo suficiente para as [requisições
  longas](#worker-long-poll-timeout-budgets) dos workers.
- **Dê a cada programa apenas o token de que ele precisa:**

  | Token | Para |
  | --- | --- |
  | `DW_WORKER_TOKEN` | Workers |
  | `DW_OPERATOR_TOKEN` | Sua aplicação, o `dw` e as pessoas que iniciam workflows, enviam sinais a eles ou os cancelam |
  | `DW_ADMIN_TOKEN` | Namespaces e configurações |
  | `DW_AUTH_TOKEN` | Ninguém. Ele pode fazer tudo o que um token de administrador pode. Mantenha-o em segredo |

- **Criptografe a conexão com o banco de dados** se ele estiver em outra
  máquina; consulte [TLS do banco de
  dados](./polyglot/server-config-reference.md#database-tls).
- **Argumentos, resultados e mensagens de erro são armazenados como estão.** Se
  contiverem dados pessoais, [criptografe-os no
  SDK](./polyglot/payload-protection.md) e defina por quanto tempo os workflows
  encerrados são [mantidos](./retention.md). IDs de workflow e atributos de
  busca nunca são criptografados.

## Backups {#backups}

Faça backup de duas coisas juntas, antes de cada atualização e periodicamente:

- **O banco de dados.** Ele contém todos os workflows.
- **O volume `server_storage`,** montado em `/app/storage`. Ele contém os
  [valores grandes](./features/external-payload-storage.md), se você os armazena
  fora do banco de dados.

Guarde com o backup o arquivo de configurações e a versão da imagem. O
[procedimento de backup e
restauração](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md)
traz todos os passos. Teste a restauração uma vez antes de precisar dela.

## Atualize o Server {#upgrading}

Leia as [notas de versão](https://github.com/durable-workflow/server/releases)
de todas as versões entre a sua e a nova. Elas dizem se o esquema do banco de
dados muda.
O Server 3.77.1 também precisa de
[workers novos](./compatibility.md#runtime-protocol-compatibility).
Depois do Server 3.79.0,
[atualize também os workers](./compatibility.md#after-server-3-79).

**O esquema continua o mesmo:** faça um backup, altere `DW_SERVER_IMAGE` nas
configurações e execute:

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

Com vários Servers, [substitua um após o
outro](./polyglot/worker-build-id-rollout.md#replace-servers).

**O esquema muda:** todos os Servers precisam parar.

1. Pare o Server e deixe o banco de dados rodando:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```

2. Faça um backup. É o único caminho de volta, porque um Server mais antigo
   recusa o esquema novo.
3. Altere `DW_SERVER_IMAGE` nas configurações e inicie o Server como acima. Ele
   mesmo atualiza o esquema.

Você pode pular versões se nenhuma execução estiver aberta. Só uma versão anterior à 3.59.0 precisa antes de
[uma etapa com o Server 3.75.1](https://github.com/durable-workflow/server/blob/main/docs/upgrading.md#from-358-or-older).

## Workflows que esperam por meses {#long-waits}

Se seus workflows esperam por semanas ou meses, procure execuções antigas antes de
atualizar o Server ou um SDK para uma nova versão minor.

**Uma execução aberta continua depois da atualização para a próxima versão minor,**
por exemplo de 3.77 para 3.78, com todos os SDKs. Uma execução que começou duas
versões minor antes pode parar com um erro. Versões de patch, como de 3.77.1 para
3.77.2, não contam.

Procure, então, as execuções que começaram antes da sua última atualização para uma
versão minor. Informe o horário dela e faça isso em cada namespace:

```bash
dw workflow:list --status=running --query='StartTime < "2026-12-24T18:00:00Z"'
```

Se a lista estiver vazia, atualize. Se não estiver, você tem dois caminhos:

- **Espere para atualizar** até que essas execuções terminem.
- **Faça com que elas continuem como novas.** A nova execução tem um histórico novo, da
  versão que você usa agora, então também continua depois da próxima atualização.

Para o segundo caminho, o workflow precisa estar preparado. Faça com que ele espere a
sua data ou um sinal, o que vier primeiro, e
[continue como novo](./features/continue-as-new.md) quando o sinal chegar. Passe a data
como argumento, não o número de dias. Depois envie o sinal para as execuções da lista:

```bash
dw batch:signal renew --manifest=renew.jsonl \
  --query='StartTime < "2026-12-24T18:00:00Z"'
```

Rode o primeiro comando de novo. Se ele ainda mostrar execuções, repita o sinal com um
novo arquivo de manifesto. Quando a lista estiver vazia, você pode atualizar.

### Se uma execução parar depois de uma atualização {#stopped-after-upgrade}

A execução continua aberta, e você encontra o erro no log do worker e no
[Waterline](./monitoring.md#built-in-waterline). O worker compara cada etapa com o
histórico, então ele para em vez de seguir outro caminho. Volte para a versão do SDK que
você usava antes, e a execução continua de onde estava. Isso funciona enquanto o Server
aceitar essa versão.

## Kubernetes {#helm-chart-for-kubernetes}

Você precisa de um banco de dados fora do chart e de dois Secrets: um com
`DB_USERNAME` e `DB_PASSWORD`, outro com os [tokens](#security).

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

O [README do
chart](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow)
tem um `my-values.yaml` completo. É bom saber:

- O chart %%artifact.helmChartVersion%% instala o Server
  %%artifact.helmChartAppVersion%%. Cada um tem seu próprio número de versão.
- Por padrão, roda um único Server. Para ter mais, o chart pede um volume que
  vários pods possam usar, `ReadWriteMany`.
- Antes de uma atualização, leia as [notas de
  atualização](%%artifact.helmChartUpgradeUrl%%) de todas as versões
  intermediárias do chart. Quando o esquema mudar, reduza o Server a zero, faça
  um backup e atualize com `native.schemaUpgrade.enabled=true`.

### Seus workers no Kubernetes {#sdk-workers-on-kubernetes}

Um worker é um Deployment comum com a sua própria imagem. Crie primeiro o
Secret:

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: orders-worker
  namespace: durable-workflow
spec:
  replicas: 2
  selector:
    matchLabels:
      app: orders-worker
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  template:
    metadata:
      labels:
        app: orders-worker
    spec:
      automountServiceAccountToken: false
      terminationGracePeriodSeconds: 75
      containers:
        - name: worker
          image: registry.example.com/acme/orders-worker:release-id
          env:
            - name: DURABLE_WORKFLOW_SERVER_URL
              value: http://durable-workflow-server.durable-workflow.svc.cluster.local:8080
            - name: DURABLE_WORKFLOW_NAMESPACE
              value: default
            - name: DURABLE_WORKFLOW_TASK_QUEUE
              value: orders
            - name: DURABLE_WORKFLOW_WORKER_ID
              valueFrom:
                fieldRef:
                  fieldPath: metadata.uid
            - name: DURABLE_WORKFLOW_WORKER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: orders-worker-auth
                  key: token
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
            limits:
              cpu: "1"
              memory: 512Mi
```

Go, PHP e Python leem [essas variáveis](./polyglot/sdk-environment.md) por conta
própria. Em Rust e TypeScript, seu programa as lê. Um worker não tem porta HTTP,
então também não tem verificação de saúde. Para ver se ele funciona, execute
`dw task-queue:describe orders`.

### Pare um worker sem perder trabalho {#sdk-worker-pod-shutdown}

O Docker e o Kubernetes enviam SIGTERM, esperam e depois encerram o contêiner à
força. Ao receber o sinal, o worker não pede novas tarefas e termina as que estão em
andamento, com suas atividades locais. Uma tarefa que já estava a caminho não se perde: este
worker ainda a faz, ou outro a recebe.

| SDK | O que você faz | Tempo para terminar, por padrão |
| --- | --- | --- |
| Go | Passe para `Run` um contexto de `signal.NotifyContext(ctx, syscall.SIGTERM)` | 20 segundos |
| PHP | Nada. A extensão `pcntl` precisa estar instalada | Até a atividade terminar |
| Python | Nada, `await worker.run()` cuida disso | 30 segundos |
| Rust | `worker.run_until(stop_signal())` | 25 segundos |
| TypeScript | Passe para `run({ signal })` um `AbortSignal` que dispara no SIGTERM | 25 segundos |

- **Dê ao contêiner mais tempo do que ao worker.** O Docker o encerra após 10
  segundos, e o Kubernetes após 30. Defina `stop_grace_period` no seu arquivo do
  Compose, ou `terminationGracePeriodSeconds` como no exemplo acima.
- Inicie seu programa diretamente, não por um shell, ou ele nunca recebe o
  sinal: `ENTRYPOINT ["python", "worker.py"]`.
- Uma atividade que demora mais do que esse tempo é interrompida e
  [roda de novo](./defining-workflows/activities.md#options).

### Escale os workers a zero {#sdk-workers-from-zero}

O KEDA pode iniciar workers quando chegam tarefas. Defina `DW_METRICS_TOKEN` no
Server, deixe o Prometheus ler `/metrics?namespace=default` e escale com esta
consulta:

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

Os [arquivos de
exemplo](https://github.com/durable-workflow/server/tree/main/k8s/helm/examples/autoscaling)
trazem tudo isso.

## Vários Servers {#small-clustered-deployments}

Com mais Servers, a API continua no ar quando um deles para. Isso não torna um
workflow específico mais rápido, e os
[agendamentos](./features/schedules.md#pass-size-and-bursts) também não começam
mais rápido.

| O que todos os Servers precisam ter | Senão |
| --- | --- |
| O mesmo banco de dados PostgreSQL ou MySQL. O SQLite só funciona com um Server | Eles não conseguem dividir o trabalho |
| O mesmo volume em `/app/storage` | Um não consegue ler os valores grandes que outro armazenou |
| Os mesmos tokens e a mesma `DW_SERVER_KEY` | Um token funciona em um Server e falha em outro |
| Cada um seu próprio `DW_SERVER_ID`, por padrão o nome do host | Você não vê qual deles respondeu |
| Um balanceador de carga que consulta `GET /api/ready` | Requisições chegam a um Server que perdeu o banco de dados |
| Quatro [conexões com o banco de dados](#sql-connection-budgets) cada um | Alguns não conseguem se conectar |

O balanceador de carga pode enviar cada requisição a qualquer Server. Crie o
esquema antes de iniciar o primeiro: execute a imagem uma vez com o comando
`schema-bootstrap`.

**Verifique o volume,** porque `dw storage:test` testa apenas o Server que
responde:

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

Estes limites valem para cada Server, então o total cresce com o número deles:
`DW_WORKER_LONG_POLL_MAX_CONCURRENT`, `DW_QUERY_TASK_POLL_MAX_CONCURRENT` e
`DW_AUTH_FAILURE_LIMIT`. Defina `DW_TRUSTED_PROXIES` com o seu balanceador de
carga, ou todos os clientes dividem um único contador de falhas de login.

Testamos isso com dois e três Servers. Durante um failover do próprio banco de
dados, `/api/ready` falha e os clientes recebem erros até ele voltar. **Não
publicamos um teste completo de failover,** então ensaie o seu antes de depender
dele. Uma instalação não pode rodar em várias regiões ao mesmo tempo. O
[Suporte](./support.md) pode ajudar com planos que vão além disso.

## Limites de tempo dos proxies {#worker-long-poll-timeout-budgets}

Quando não há nada a fazer, o pedido de trabalho de um worker fica aberto por
até 60 segundos. Se um proxy, balanceador de carga ou firewall o fecha antes
disso, aparecem erros 502 e 504 no log do worker, e as tarefas começam mais
tarde.

**Permita pelo menos 75 segundos sem dados** em cada ponto do caminho. No Nginx:

```nginx
proxy_read_timeout 75s;
```

## Conexões com o banco de dados {#sql-connection-budgets}

Cada Server abre no máximo quatro. Enquanto você substitui os Servers um após o
outro, há um a mais rodando. Backups e outras ferramentas também precisam de
algumas. Workers e clientes não se conectam ao banco de dados.

Entre o Server e o PostgreSQL, um pooler de conexões como o PgBouncer pode
quebrar transações e prepared statements. Conecte diretamente, ou teste antes o
seu pooler e o modo dele.

## Verificações de saúde {#readiness-contract}

| Endereço | Use para |
| --- | --- |
| `GET /api/ready` | Balanceadores de carga, e para esperar por um Server novo. Responde 200 quando o banco de dados pode ser lido e o esquema dele é o certo |
| `GET /api/health` | Uma olhada rápida. Falha quando o banco de dados está fora do ar, então não reinicie o Server por causa disso |

Nenhum dos dois precisa de token. Para métricas e alertas, consulte
[Monitoramento](./monitoring.md).
