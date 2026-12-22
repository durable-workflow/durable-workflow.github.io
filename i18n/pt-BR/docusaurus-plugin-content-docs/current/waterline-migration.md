---
sidebar_position: 14
title: Como migrar para o Waterline integrado ao Server
description: Migre da imagem de serviço obsoleta do Waterline para a interface de operação integrada ao Server, com cada configuração WATERLINE_* mapeada para sua substituta.
tags:
  - Waterline
  - operations
  - migration
keywords:
  - migração do Waterline
  - obsolescência da imagem de serviço do Waterline
  - DW_WATERLINE_ENABLED
  - interface de operação integrada
  - configurações WATERLINE_
---

# Como migrar para o Waterline integrado ao Server {#moving-to-the-servers-built-in-waterline}

A partir do Server 3.52.1, o Server serve o Waterline, a interface de
operação, na própria porta. Você não precisa mais executar um contêiner
Waterline separado ao lado do Server. Este guia migra uma implantação da imagem
de serviço do Waterline para a interface integrada.

| Distribuição | Situação | Suporte |
| --- | --- | --- |
| Waterline integrado ao Server (3.52.1 e posteriores) | Atual | Suportado com cada release do Server. |
| Imagem de serviço `durableworkflow/waterline` (última release 2.25.12) | **Obsoleta** a partir do Server 3.52.1. Anunciado em 2026-12-11. | Correções de segurança até **2027-06-30**. Sem suporte depois dessa data. |
| Pacote Composer `durable-workflow/waterline` 2.x (Laravel embutido) | Congelado | Suportado. As correções de segurança continuam. Sem novos recursos, e nada é removido para os usuários existentes. |

Somente a imagem de serviço está obsoleta. Se você instala o pacote Composer
em uma aplicação Laravel, nada neste guia é obrigatório: o pacote continua
funcionando como hoje. Isso também vale para o adaptador de serviço do pacote
hospedado no Laravel (`WATERLINE_BACKEND=service` dentro da sua própria
aplicação Laravel), que você pode migrar para a interface integrada da mesma
forma quando estiver pronto.

A obsolescência dá aos usuários existentes seis meses, até 2027-06-30, para
migrar. Você pode executar a imagem e a interface integrada lado a lado durante
a migração, porque a imagem acessa o Server somente pela API pública dele.

Até concluir a migração, execute a imagem 2.16.0 ou posterior. A 2.14.0 e a
2.15.0 contêm uma versão do Symfony com vulnerabilidades conhecidas
(CVE-2026-118514 e CVE-2026-118516).

## O que muda {#what-changes}

- **Um único processo.** A interface é compilada no binário do Server. Não há
  contêiner Waterline, banco de dados, volume `/data`, `APP_KEY` nem salto pelo
  SDK PHP. Embutir a interface acrescenta cerca de 283 KiB ao binário do Server.
- **Desativado por padrão.** Uma única configuração o ativa:
  `DW_WATERLINE_ENABLED=true`. Ele é servido em `/waterline`, a menos que você
  defina `DW_WATERLINE_PATH`.
- **Login pessoal.** Cada pessoa entra com o próprio token do Server. O Server
  o troca por um cookie de sessão `HttpOnly` e nunca armazena o token. Não há
  token compartilhado da implantação nem acesso anônimo.
- **Papéis definidos pelo Server.** Um token `viewer` lê todas as páginas e
  executa consultas de workflow. Um token `operator` ou `admin` também pode
  enviar sinais, enviar atualizações, cancelar, terminar, reparar, reenviar,
  arquivar e alterar agendamentos. A interface oculta os controles que a sessão
  não pode usar, e o Server verifica cada requisição.
- **Namespaces na interface.** Você escolhe o namespace na interface, em vez de
  fixar um com `WATERLINE_NAMESPACE`.
- **Visualizações salvas e preferências locais do navegador.** Elas ficam no
  armazenamento local do navegador e nunca guardam um token. As visualizações
  salvas no banco de dados da imagem não são transferidas; agora uma
  visualização é a URL da lista, então compartilhe o link.
- **Paginação por cursor.** As listas de execuções e de agendamentos avançam e
  voltam com Próxima e Anterior. As páginas numeradas da imagem, seu limite de
  100 páginas e a recusa `504 page_replay_budget_exceeded` deixaram de existir.
  Uma lista pode mostrar uma contagem limitada de correspondências de até
  10.000 execuções.
- **Somente em inglês.** A interface integrada não tem outros idiomas.
- **Autossuficiente.** Ela não carrega nada de uma CDN nem de qualquer outro
  host, portanto funciona em uma rede isolada, e não envia telemetria. Toda
  resposta sob o caminho traz uma Content-Security-Policy estrita.
- **Mesmas páginas, mesmos favoritos.** Painel, workers e filas, agendamentos,
  serviços, uso de versões, as listas de execuções e os detalhes da execução
  mantêm seus caminhos sob o caminho base, por exemplo
  `/waterline/flows/instances/{id}`.

## Migre uma implantação {#move-a-deployment}

1. **Atualize o Server para a 3.52.1 ou posterior.** A 3.52.1 adiciona a
   tabela `dw_waterline_sessions`, então execute antes o `schema-upgrade` da
   nova imagem, como descrevem as notas de release.
2. **Ative a interface.** Adicione `DW_WATERLINE_ENABLED=true` ao ambiente do
   Server. Defina `DW_WATERLINE_PATH` somente para servi-la em outro lugar além
   de `/waterline`. Leve o selo de ambiente com `DW_WATERLINE_ENV_NAME` e
   `DW_WATERLINE_ENV_COLOR`.
3. **Entregue tokens às pessoas.** Use `DW_VIEWER_TOKEN` onde a imagem rodava
   com `WATERLINE_ACCESS_MODE=read_only`. Operadores entram com
   `DW_OPERATOR_TOKEN` ou `DW_ADMIN_TOKEN`. Para dar a cada pessoa a própria
   credencial, habilite as credenciais de runtime e emita uma por pessoa com o
   papel `viewer` ou `operator`.
4. **Encaminhe o navegador ao Server.** Aponte o nome de host que as pessoas
   usavam para a imagem para o Server, de preferência em uma origem própria.
   Consulte [proxies reversos e o caminho base](#reverse-proxy-and-base-path).
5. **Entre e verifique as páginas** das quais você depende, em cada namespace
   que você usa.
6. **Recrie as visualizações salvas** abrindo cada lista filtrada e
   adicionando-a aos favoritos ou salvando-a no navegador.
7. **Remova a imagem.** Pare o contêiner do Waterline, exclua seu volume
   `/data` ou banco de dados e remova todas as configurações `WATERLINE_*`.
   Remova também qualquer nome `DW_WATERLINE_DB_*` ou `DW_WV_WATERLINE_DB_*` do
   ambiente do Server: o Server não os lê, emite avisos sobre eles como nomes
   `DW_*` desconhecidos e se recusa a iniciar com eles quando
   `DW_ENV_AUDIT_STRICT=1`.

## Docker Compose {#docker-compose}

Antes, com a
[definição de serviço Compose](https://github.com/durable-workflow/waterline/blob/main/deploy/docker-compose.service.yml)
da imagem:

```yaml
services:
  waterline:
    image: durableworkflow/waterline:2.25.12
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    environment:
      APP_URL: https://waterline.example.com
      WATERLINE_SERVER_ENDPOINT: https://workflow.example.com
      WATERLINE_SERVER_TOKEN: ${DURABLE_WORKFLOW_SERVER_TOKEN}
      WATERLINE_NAMESPACE: orders
      WATERLINE_ACCESS_MODE: read_only
      WATERLINE_ALLOW_UNAUTHENTICATED: "true"
      WATERLINE_ENV_NAME: production
      WATERLINE_ENV_COLOR: "#dc3545"
      DB_CONNECTION: sqlite
      DB_DATABASE: /data/waterline.sqlite
    volumes:
      - waterline-data:/data

volumes:
  waterline-data:
```

Depois, o serviço `waterline` e seu volume deixam de existir, e o serviço do
Server ganha estas configurações:

```yaml
services:
  server:
    image: durableworkflow/server:3.52.1
    environment:
      # ...the Server's existing settings...
      DW_WATERLINE_ENABLED: "true"
      DW_WATERLINE_ENV_NAME: production
      DW_WATERLINE_ENV_COLOR: red
      DW_VIEWER_TOKEN: ${DW_VIEWER_TOKEN}
      DW_OPERATOR_TOKEN: ${DW_OPERATOR_TOKEN}
```

Abra `https://<server>/waterline/` e entre com um desses tokens. Quando você
testar em uma máquina de desenvolvimento por `http://` simples, defina também
`DW_WATERLINE_COOKIE_SECURE: "false"`; mantenha `true` atrás de HTTPS.

## Kubernetes {#kubernetes}

Antes, um Deployment da imagem com Service e armazenamento próprios:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: waterline
spec:
  replicas: 1
  selector:
    matchLabels:
      app: waterline
  template:
    metadata:
      labels:
        app: waterline
    spec:
      containers:
        - name: waterline
          image: durableworkflow/waterline:2.25.12
          ports:
            - containerPort: 8080
          env:
            - name: WATERLINE_SERVER_ENDPOINT
              value: http://durable-workflow-server:8080
            - name: WATERLINE_SERVER_TOKEN
              valueFrom:
                secretKeyRef:
                  name: waterline
                  key: server-token
            - name: WATERLINE_NAMESPACE
              value: orders
            - name: WATERLINE_ACCESS_MODE
              value: read_only
          volumeMounts:
            - name: data
              mountPath: /data
      volumes:
        - name: data
          persistentVolumeClaim:
            claimName: waterline-data
```

Depois, exclua esse Deployment, seu Service, seu PersistentVolumeClaim e seu
Secret, e adicione as configurações ao Server.

Com o chart Helm do Server, use uma release do chart que execute o Server
3.52.1 ou posterior. O chart não precisa de valores próprios para o Waterline:
`config.extraEnv` chega a todos os pods do Server pelo ConfigMap compartilhado,
e `auth.extra` adiciona entradas ao Secret do chart. Com
`auth.existingSecret`, adicione uma chave `DW_VIEWER_TOKEN` ao seu próprio
Secret.

```yaml
config:
  extraEnv:
    DW_WATERLINE_ENABLED: "true"
    DW_WATERLINE_ENV_NAME: production
    DW_WATERLINE_ENV_COLOR: red
auth:
  extra:
    DW_VIEWER_TOKEN: replace-with-a-long-random-token
server:
  ingress:
    enabled: true
    hosts:
      # Keep your existing API host entries next to this one.
      - host: waterline.example.com
        paths:
          - path: /waterline
            pathType: Prefix
    tls:
      - secretName: waterline-tls
        hosts:
          - waterline.example.com
```

Sem o chart, adicione as mesmas variáveis ao `env` do contêiner do Server ou
ao ConfigMap e ao Secret que ele lê:

```yaml
env:
  - name: DW_WATERLINE_ENABLED
    value: "true"
  - name: DW_VIEWER_TOKEN
    valueFrom:
      secretKeyRef:
        name: durable-workflow
        key: DW_VIEWER_TOKEN
```

As sessões ficam no banco de dados do Server, então qualquer réplica aceita
uma sessão criada por outra réplica. As verificações de liveness e readiness
continuam em `/api/health` e `/api/ready` do Server; a rota `/up` da imagem
deixou de existir.

## Proxy reverso e caminho base {#reverse-proxy-and-base-path}

- **Formato do caminho.** `DW_WATERLINE_PATH` é um caminho absoluto com barra
  inicial e sem barra final, como `/waterline` ou `/ops/waterline`. O
  `WATERLINE_PATH` da imagem não tinha barra inicial (`waterline`). O caminho
  não pode ficar sob `/api` nem `/metrics`.
- **Não remova o prefixo.** O Server grava o caminho na página, nas URLs dos
  recursos e no `Path` do cookie. Para servir o Waterline em
  `https://ops.example.com/ops/waterline/`, defina
  `DW_WATERLINE_PATH=/ops/waterline` e encaminhe esse caminho sem alterações:

  ```nginx
  location /ops/waterline/ {
      proxy_pass http://durable-workflow-server:8080;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-Proto $scheme;
  }
  ```

  Com Traefik, roteie `PathPrefix(/ops/waterline)` sem um middleware de
  remoção de prefixo.
- **Um nome de host próprio.** `WATERLINE_DOMAIN` deixou de existir. Dê à
  interface um nome de host próprio com uma regra de proxy ou de ingress que
  envie esse host ao Server. Prefira uma origem dedicada (esquema, host e porta)
  para o Waterline, sem compartilhá-la com outras aplicações web: qualquer
  página na mesma origem pode usar o cookie de sessão do navegador.
- **TLS no proxy.** O Server não termina TLS. Mantenha
  `DW_WATERLINE_COOKIE_SECURE=true` (o padrão) atrás de um proxy HTTPS.
- **Somente o caminho da interface.** A interface chama apenas
  `{path}/session` e `{path}/api/*`. O proxy não precisa expor a `/api` do
  Server aos navegadores para ela.
- **Mantenha a política.** Um proxy pode adicionar cabeçalhos como
  `Strict-Transport-Security`, mas não deve afrouxar a
  Content-Security-Policy que o Server envia.

A [referência do Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#operator-ui-waterline)
descreve tudo o que é servido sob o caminho.

## Login e papéis {#sign-in-and-roles}

A imagem chamava o Server com um único `WATERLINE_SERVER_TOKEN` compartilhado e
controlava ela mesma as gravações com `WATERLINE_ACCESS_MODE`. A interface
integrada abandona os dois:

- Cada pessoa cola um token do Server na página de login: um token `viewer`,
  `operator` ou `admin`, uma credencial de runtime com um desses papéis ou
  `DW_AUTH_TOKEN`. Credenciais de worker e de métricas não podem entrar.
- O Server troca o token por um cookie de sessão
  (`__Secure-dw_waterline_session`, `HttpOnly`, `SameSite=Strict`). Ele
  armazena apenas um hash do ID da sessão em `dw_waterline_sessions`. O
  navegador nunca guarda o token.
- "Read only for this session" na página de login entra como viewer, qualquer
  que seja o papel do token, como fazia `WATERLINE_ACCESS_MODE=read_only`.
- Um viewer pode executar consultas de workflow, como permitia o modo somente
  leitura da imagem.
- Uma sessão termina após `DW_WATERLINE_SESSION_TTL_SECONDS` (padrão de 8
  horas), após `DW_WATERLINE_SESSION_IDLE_SECONDS` sem uso (padrão de 30
  minutos), ao sair ou quando a credencial usada para entrar muda. Trocar
  `DW_OPERATOR_TOKEN` ou revogar uma credencial de runtime encerra as sessões
  dela na próxima requisição.
- Uma credencial de runtime vinculada a um tenant vê apenas o próprio
  namespace. Use uma para restringir pessoas a um namespace, como fazia
  `WATERLINE_NAMESPACE`. Essa credencial não vê as páginas de painel e de
  saúde, que leem rotas de sistema de todo o Server; elas exigem um token de
  papel estático, como `DW_VIEWER_TOKEN`.
- Requisições que alteram algo exigem o token CSRF da sessão, que a interface
  envia. Requisições entre sites são recusadas.

`WATERLINE_ALLOW_UNAUTHENTICATED` não tem substituto. Se um proxy com
autenticação protegia a imagem, mantenha-o também na frente do Server; as
pessoas ainda entram com um token do Server atrás dele.

## Configurações {#settings}

A imagem de serviço, seu arquivo Compose e a configuração do pacote dentro dela
leem 44 configurações `WATERLINE_*`. Quatro têm substituta no Server. As outras
40 deixaram de existir, a maioria porque o processo, o banco de dados ou o modo
embutido que elas configuravam não existe mais.

| Configuração | Substituta | Motivo |
| --- | --- | --- |
| `WATERLINE_PATH` | `DW_WATERLINE_PATH` (padrão `/waterline`) | Mesma finalidade. Acrescente a barra inicial. Também exige `DW_WATERLINE_ENABLED=true`. |
| `WATERLINE_ENV_NAME` | `DW_WATERLINE_ENV_NAME` | Mesmo selo, com no máximo 64 caracteres. O nome antigo ainda é lido, com um aviso, quando o novo não está definido. |
| `WATERLINE_ENV_COLOR` | `DW_WATERLINE_ENV_COLOR` | Aceita um nome de cor, não um valor hexadecimal; consulte [cores do selo de ambiente](#environment-badge-colors). O nome antigo ainda é lido, com um aviso. |
| `WATERLINE_WORKER_STALE_AFTER_SECONDS` | `DW_WORKER_STALE_AFTER_SECONDS` | O Server decide quando um worker está inativo. A imagem já ignorava esta configuração no modo de serviço. |
| `WATERLINE_BACKEND` | Removida | O próprio Server serve a interface; não há adaptador de backend a escolher. |
| `WATERLINE_SERVER_ENDPOINT` | Removida | A interface é servida pelo Server que ela lê, na mesma origem. |
| `WATERLINE_SERVER_TOKEN` | Removida | Não há token compartilhado. Cada pessoa entra com o próprio `DW_VIEWER_TOKEN`, `DW_OPERATOR_TOKEN`, `DW_ADMIN_TOKEN` ou credencial de runtime. |
| `WATERLINE_NAMESPACE` | Removida | Escolhido na interface para cada sessão. Uma credencial de runtime vinculada a um tenant fixa um namespace. |
| `WATERLINE_ACCESS_MODE` | Removida | O papel do token decide. Use um token `viewer`, ou "Read only for this session", para `read_only`; um token `operator` ou `admin` para `operator`. |
| `WATERLINE_ALLOW_UNAUTHENTICATED` | Removida | Não há acesso anônimo. |
| `WATERLINE_READ_ONLY` | Removida | Configuração do host embutido. Use um token `viewer`. |
| `WATERLINE_DOMAIN` | Removida | A interface é servida no host do Server. Use um proxy para um nome de host separado. |
| `WATERLINE_LOCALE` | Removida | A interface integrada está disponível somente em inglês. |
| `WATERLINE_SERVER_REQUEST_TIMEOUT` | Removida | Não há salto de PHP para o Server. |
| `WATERLINE_BROWSER_REQUEST_TIMEOUT` | Removida | A interface usa um orçamento fixo por requisição. A espera de uma atualização usa o próprio `wait_timeout_seconds` mais uma margem. |
| `WATERLINE_MIGRATION_TIMEOUT_SECONDS` | Removida | Não há banco de dados do Waterline para migrar. As sessões usam o banco de dados do Server e o `schema-upgrade` dele. |
| `WATERLINE_RUNTIME_ENVIRONMENT_OVERRIDES` | Removida | Comportamento do cache de configuração do Laravel. |
| `WATERLINE_ENGINE_SOURCE` | Removida | Escolha embutida entre as tabelas do Workflow 1 e 2. Importe o histórico do Workflow 1 para o Server com `POST /api/workflows/import/waterline-v1`. |
| `WATERLINE_HYBRID_MIGRATION_VIEW` | Removida | Lista embutida que combinava Workflow 1 e 2. |
| `WATERLINE_WORKFLOW_SORT_COLUMN` | Removida | Ordem da lista embutida do Workflow 1. O Server ordena as execuções pelo horário de início e depois pelo ID. |
| `WATERLINE_HEALTH_TASK_DISPATCH_MODE` | Removida | Prontidão da fila Laravel embutida. |
| `WATERLINE_SOURCE_CONTEXT` | Removida | Trechos de código-fonte de exceções no modo embutido, que foram descartados. |
| `WATERLINE_SAVED_VIEWS_ENABLED` | Removida | As visualizações salvas estão sempre disponíveis e ficam no navegador. |
| `WATERLINE_SAVED_VIEW_SCOPE` | Removida | As visualizações salvas são por navegador. |
| `WATERLINE_PREFERENCES_SCOPE` | Removida | As preferências são por navegador. |
| `WATERLINE_RUN_DIAGNOSTICS_ACTIVITY_FAILURE_REPEAT_THRESHOLD` | Removida | Fixado em 3 repetições na interface. |
| `WATERLINE_RUN_DIAGNOSTICS_WORKFLOW_TASK_FAILURE_ATTEMPT_THRESHOLD` | Removida | Fixado em 3 tentativas na interface. |
| `WATERLINE_RUN_DIAGNOSTICS_HISTORY_BUDGET_WARNING_RATIO` | Removida | O Server informa a pressão sobre o orçamento do histórico. Seus limites seguem `DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD` e `DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`. |
| `WATERLINE_RUN_DIAGNOSTICS_CONDITION_WAIT_SLA_SECONDS` | Removida | Fixado em 300 segundos na interface. |
| `WATERLINE_CAPACITY_EVIDENCE_TENANT` | Removida | O endpoint de evidências de capacidade foi descartado. |
| `WATERLINE_CAPACITY_PLAN_VERSION` | Removida | O endpoint de evidências de capacidade foi descartado. |
| `WATERLINE_WORKFLOW_STORAGE_CONNECTION` | Removida | Conexão embutida com o banco de dados de workflows. O Server usa as próprias configurações de banco de dados. |
| `WATERLINE_WORKFLOW_DB_CONNECTION`, `WATERLINE_WORKFLOW_DB_DRIVER`, `WATERLINE_WORKFLOW_DB_HOST`, `WATERLINE_WORKFLOW_DB_PORT`, `WATERLINE_WORKFLOW_DB_DATABASE`, `WATERLINE_WORKFLOW_DB_USERNAME`, `WATERLINE_WORKFLOW_DB_PASSWORD`, `WATERLINE_WORKFLOW_DB_SOCKET` (8 configurações) | Removidas | Conexão embutida com o banco de dados de workflows, como acima. Os aliases `DW_WATERLINE_DB_*` e `DW_WV_WATERLINE_DB_*` também deixaram de existir; remova-os do ambiente do Server. |
| `WATERLINE_IMAGE`, `WATERLINE_PORT`, `WATERLINE_APP_URL` | Removidas | Entradas do arquivo Compose da imagem. A interface vem com a imagem e a porta do Server. |
| `WATERLINE_VERSION` | Removida | Argumento de build da imagem. A versão do Server identifica a interface. |

As outras entradas da imagem também deixaram de existir:

- `APP_URL`, `APP_KEY` e as demais configurações do Laravel (`APP_*`,
  `CACHE_*`, `LOG_*`, `SESSION_*`).
- `DATABASE_URL`, `DB_CONNECTION` e `DB_*` do banco de dados próprio do
  Waterline, e o volume `/data`. Não os confunda com as configurações `DB_*`
  do próprio Server, que permanecem.
- `PORT`. A interface escuta na porta do Server.
- `DURABLE_WORKFLOW_SERVER_ENDPOINT`, `DURABLE_WORKFLOW_SERVER_TOKEN` e
  `DURABLE_WORKFLOW_NAMESPACE` do arquivo Compose.
- Chaves de configuração sem variável de ambiente: `middleware`,
  `api_middleware`, `authorization.gates.*`, `observability.workflow_types`,
  `source_context.additional_roots` e `capacity_evidence.*`.

Novas configurações do Server sem equivalente na imagem:

| Configuração | Padrão | Significado |
| --- | --- | --- |
| `DW_WATERLINE_ENABLED` | `false` | Serve a interface. |
| `DW_WATERLINE_COOKIE_SECURE` | `true` | Marca o cookie de sessão como `Secure`. Defina `false` somente para HTTP simples em uma máquina de desenvolvimento. |
| `DW_WATERLINE_SESSION_TTL_SECONDS` | `28800` | Tempo de vida absoluto de uma sessão, de 300 a 86400 segundos. |
| `DW_WATERLINE_SESSION_IDLE_SECONDS` | `1800` | Por quanto tempo uma sessão pode ficar sem uso, de 60 segundos até o tempo de vida. |
| `DW_VIEWER_TOKEN` | não definido | Um token somente leitura para quem apenas consulta. Ele deve ser diferente de todos os outros tokens. |

### Cores do selo de ambiente {#environment-badge-colors}

A imagem aceitava valores hexadecimais e desenhava em cinza neutro tudo o que
não reconhecia. O Server aceita apenas estes nomes e se recusa a iniciar
quando a interface está ativada e a cor é qualquer outra coisa. Isso inclui um
valor hexadecimal deixado em `WATERLINE_ENV_COLOR`, que o Server ainda lê.
Converta-o:

| Valor da imagem | Valor do Server |
| --- | --- |
| `#0d6efd` ou `#2563eb` | `blue` |
| `#198754` ou `#28a745` | `green` |
| `#6f42c1` ou `#7746ec` | `purple` |
| `#dc3545` | `red` |
| `#fd7e14` | `orange` |
| `#ffc107` | `yellow` |
| Qualquer outro valor | `neutral` (o padrão) |

Uma cor também exige um nome: o Server recusa `DW_WATERLINE_ENV_COLOR` sem
`DW_WATERLINE_ENV_NAME`.

## O que foi descartado {#what-was-dropped}

Estes recursos da imagem não estão na interface integrada:

| Recurso | Motivo |
| --- | --- |
| Idiomas da interface além do inglês | A interface integrada está disponível somente em inglês. |
| Trechos de código-fonte de exceções | Eles liam o código-fonte PHP do host Laravel embutido. O Server não tem código-fonte da aplicação. |
| Exceções e logs serializados em PHP do Workflow 1 | Somente tabelas embutidas do Workflow 1. A imagem sempre os mostrava vazios. |
| Contexto de aplicação e links de entidades por tipo de workflow | Configurados apenas na configuração PHP do host, sem variável de ambiente. Os atributos de busca continuam visíveis na página da execução. |
| Grupos nomeados de classificação de workflows | Vinham da configuração PHP do host. Filtre pelo tipo exato de workflow. |
| Filtros embutidos de "labels" e "indexed metadata" | Somente no modo embutido. Filtre com atributos de busca na linguagem de consulta do Server. |
| Painel de recusas por escopo de namespace | Só fazia sentido para uma lista de namespaces permitidos por aplicação no modo embutido. O Server recusa um namespace errado em cada requisição. |
| Visão de todo o cluster entre namespaces | As leituras do Server são por namespace. Troque de namespace na interface. |
| Endpoint de evidências de capacidade do namespace | Nenhuma página o usava. O Server continua publicando as evidências em `GET /api/system/operator-metrics`. |
| Banners de backend, modo de manutenção e recursos desatualizados | Há um único backend e nenhum token da implantação, o modo de manutenção do Laravel não se aplica e os recursos estão embutidos no binário. Em vez disso, o papel da sessão é exibido. |
| Visualizações salvas e preferências no servidor | Não há banco de dados do Waterline. Elas ficam no navegador. |
| A API JSON própria do Waterline (`/waterline/api/*`) | Consulte [scripts e consumidores da API](#scripts-and-api-consumers). |
| Gravação de entrada de sinal criptografada | A imagem criptografava a entrada com o SDK PHP. O navegador mostra payloads protegidos como protegidos, mas não consegue gravar entrada criptografada. |

Até que uma versão futura do Server adicione prévias em JSON, a página da
execução e o catálogo de serviços não conseguem mostrar o resultado de uma
atividade ou de uma chamada de serviço armazenado como payload codificado.
Eles informam isso em vez de mostrar o valor.

## Scripts e consumidores da API {#scripts-and-api-consumers}

A API JSON própria da imagem em `/waterline/api/*` não faz parte da interface
integrada. No Server, `{path}/api/*` é a própria API do
Server, autenticada pela sessão do navegador e protegida pelo token CSRF. Ela
responde com os formatos de resposta do Server, não com os do Waterline. Ela
recusa um cabeçalho `Authorization`.

Em vez disso, aponte scripts, painéis e agentes para a `/api/*` do Server com
um token bearer. A página
[Waterline e a API do Server](./waterline-operator-api.md) lista a rota por trás de cada página e ação. As sondas de saúde passam do `/up` da imagem para `/api/health` e `/api/ready` do Server.

## Guias relacionados {#related-guides}

- [Monitoramento](./monitoring.md) descreve as visualizações do Waterline e a
  interface integrada.
- [Server](./polyglot/server.md) explica como executar o Server.
- [Compatibilidade](./compatibility.md) lista as releases suportadas do
  Waterline.
