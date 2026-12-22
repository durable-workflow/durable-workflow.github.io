---
sidebar_position: 13
title: Implantações sob sua administração
description: Escolha um caminho suportado de implantação do Durable Workflow sob sua administração e o artefato inicial.
---

# Implantações sob sua administração {#self-hosting-deployments}

As execuções existentes ficam na origem enquanto novos inícios mudam.

O Durable Workflow suporta várias topologias sob sua administração. Escolha
o menor caminho que corresponda ao ambiente que você opera e mantenha explícito
o contrato de imagem, banco de dados, cache, autenticação, prontidão e atualização.

Este guia abrange a distribuição do servidor independente. Para migrar uma
aplicação que executa a biblioteca Laravel embutida para o Server, siga
[Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/). Ele não promete replicação entre regiões, failover
regional automático nem retorno à região original.

O Server 3.52.1 e versões posteriores incluem o Waterline, a interface de
operação. Ele vem desativado por padrão; defina `DW_WATERLINE_ENABLED=true` no
Server para servi-lo em `/waterline`. Consulte
[Waterline integrado ao Server](/docs/monitoring/#built-in-waterline).
A imagem de serviço separada `durableworkflow/waterline` está obsoleta e recebe
correções de segurança até 2027-06-30; saia dela com o
[guia de migração](/docs/waterline-migration/).

O Server atual é o Server nativo 3.x (`%%artifact.serverDockerHubImage%%`).
Ele executa como um único processo por nó: cria e verifica o próprio schema do
banco de dados na inicialização e ele mesmo dispara temporizadores e
agendamentos e executa suas rotinas de manutenção, portanto não há job de
bootstrap, worker de fila, agendador nem Redis. O PHP Server 2.x está congelado
na versão 2.11.8 e não receberá novas releases.

:::note Instalações existentes do PHP Server 2.x

O PHP Server 2.11.8 foi aposentado e continua sem correção para os avisos Laravel de novembro. Este guia cobre apenas o Server nativo; ele não documenta mais a instalação nem a operação do stack PHP 2.x. Até que uma implantação PHP fixada tenha migrado, siga as [condições de exposição e ações de ingress/links assinados](./polyglot/server.md#retired-php-server-security).

Instalações PHP 2.x existentes podem migrar para o Server nativo com `upgrade-takeover` seguindo o [runbook de takeover nativo](%%artifact.serverTakeoverRunbookUrl%%). O takeover é qualificado na imagem publicada 3.0.4 (arm64) para bancos gravados pelo PHP 2.11.8 em SQLite, MySQL 8.0 e PostgreSQL 17. MariaDB, amd64 e bancos de outras releases PHP (layouts de esquema 2.8.0–2.11.8) têm apenas cobertura de CI com builds a partir do código-fonte. O takeover é unidirecional, exige um backup antes e requer que o PHP esteja parado. Ele recusa bancos e estados que não consegue assumir; as [tabelas de recusas](%%artifact.serverTakeoverRunbookUrl%%#refusals) do runbook listam cada caso. Ensaie primeiro em uma cópia restaurada do seu backup. Não há rollback para PHP depois do takeover, e está previsto que ele seja descontinuado na linha 3.1.x. No Kubernetes, uma release Helm que ainda executa PHP migra para o Server nativo no chart 5.x antes de atualizar para o chart 6; consulte [Chart Helm para Kubernetes](#helm-chart-for-kubernetes).

:::

## Matriz de suporte de implantação {#deployment-support-matrix}

| Caminho | Ponto de partida | Suportado para | O que este caminho não promete | Quando começa o suporte comercial |
| --- | --- | --- | --- | --- |
| Desenvolvimento local e ambientes internos fora de produção | [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) com `%%artifact.serverImageEnv%%` | Uma máquina de desenvolvimento, demonstrações em LAN, homologação compartilhada, testes de integração de SDKs e workers | Produção exposta à internet, garantias de backup durável, rotação rigorosa de segredos, failover entre nós | Você quer ajuda para transformar um ambiente de desenvolvimento funcional em um manual de operação de produção |
| Produção em nó único | [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%) com arquivo de ambiente de produção, volumes MySQL e de armazenamento do Server, um token compartilhado forte mais tokens com escopo por papel, backups, TLS por proxy reverso e tags ou digests de imagem fixados | Uma VM, VPS ou host Docker interno com estado persistente de workflows e um modelo operacional simples | Alta disponibilidade do host, failover automático de banco de dados, recuperação entre regiões, mudanças importantes de topologia sem indisponibilidade | A implantação atende tráfego de produção e você quer revisão dos procedimentos de backup, restauração, autenticação, TLS, atualização ou reversão |
| Implantação em cluster pequeno | Duas ou três réplicas nativas de `%%artifact.serverDockerHubImage%%` atrás de um balanceador sem estado, como no [contrato de cluster pequeno](https://github.com/durable-workflow/server/blob/main/docs/small-cluster-validation.md), com um banco MySQL ou PostgreSQL externo compartilhado, um volume compartilhado para os objetos de payload externos do Server e workers escalados de forma independente | Capacidade horizontal de API e workers quando um nó não basta; substituição de réplicas uma a uma dentro de uma linha minor nativa segundo o [contrato de atualização gradual](/docs/rolling-upgrades) | Clusters SQLite, bancos ativo/ativo com vários escritores, atualizações graduais de esquema, failover regional auto-hospedado sem intervenção, promessas amplas de SLA de "cinco noves" ou "zero downtime" e failover de alta disponibilidade em região única por conta própria antes de passar no [controle de evidência da release](#release-evidence-status) | Você precisa de planejamento de dimensionamento, domínios de falha, rollout ou recuperação em mais de um host, ou quer afirmar o comportamento de alta disponibilidade em região única sujeito ao controle. |
| Chart Helm para Kubernetes | O [chart Helm mantido pelo Server](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow) de `oci://ghcr.io/durable-workflow/charts/durable-workflow`, com seu banco de dados MySQL ou PostgreSQL externo, ingress e gerenciamento de segredos | Um caminho repetível de instalação e atualização de produção para o Server nativo: um único Deployment do Server com serviço, verificações e recursos de política. O chart 6.0.0 removeu `runtime=php`; uma instalação PHP 2.x passa primeiro para o modo nativo com o chart 5.x | Persistência incluída, infraestrutura gerenciada pelo provedor, múltiplas regiões ativo/ativo, operadores personalizados e failover de alta disponibilidade em região única por conta própria até que seu [critério de evidência da release](#release-evidence-status) seja atendido | Você precisa de arquitetura, capacidade, recuperação específicas de provedor ou alterações fora do contrato de valores publicados do chart |
| Avaliação de múltiplas regiões ativo/passivo | Uma implantação validada em nó único ou cluster pequeno por região, replicação assíncrona do banco de dados do ativo para a reserva e um manual revisado de failover/retorno | Avaliação de arquitetura conduzida pelo suporte e ensaio específico do ambiente para recuperação regional de desastres | Um contrato comprovado para operação por conta própria, múltiplas regiões ativo/ativo, failover regional automático ou sem intervenção, replicação síncrona entre regiões (RPO=0), visibilidade ativa entre regiões ou busca federada, ou filas de tarefas fixadas por região como eixo de roteamento imposto pelo mecanismo | Antes de depender de replicação entre regiões, failover, retorno, RPO ou RTO em produção |
| Topologias com suporte | Um projeto revisado para o seu ambiente | Múltiplas regiões ativo/passivo ou ativo/ativo auto-hospedado, failover regional sem intervenção, replicação RPO=0 entre escritores, segurança e rede sob medida, SLOs privados, overlays personalizados, planejamento de migração | Operação por conta própria de copiar e colar | A própria topologia faz parte do risco do produto. |

A distribuição pública é intencionalmente otimizada para desenvolvimento local, produção em nó único e clusters pequenos. O chart Helm é o caminho para Kubernetes de equipes que já operam Kubernetes. O material de múltiplas regiões ativo/passivo é um guia de avaliação com suporte (consulte [Múltiplas regiões ativo/passivo](#activepassive-multi-region)), não um contrato por conta própria comprovado. O failover de alta disponibilidade em região única — failover do banco gerenciado, perda de um nó de API, perda de um worker e reinício de todos os nós de API dentro de uma região — continua com suporte enquanto o controle de evidência da release exata permanecer fechado (consulte [Alta disponibilidade e failover em região única](#single-region-high-availability-and-failover)). Para servidores auto-hospedados, múltiplas regiões ativo/ativo, failover regional automático e validação de Kubernetes gerenciado específica de cada provedor continuam com suporte, porque dependem das suas escolhas de banco de dados, armazenamento, rede, segurança, execução e atualização. O chart Helm publicado é um caminho de empacotamento por conta própria dentro desses mesmos limites gerenciados pelo operador. Consulte os [limites do suporte](/docs/support) para o modelo de suporte comercial.

## Entregáveis de recuperação de produção {#production-recovery-deliverables}

Chamar uma topologia de "pronta para produção" significa publicar o conjunto de
recuperação dessa topologia, além de iniciar os contêineres. Mantenha as
evidências mais recentes no mesmo manual dos comandos de implantação:

| Caminho | Conjunto mínimo de recuperação publicado |
| --- | --- |
| Produção em nó único | Agenda de backups, imagem ou digest fixado, localização do snapshot de ambiente/configuração, defasagem máxima aceitável da restauração e data/hora do último ensaio de restauração bem-sucedido com evidências de verificação. |
| Implantação em cluster pequeno | O conjunto de nó único mais o impacto esperado da perda de um nó de API, de um nó worker, do volume de payload compartilhado ou do banco compartilhado; os passos para registrar workers novamente após uma restauração; e a postura documentada de atualização gradual ou com parada total para a release atual. |
| Chart Helm para Kubernetes | O conjunto de cluster e a versão do chart, revisão de valores, digest de imagem, responsáveis por ingress e segredos específicos do cluster e o último ensaio de atualização/reversão do chart. |
| Avaliação de alta disponibilidade em região única (com suporte enquanto o controle de evidência estiver fechado) | O conjunto do cluster ou do Helm mais evidência de ensaio de failover do banco gerenciado, perda de um nó de API, perda de um worker e reinício de todos os nós de API, cada um concluído dentro da meta de recuperação publicada no [contrato de alta disponibilidade em região única](#single-region-high-availability-and-failover) sem perda de gravações confirmadas. |
| Avaliação de múltiplas regiões ativo/passivo (conduzida pelo suporte) | O conjunto por região e o projeto de replicação e isolamento de escrita do banco de dados, atraso de replicação medido, RPO/RTO sob responsabilidade do operador, manuais de promoção e retorno e evidências de ensaio específicas do ambiente. |

Se não conseguir apresentar esse conjunto quando solicitado, trate o ambiente
como homologação até que o contrato de recuperação esteja documentado e ensaiado.
Os [Limites operacionais do operador](/docs/operator-operating-envelope) definem
a ordem de restauração, a verificação e a frequência de ensaios que esses
conjuntos devem seguir.

## Postura de segurança, dados e auditoria {#security-data-and-audit-posture}

Implantações do Durable Workflow sob sua administração herdam a maioria dos
controles de segurança do ambiente que você opera. Publique estes fatos no
mesmo conjunto de release ou manual de operação que a tag da imagem, plano de
migração e evidências de recuperação:

| Área | Declaração fiel da release |
| --- | --- |
| Tratamento de dados | Argumentos, resultados, histórico, memos, atributos de busca, rótulos de visibilidade, contexto de comandos, registros de auditoria, mensagens de exceção e notas do operador podem conter dados da aplicação do cliente. [IDs de workflow](./defining-workflows/workflow-id.md#ids-are-visible-metadata), atributos de busca e rótulos são metadados visíveis ao operador, não armazenamento de segredos. IDs de workflow permanecem em texto simples e não são abrangidos por codecs de payload. |
| Criptografia | Use TLS em toda interface HTTP de produção e configure [TLS do banco de dados](./polyglot/server-config-reference.md#database-tls) em cada papel do Server, inclusive migrações. A criptografia em repouso vem do seu banco de dados, armazenamento de objetos, sistema de arquivos, fila, cache e gerenciador de segredos. O pacote Workflow e o servidor não criptografam automaticamente cada campo de payload. |
| Conformidade | O pacote de código aberto e o servidor sob sua administração fornecem controles e evidências de auditoria, não uma certificação de conformidade por si só. Alegações como SOC 2, HIPAA, PCI, ISO ou FedRAMP pertencem ao seu próprio programa. |
| Logs de auditoria | Comandos de workflow, eventos de auditoria de agendamentos, metadados de exportação de histórico e registros de chamadas de serviço fornecem evidências operacionais duráveis. Eles não são um SIEM completo, sistema DLP, registro externo imutável ou sistema de retenção legal, a menos que você adicione esses componentes. |
| Suporte | Credenciais com escopo por papel, terminação TLS, backups, ensaios de restauração e topologias restritas para operação por conta própria são documentados aqui. Identidade avançada, implantação de mTLS, redes privadas, mecanismos de política personalizados, conformidade de provedores e revisão de topologias sob medida são conduzidos pelo suporte, salvo indicação contrária na documentação pública. |

A postura de rede deve ser explícita:

- **Entrada de webhooks:** documente o endpoint público, método de autenticação,
  estratégia de replay ou idempotência, limite de tempo, limite de payload,
  configuração de cabeçalhos de proxy confiáveis e plano de rotação de segredos.
- **Tráfego de worker para backend:** use verificação TLS, credenciais de worker
  com escopo por papel, cabeçalhos de namespace, rede privada ou mTLS quando
  workers atravessarem uma rede não confiável e uma rotação que não conceda
  capacidades de operador a tokens de worker.
- **Interfaces de operador:** coloque Waterline, APIs de operador do servidor
  independente, endpoints de automação CLI e painéis administrativos personalizados
  atrás de sessões autenticadas ou credenciais de serviço com escopo por papel,
  com proteção CSRF para sessões de navegador e limites de proxy/TLS documentados.

## Imagens publicadas {#published-images}

Use imagens publicadas para implantações do servidor sob sua administração:

- Docker Hub: `%%artifact.serverDockerHubImage%%`
- GitHub Container Registry: `%%artifact.serverGhcrImage%%`
- Fixação por digest: `durableworkflow/server@sha256:...` ou
  `ghcr.io/durable-workflow/server@sha256:...`

Use tags mutáveis apenas em experimentos locais. Arquivos de ambiente de
produção devem fixar uma tag de versão ou digest específico para que as etapas
de atualização e reversão sejam auditáveis. As releases nativas são da versão
major 3; as tags móveis `3` e `latest` passam para cada nova release nativa, e
`2` permanece na última release do PHP 2.x.

## Desenvolvimento local e ambientes internos fora de produção {#local-development-and-internal-non-production}

Use a receita Compose com imagem publicada quando quiser um ambiente sem
código-fonte: o Server nativo e o MySQL. Baixe o arquivo da release selecionada
e fixe a imagem com `DW_SERVER_IMAGE`:

```bash
curl -fsSLO %%artifact.serverComposeUrl%%

export %%artifact.serverImageEnv%%
export DW_AUTH_TOKEN=dev-token

docker compose -f docker-compose.published.yml up -d --wait
```

O Compose se recusa a iniciar até que `DW_AUTH_TOKEN` seja definido. O arquivo
publica a API apenas em `127.0.0.1:8080` e não publica o MySQL. Para acesso
remoto, defina `SERVER_BIND_ADDRESS` como uma interface privada protegida.

Verifique a API, a prontidão, a descoberta do cluster e o registro de workers:

```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/api/ready
curl -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  http://localhost:8080/api/cluster/info

curl -X POST http://localhost:8080/api/worker/register \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "Content-Type: application/json" \
  -H "X-Namespace: default" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -d '{"worker_id":"compose-worker","task_queue":"compose","runtime":"python"}'
```

Esse caminho é seguro para desenvolvimento e homologação interna. Ele não é
uma fronteira de segurança de produção: o exemplo usa um token compartilhado,
senhas padrão de serviços, volumes nomeados locais e não usa TLS.

## Produção em nó único {#single-node-production}

Use o mesmo artefato Compose com a configuração de produção fora do controle
de versão:

```env
%%artifact.serverImageEnv%%
SERVER_PORT=8080
# Loopback by default. Use a protected private interface for the reverse proxy.
SERVER_BIND_ADDRESS=127.0.0.1

DB_DATABASE=durable_workflow
DB_USERNAME=workflow
DB_PASSWORD=replace-with-random-password
DB_ROOT_PASSWORD=replace-with-random-root-password

DW_AUTH_DRIVER=token
# Required. Native accepts the shared token for every role; keep it secret.
DW_AUTH_TOKEN=replace-with-random-shared-token
DW_WORKER_TOKEN=replace-with-worker-token
DW_OPERATOR_TOKEN=replace-with-operator-token
DW_ADMIN_TOKEN=replace-with-admin-token
```

O Server nativo exige `DW_AUTH_TOKEN` e se recusa a iniciar com
`DW_AUTH_BACKWARD_COMPATIBLE=false`, portanto o token compartilhado não pode
ser desativado. Trate-o como o token de administrador e entregue a workers e
aplicações os tokens mais restritos, com escopo por papel.

Inicie com esse arquivo de ambiente:

```bash
docker compose --env-file durable-workflow.prod.env \
  -f docker-compose.published.yml up -d --wait
```

Opere o host como um serviço de produção:

- Coloque TLS, roteamento público, logs de requisições e listas de IPs permitidos
  em um proxy reverso à frente do contêiner de API.
- Não exponha o MySQL publicamente.
- Use `DW_WORKER_TOKEN` para workers, `DW_OPERATOR_TOKEN` para tráfego de
  aplicações e operadores e `DW_ADMIN_TOKEN` para trabalho de namespace e administração.
- Faça backup do volume MySQL antes de toda atualização de imagem e em uma
  agenda regular; ele é a fonte de verdade do histórico durável de workflows.
  O volume `server_storage` guarda os objetos locais de payload externo do
  Server: faça backup dele junto com o MySQL, porque um ponto de recuperação
  precisa dos dois. Consulte o
  [procedimento de backup e restauração sob sua administração](https://github.com/durable-workflow/server/blob/main/docs/self-hosted-backup-and-restore.md).
- Mantenha juntos o arquivo de ambiente exato, a tag ou digest da imagem e o
  backup do banco de dados para restaurações.

Ordem de atualização:

1. Faça backup do MySQL e do `server_storage` e registre a referência da imagem atual.
2. Altere apenas `DW_SERVER_IMAGE`.
3. Baixe a nova imagem com `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml pull`.
4. Execute `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`.
5. Confirme `/api/ready`, `/api/cluster/info` e o registro de workers antes de
   mudar o tráfego externo.

O Server nativo verifica seu schema na inicialização. Releases patch dentro
de uma linha minor nativa mantêm o schema, então basta trocar a imagem. Uma
release cujas notas anunciem uma mudança de schema também exige o comando
`schema-upgrade` da imagem, executado após um backup do banco de dados com
todos os Servers parados. A referência do Server mantém os exemplos mais
recentes de comandos Compose na seção
[Imagem oficial + Compose](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#official-image--compose).

### Atualizar para Server 3.10.0 {#native-schema-upgrade-3-10}

O runtime nativo 3.10.0 exige upgrade aditivo explícito do esquema a partir de 3.9.x.

| Backend | Transição de esquema desde 3.9.x |
|---|---|
| SQLite | 13 → 14 |
| PostgreSQL | 14 → 15 |
| MariaDB | 14 → 15 |
| MySQL | 15 → 16 |

Pare todas as réplicas do Server, mantenha o banco ativo e faça backup do banco e do armazenamento de payloads externos. Selecione a imagem 3.10.0 e execute seu `schema-upgrade` uma vez antes de reiniciar todas as réplicas na mesma versão. Verifique readiness, versão informada e registro dos Workers. A inicialização não atualiza esquemas antigos automaticamente. Versões anteriores também exigem as etapas intermediárias. As [instruções publicadas de upgrade para 3.10.0](https://github.com/durable-workflow/server/releases/tag/3.10.0#upgrade-and-rollback) trazem os comandos Compose. O protocolo Worker 1.20 e o plano de controle 2 não mudam.

O resumo nullable do agendamento não é preenchido a partir de arrays legados de ações. Agendamentos existentes ficam indisponíveis até uma transição responsável registrar um resumo válido; veja a [autoridade do resumo de despacho](./polyglot/server-api-reference.md#schedule-dispatch-summary). MySQL e MariaDB retomam upgrades interrompidos; SQLite e PostgreSQL aplicam a etapa em transação. Voltar para um binário anterior exige restaurar o backup pré-upgrade de banco e armazenamento. Não execute um binário antigo no esquema novo.

### Atualizar para Server 3.9.2 {#native-schema-upgrade-3-9}

Atualizar do native 3.8.x ou anterior exige upgrade do esquema em todos os backends. Server 3.9.1 adiciona a tabela vazia `dw_command_intents`:

| Backend | Transição de esquema desde 3.8.x |
|---|---|
| SQLite | 12 → 13 |
| PostgreSQL | 13 → 14 |
| MariaDB | 13 → 14 |
| MySQL | 14 → 15 |

Pare todas as réplicas do Server, mantenha o banco ativo, faça backup do banco e do armazenamento do Server e selecione e baixe a imagem 3.9.2. Execute o `schema-upgrade` dessa imagem uma vez antes de reiniciar todas as réplicas na mesma versão. Server não atualiza um esquema existente na inicialização: recusa o antigo com `native_schema_upgrade_required`. Verifique readiness, versão e registro do Worker após reiniciar. As [instruções qualificadas da versão 3.9.2](https://github.com/durable-workflow/server/releases/tag/3.9.2#upgrade-and-rollback) fornecem comandos Compose sem checkout do código-fonte.

MySQL e MariaDB retomam upgrades interrompidos; SQLite e PostgreSQL aplicam a etapa em transação. Voltar para 3.8.x exige restaurar o backup: 3.8.0 recusa o banco atualizado com `native_schema_newer_than_binary`. A partir de 3.9.0 ou 3.9.1, nenhuma etapa extra de esquema é necessária: pare réplicas, faça backup, selecione a nova imagem, reinicie e verifique readiness, versão e registro de Workers. O esquema físico e as linhas existentes de comandos/intenções não mudam. Voltar para 3.9.1 usa o mesmo esquema, mas restaura os defeitos de chaves Unicode/metadados dos recibos e remove o reforço do proprietário das observações. De versões anteriores, `schema-upgrade` também aplica as etapas passadas, incluindo a [reconstrução JSON da 3.7](#native-schema-upgrade-3-7) quando aplicável. O protocolo Worker 1.20 e o plano de controle 2 não mudam.

### Atualizar para o Server 3.8.0 {#native-schema-upgrade-3-8}

O Server 3.8.0 precisa de uma atualização de esquema native em todos os backends. Ele adiciona uma tabela exclusiva do native, `dw_task_queue_pauses`, criada vazia:

| Backend    | Esquema |
|------------|---------|
| SQLite     | 11 → 12 |
| PostgreSQL | 12 → 13 |
| MariaDB    | 12 → 13 |
| MySQL      | 13 → 14 |

A etapa só cria a tabela; ela não reescreve nenhuma linha e leva segundos. Um Server nunca atualiza seu esquema na inicialização: um Server 3.8.0 iniciado no esquema anterior se recusa a iniciar com `native_schema_upgrade_required`. Para a implantação Compose em nó único:

1. Pare o Server e deixe o MySQL em execução:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Faça backup do MySQL e do `server_storage` e registre a referência da
   imagem atual. Esse backup é o único caminho de volta para o 3.7.x.
3. Altere `DW_SERVER_IMAGE` para a imagem 3.8.0, baixe-a e execute
   `schema-upgrade` uma vez:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   A partir do 3.7.x no MySQL, ele informa `"from_schema_version":13,"schema_version":14,"status":"upgraded"`. Executado de novo em um banco atual, ele informa `"status":"current"`.
4. Inicie o Server com
   `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`,
   depois confirme `/api/ready`, `/api/cluster/info` (`version` é `3.8.0`) e o
   registro de workers.

Com vários Servers no mesmo banco, pare todos eles antes da etapa 3 e inicie todos no 3.8.0 depois. No MySQL e no MariaDB, uma atualização interrompida é retomada quando você executa `schema-upgrade` de novo; o SQLite e o PostgreSQL atualizam em uma única transação. Voltar para o 3.7.x exige o backup: um Server 3.7.0 recusa o banco atualizado com `native_schema_newer_than_binary`. O protocolo de workers continua em `1.20` e o plano de controle na versão `2`.

A partir de uma versão anterior, o `schema-upgrade` da imagem 3.8.0 aplica todas as etapas anteriores na mesma execução. No MySQL a partir do 3.5.x ou 3.6.x (esquema 12), isso inclui a [reconstrução JSON do 3.7.0](#native-schema-upgrade-3-7), com sua indisponibilidade de cerca de 2 minutos por milhão de linhas de histórico. A partir do 3.4.x ou anterior, inclui a [etapa de esquema do 3.5.0](#native-schema-upgrade-3-5).

No MySQL, no MariaDB e no PostgreSQL, cada conexão do pool agora mantém em cache até 200 prepared statements. No MySQL, os prepared statements de todos os clientes contam para o limite global do servidor `max_prepared_stmt_count` (padrão 16382). Um nó native tem 4 conexões no pool, então mantenha `nodes × 4 × 200` mais os statements dos outros clientes dentro desse limite; um servidor MySQL padrão comporta cerca de 20 nós native. Para mais, aumente `max_prepared_stmt_count` ou reduza o cache com `DW_NATIVE_DB_STATEMENT_CACHE_CAPACITY` (ou `statement-cache-capacity` em `DB_URL`), um número inteiro de 0 a 4095. Um Server com um valor inválido, ou com dois valores diferentes, se recusa a iniciar. `Prepared_stmt_count` em `SHOW GLOBAL STATUS` informa o uso atual.

O Server 3.8.0 também permite que um operador pause e retome o despacho de atividades em uma fila de tarefas, anunciado como `capabilities.task_queue_activity_dispatch_pause` (veja a [versão 3.8.0](https://github.com/durable-workflow/server/releases/tag/3.8.0)). O redrive native agora reutiliza efeitos colaterais e marcadores de versão registrados antes da etapa com falha, com seus payloads e horários originais.

### Atualizar para o Server 3.7.0 {#native-schema-upgrade-3-7}

O Server 3.7.0 armazena os documentos JSON do MySQL como texto exato, então os números double mantêm todos os dígitos. Só o MySQL muda: seu esquema native passa de 12 para 13, e suas 75 colunas `json` em 36 tabelas viram `LONGTEXT` (`utf8mb4_bin`) com uma verificação `json_valid` obrigatória, um `ALTER TABLE` por tabela. Os documentos já armazenados mantêm a representação anterior do MySQL. Um Server 3.7.0 iniciado no esquema 12 do MySQL se recusa a iniciar com `native_schema_upgrade_required`.

O MariaDB e o PostgreSQL continuam no esquema 12 e o SQLite no 11, então um banco 3.5.0 ou 3.6.0 nesses sistemas roda no 3.7.0 como está: altere apenas `DW_SERVER_IMAGE` e siga a ordem de atualização acima. Voltar para o 3.6.0 é só uma troca de imagem. A partir do 3.4.x ou anterior, todo banco também precisa da [etapa de esquema do 3.5.0](#native-schema-upgrade-3-5); execute-a com a imagem 3.7.0, cujo `schema-upgrade` também aplica as etapas anteriores.

No MySQL, o Server fica fora do ar durante toda a atualização. Medida no MySQL 8.0 com 2 CPUs e o buffer pool padrão, ela leva cerca de 2 minutos por milhão de linhas de histórico. Para a implantação Compose em nó único:

1. Pare o Server e deixe o MySQL em execução:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Faça backup do MySQL e do `server_storage` e registre a referência da
   imagem atual. Esse backup é o único caminho de volta para o 3.6.0 no MySQL.
3. Altere `DW_SERVER_IMAGE` para a imagem 3.7.0, baixe-a e execute
   `schema-upgrade` uma vez:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   No MySQL, ele mostra as versões do esquema antes e depois, por exemplo `"from_schema_version":12,"schema_version":13,"status":"upgraded"`. Executado de novo em um banco atual, ele informa `"status":"current"`.
4. Inicie o Server com
   `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`,
   depois confirme `/api/ready`, `/api/cluster/info` (`version` é `3.7.0`) e o
   registro de workers.

Uma atualização interrompida é retomada tabela por tabela quando você executa `schema-upgrade` de novo. Voltar para o 3.6.0 no MySQL exige o backup: um Server 3.6.0 recusa o banco atualizado com `native_schema_newer_than_binary`. O protocolo de workers continua em `1.20` e o plano de controle na versão `2`.

O Server 3.7.0 também muda o redrive native (veja a [versão 3.7.0](https://github.com/durable-workflow/server/releases/tag/3.7.0)): memos e atributos de busca definidos no início passam para a execução sucessora, e `describe` informa `actions.can_redrive` e `actions.redrive_blocked_reason`.

### Atualizar para o Server 3.5.0 {#native-schema-upgrade-3-5}

O Server 3.5.0 adiciona uma tabela exclusiva do native, `dw_run_command_contracts`. O esquema native passa de 11 para 12 no MySQL, MariaDB e PostgreSQL, e de 10 para 11 no SQLite. A atualização cria a tabela e seu índice e não reescreve nenhuma linha. O Server 3.4.x tem o mesmo esquema do 3.3.x, então esta é a única etapa de esquema a partir do 3.3.x ou 3.4.x. Um Server 3.5.0 iniciado no esquema anterior se recusa a iniciar com `native_schema_upgrade_required`.

Para a implantação Compose em nó único:

1. Pare o Server e deixe o MySQL em execução:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Faça backup do MySQL e do `server_storage` e registre a referência da
   imagem atual. Esse backup é o único caminho de volta para a 3.4.x.
3. Altere `DW_SERVER_IMAGE` para a imagem 3.5.0, baixe-a e execute
   `schema-upgrade` uma vez:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   Ele mostra as versões do esquema antes e depois, por exemplo `"from_schema_version":11,"schema_version":12,"status":"upgraded"`. Executado de novo em um banco atual, ele informa `"status":"current"`.
4. Inicie o Server com
   `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`,
   depois confirme `/api/ready`, `/api/cluster/info` (`version` é `3.5.0`) e o
   registro de workers.

No MySQL e no MariaDB, uma atualização interrompida é retomada quando você executa `schema-upgrade` de novo. Voltar para o 3.4.x exige o backup: um Server 3.4.x recusa o banco atualizado com `native_schema_newer_than_binary`. Do 3.0.x ao 3.2.x, o mesmo comando também aplica as etapas anteriores descritas na próxima seção. O protocolo de workers continua em `1.20` e o plano de controle na versão `2`.

O que muda para workflows em execução está nas [notas da versão 3.5.0](https://github.com/durable-workflow/server/releases/tag/3.5.0): updates de execuções iniciadas antes de o worker se registrar agora vinculam o contrato desse worker em vez de serem rejeitados, execução sticky com sufixos de histórico, e o loop de manutenção remove a cada minuto as execuções expiradas.

### Atualizar do Server 3.0.x para o 3.3.2 {#native-schema-upgrade-3-0-to-3-3}

Estas são as etapas de esquema anteriores. Se você for do 3.0.x direto para o 3.5.0, use a imagem 3.5.0 na etapa 3: o `schema-upgrade` dela aplica estas etapas e a do 3.5.0 juntas, e as observações abaixo sobre a criação de índices no PostgreSQL e a retomada no MySQL continuam valendo.

O Server 3.3.2 atravessa três versões minor a partir da 3.0.x e muda o schema
nativo. No MySQL, MariaDB e PostgreSQL, ele passa da versão 8 (3.0.x e 3.1.0)
pela 10 (3.2.0) até a 11 (3.3.0 a 3.3.2). No SQLite, passa da 8 para a 10. Um
Server nunca atualiza seu schema na inicialização: o 3.3.2 iniciado em um
banco de dados na versão 8 se recusa a iniciar com
`native_schema_upgrade_required`, portanto alterar apenas `DW_SERVER_IMAGE`
deixa o novo Server incapaz de iniciar. O comando `schema-upgrade` da imagem
3.3.2 atualiza diretamente um banco de dados na versão 8. As
[notas de atualização da 3.3.0](https://github.com/durable-workflow/server/blob/3.3.2/docs/releases/3.3.0.md#upgrade)
descrevem a etapa, e as
[notas Chart 1.1.0 / Server 3.3.2](%%artifact.helmChartUpgradeUrl%%#chart-110--server-332-native)
do chart Helm listam as etapas de schema e as mudanças de runtime da 3.0.5
para a 3.3.2.

Para a implantação Compose em nó único:

1. Pare o Server e deixe o MySQL em execução:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml stop server
   ```
2. Faça backup do MySQL e do `server_storage` e registre a referência da
   imagem atual. Esse backup é o único caminho de volta para a 3.0.x.
3. Altere `DW_SERVER_IMAGE` para a imagem 3.3.2, baixe-a e execute
   `schema-upgrade` uma vez:

   ```bash
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml pull server
   docker compose --env-file durable-workflow.prod.env \
     -f docker-compose.published.yml run --rm --no-deps server schema-upgrade
   ```

   O comando imprime o backend e as versões do schema antes e depois, por
   exemplo `"from_schema_version":8,"schema_version":11,"status":"upgraded"`.
   Em um banco de dados que já está na versão atual, ele apenas verifica o
   schema.
4. Inicie o Server com
   `docker compose --env-file durable-workflow.prod.env -f docker-compose.published.yml up -d --wait`,
   depois confirme `/api/ready`, `/api/cluster/info` (`version` é `3.3.2`) e o
   registro de workers.

- **PostgreSQL:** as etapas das versões 10 e 11 criam seus índices com um
  `CREATE INDEX` simples, que bloqueia escritas em `workflow_tasks` até o fim
  da criação. Em uma tabela `workflow_tasks` grande, planeje a
  indisponibilidade necessária.
- **MySQL e MariaDB:** nesses bancos, o DDL faz commit por conta própria, por
  isso a atualização marca o banco de dados como em atualização até terminar,
  e enquanto isso todo Server o recusa com `native_schema_upgrade_incomplete`.
  Se uma atualização for interrompida, execute `schema-upgrade` novamente para
  retomá-la.
- **A reversão exige o backup.** Não existe downgrade de schema. Um Server
  3.0.x recusa um banco de dados atualizado com
  `native_schema_newer_than_binary`. Para voltar, restaure o backup feito na
  etapa 2, o que descarta tudo o que foi escrito depois dele, e então inicie a
  imagem 3.0.x.

O protocolo dos workers permanece em `1.20` e o plano de controle na versão `2`.

## Implantações em cluster pequeno {#small-clustered-deployments}

Siga o [Checklist para vários nós](./multi-node-checklist.md) antes de adicionar um segundo nó.

Um cluster pequeno é uma extensão modesta do modelo de nó único. Cada réplica nativa do Server executa a API e a manutenção em um único processo, então o cluster não tem job de bootstrap, worker de fila, agendador nem Redis. O contrato por conta própria é deliberadamente restrito, e o repositório do Server o registra com seu harness de CI no [contrato de cluster pequeno](https://github.com/durable-workflow/server/blob/main/docs/small-cluster-validation.md):

- Execute 2–3 réplicas nativas do Server atrás de um balanceador L4 ou L7 sem estado. Saúde, prontidão, descoberta do cluster, registro de workers, polling de tarefas de workflow e sua conclusão precisam funcionar sem sessões fixas.
- Use um único banco MySQL ou PostgreSQL externo compartilhado para o histórico durável. SQLite é apenas para nó único e não é um backend de persistência para clusters.
- Prepare o esquema uma vez, antes de a primeira réplica iniciar, com o comando `schema-bootstrap` da imagem, como faz o serviço `schema-plan` em [`docker-compose.published.yml`](%%artifact.serverComposeSourceUrl%%). As réplicas verificam o esquema na inicialização e recusam um banco que precise de atualização.
- Dê a cada réplica o mesmo volume compartilhado em `/app/storage` para os objetos de payload externos, e faça backup dele junto com o banco.
- Escale os workers externos do SDK independentemente dos nós de API. Workers podem rodar em hosts ou processos separados, mas devem falar com o endpoint de API balanceado, não com um nó fixo.
- Ligue o balanceador a `GET /api/ready`, não apenas a `/api/health`.
- Escolha uma postura de rollout para cada release. Releases de patch dentro de uma linha minor nativa mantêm o esquema, então você pode substituir as réplicas uma a uma segundo o [contrato de atualização gradual](/docs/rolling-upgrades). Uma release cujas notas anunciam mudança de esquema exige uma atualização com parada total: pare todas as réplicas, faça backup do banco e do volume de payload, execute `schema-upgrade` uma vez e inicie as réplicas com a nova imagem.
- Trate o banco de dados e o volume de payload como os principais domínios de falha. Os contêineres do Server são substituíveis; as camadas de persistência não.

Todas as réplicas devem usar os mesmos tokens de autenticação, a mesma imagem, a mesma configuração de codecs de payload, a mesma conexão de banco e o mesmo volume de payload. Dê a cada réplica um `DW_SERVER_ID` único para que logs e a descoberta de payloads consigam distinguir os nós.

Os limites não suportados são explícitos: clusters SQLite, bancos ativo/ativo com vários escritores, atualizações graduais de esquema, failover regional auto-hospedado sem intervenção e promessas amplas de SLA de "cinco noves" ou "zero downtime" precisam de validação separada ou de um projeto com suporte antes que você dependa deles. A orientação de múltiplas regiões ativo/passivo também é material de avaliação com suporte; consulte [Múltiplas regiões ativo/passivo](#activepassive-multi-region) abaixo. O failover de alta disponibilidade em região única — failover do banco gerenciado, perda de um nó de API, perda de um worker e reinício de todos os nós de API dentro de uma região — é um contrato de avaliação com suporte até passar no controle de evidência da release; consulte [Alta disponibilidade e failover em região única](#single-region-high-availability-and-failover) para as metas de recuperação do motor, as regras de prontidão durante um failover e a evidência necessária para abrir esse controle.

Este caminho é por conta própria quando sua equipe já tem um modelo claro de VM, rede, banco de dados, armazenamento compartilhado, backup e balanceador. Ele passa a exigir suporte quando você precisa de ajuda para decidir esses limites, a capacidade, a ordem do rollout ou os procedimentos de recuperação.

## Orçamentos de timeout para long polls de workers {#worker-long-poll-timeout-budgets}

Um poll saudável pode ficar silencioso até terminar a espera do servidor. Preveja esse silêncio no cliente HTTP do worker, proxy de saída, service mesh, balanceador público, ingress e cada proxy reverso antes da API. Os workers usam o ingress compartilhado da API; uma função de matching separada não evita esses saltos.

| Orçamento | O que limita |
| --- | --- |
| Duração do poll no servidor | A espera por trabalho antes de responder sem tarefa. O `timeout_seconds` da requisição prevalece sobre `DW_WORKER_POLL_TIMEOUT`, que é o padrão quando o campo é omitido, não o máximo para os SDKs. O protocolo permite até 60 segundos. |
| Timeout de conexão / pool do cliente | Estabelecer uma conexão ou obtê-la do pool. Essas fases não precisam durar todo o poll silencioso. |
| Timeout de leitura / total do cliente | Esperar bytes da resposta ou toda a operação, se o transporte tiver um limite total. Some à espera do servidor uma margem para conexão, agendamento e resposta. Um timeout de leitura pode medir inatividade entre blocos, não a requisição inteira. |
| Timeout idle / leitura upstream / requisição dos intermediários | Todos os limites de requisições ativas em cada salto devem permitir o poll legítimo e sua resposta. O keepalive da conexão entre requisições é outro limite. |
| Encerramento / prazo do chamador | O orçamento de encerramento do worker e a autoridade original do chamador ou consulta continuam sendo limites rígidos. Cancele ou drene dentro deles. Não estenda o prazo de uma consulta por causa de proxy ou retry. |

Confira o cálculo do SDK instalado. Na versão de Python verificada abaixo, um poll positivo solicita até 60 segundos ao servidor e recebe pelo menos cinco segundos adicionais por fase HTTP. O poll padrão do Worker é de 35 segundos, normalmente selecionando 40 segundos para essas fases. Um intermediário com limite de leitura de 30 segundos pode interromper um poll legítimo. PHP e Rust têm seus próprios padrões e políticas; nem a margem do Python nem um ajuste de gRPC keepalive é uma regra universal. Consulte os guias de [PHP](https://php.durable-workflow.com/), [Python](https://python.durable-workflow.com/), [Rust](https://rust.durable-workflow.com/) e a [referência de matching](./polyglot/task-matching-dispatch.md).

Chamadas comuns do control plane com `Client` no PHP SDK **3.2.0** não fornecem um prazo HTTP total padrão. Veja a [lacuna verificada em PHP #203](https://github.com/durable-workflow/sdk-php/issues/203). Configure um cliente HTTP com limites para essas chamadas e preserve o prazo original do chamador. O timeout de polling do Worker não limita todas as requisições do SDK.

PHP SDK **3.4.0 ou posterior** adiciona um **prazo total padrão de 60 segundos** às requisições HTTP comuns de controle pelo transporte próprio do SDK; configure `requestTimeoutSeconds` finito de pelo menos `0.001` segundos. Esses timeouts do transporte próprio do SDK trazem `reason=request_timeout` e `status=0`. O SDK faz uma tentativa: uma mutação com timeout já pode ter sido aceita; verifique identidade/resultado original antes de reenviá-la. Clientes/transportes injetados mantêm sua política e não podem ser combinados com essa opção. O limite por requisição não substitui prazos de long-poll do worker, transferência de payload ou workflow/chamador. Confira `composer.lock`: esse mínimo não altera a combinação selecionada. Veja a [configuração HTTP](https://php.durable-workflow.com/getting-started/client-setup/) e a [aceitação instalada 3.4.0](https://github.com/durable-workflow/sdk-php/issues/203#issuecomment-6363909756).

### Exemplo verificado de poll curto {#verified-poll-timeout-example}

Uma verificação isolada usou Python SDK **2.9.0**, PHP Server **2.11.0** e Nginx **1.30.5** publicados, com uma fila vazia. Ambas as células mantiveram o poll em **3 segundos**, os timeouts connect/read/write/pool do HTTPX em **8 segundos** e o limite externo do chamador em **10 segundos**. Só mudou o timeout de leitura upstream do Nginx:

| Configuração do intermediário | Resposta observada |
| --- | --- |
| `proxy_read_timeout 1s` | Nginx retornou HTTP **504** após cerca de um segundo aguardando o cabeçalho upstream. O SDK apresentou `ServerError`. |
| `proxy_read_timeout 8s` | O poll silencioso terminou após cerca de três segundos com HTTP **200**, `task: null` e `poll_status: empty`. |

O padrão do servidor foi deliberadamente de um segundo nas duas células; a espera explícita de três segundos da requisição continuou valendo. Os retries HTTP foram limitados a uma tentativa para expor a primeira falha. É um exemplo funcional, não um resultado de capacidade ou dimensionamento de produção. A [verificação em #267](https://github.com/durable-workflow/durable-workflow.github.io/issues/267) registra imagens exatas, requisições e logs.

No Nginx, aplique um orçamento upstream adequado ao location existente de polling dos workers. Os oito segundos abaixo pertencem a este exemplo de poll de três segundos:

```nginx
proxy_connect_timeout 2s;
proxy_read_timeout 8s;
```

[O Nginx mede `proxy_read_timeout` entre leituras upstream](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_read_timeout). [HTTPX distingue conexão, leitura, escrita e pool](https://www.python-httpx.org/advanced/timeouts/); oito segundos por fase não são um prazo total de oito segundos. Mantenha um prazo externo explícito quando necessário. Outros proxies e provedores usam nomes e semânticas diferentes. Verifique o caminho completo com o SDK real: aumentar um limite do ingress não corrige outro menor em um salto diferente.

### Diagnosticar a resposta antes de reiniciar workers {#diagnose-poll-disconnects}

- **Poll vazio normal:** o runtime retorna uma resposta bem-sucedida sem tarefa. Na versão verificada, a resposta bruta é `poll_status: empty`. Continue o polling normalmente.
- **Desconexão do intermediário:** exceção de transporte, reset ou 502/504 do proxy pode ocorrer antes do fim da espera legítima. Correlacione erro e duração com logs do proxy/upstream. Readiness saudável e polling posterior bem-sucedido não descartam configuração incorreta.
- **Runtime indisponível:** inspecione o motivo estruturado e os checks de readiness de banco, cache e admissão. Uma página HTML do gateway não é uma recusa tipada do runtime.
- **Recusa de admissão de namespace ou poll:** confira motivo, namespace/fila e atraso de retry, inclusive HTTP 429. Aumentar o timeout idle não concede capacidade nem corrige autorização.

Um worker reconectando não prova que a configuração original do proxy era saudável. Confira se o polling e a conclusão de tarefas realmente continuam; retenha classe da falha, fila, horário e frequência se persistirem. Uma desconexão esporádica não exige reiniciar o processo. O cliente Python também pode sintetizar `poll_status: timeout` após retries de timeout HTTP; isso, por si só, não prova que uma resposta vazia do runtime passou pelo proxy. Separe retries de transporte, retries de atividade, prazos de runs e autoridade de consultas.

## Orçamentos de conexões SQL {#sql-connection-budgets}

Planeje as sessões do banco antes de adicionar réplicas de API ou sobrepor
processos antigos e novos durante uma
[atualização gradual](/docs/rolling-upgrades). O banco pode atingir o limite
de conexões mesmo com CPU disponível. Esse limite é distinto da latência de
escrita/commit, da capacidade HTTP e do crescimento dos dados retidos.

### Conte todos os processos que usam SQL {#count-every-sql-owning-process}

Um processo do Server nativo 3.x abre no máximo quatro conexões de banco, e um comando `schema-bootstrap`, `schema-upgrade` ou de takeover abre mais uma enquanto executa. Reserve quatro sessões por réplica nativa do Server no maior número de réplicas, incluindo qualquer réplica que um rollout adicione antes de remover uma antiga, além destes clientes:

| Papel | O que contar |
| --- | --- |
| Réplicas do Server | Quatro sessões por réplica em execução, antiga e nova, durante a maior sobreposição planejada. |
| Ferramentas de esquema e operação | `schema-bootstrap`, `schema-upgrade`, takeover, backups, monitoramento e clientes SQL interativos que possam coincidir com a implantação. Conte separadamente comandos concorrentes deliberados. |
| Clientes e workers do SDK | Normalmente nenhuma sessão direta com o banco do Server, porque os SDKs de Go, PHP, Python, Rust e TypeScript em modo de serviço usam HTTP. Adicione conexões apenas se o seu código de atividade ou outro código da aplicação realmente se conectar a esse banco. |

### Exemplo conservador de atualização gradual {#a-conservative-rolling-upgrade-example}

Este é um exemplo de planejamento, **não uma capacidade medida**. Suponha um limite de 120 sessões de cliente no banco, dez sessões para outras aplicações e quinze reservadas para acesso de recuperação e administração. Restam 95 para esta implantação.

| Sobreposição máxima | Cálculo | Sessões planejadas |
| --- | --- | ---: |
| Réplicas do Server, incluindo uma réplica extra de rollout | `(3 + 1) × 4` | 16 |
| Comando de esquema | `1 × 1` | 1 |
| Backup, monitoramento e outras ferramentas aprovadas | Alocação explícita | 4 |
| **Subtotal da implantação** | | **21** |
| Margem não alocada da implantação | `95 − 21` | 74 |

O pool fixo mantém baixo o número de sessões do Server nativo, então o limite raramente é definido pelo número de réplicas em si. Recalcule o orçamento ao mudar o número de réplicas, o excedente de rollout ou as ferramentas que compartilham o banco, e lembre-se de que outras aplicações no mesmo servidor de banco contam contra o mesmo limite. Aumentar `max_connections` também exige revisar a memória e a carga do banco.

### Observe e aplique o orçamento {#observe-and-enforce-the-budget}

1. Registre o limite efetivo de conexões do banco, clientes externos e o acesso de recuperação reservado. Defina máximos explícitos de réplicas e processos de API e o excedente de rollout. Inclua gerações de réplicas sobrepostas e ferramentas.
2. Em uma cópia isolada com sua imagem publicada e configuração exatas, meça as sessões em repouso, durante polls retidos, na conclusão de trabalho real e durante uma sobreposição limitada entre o antigo e o novo. Inclua sessões ociosas e o próprio monitor. O PostgreSQL expõe `pg_stat_activity`; o MySQL expõe `information_schema.PROCESSLIST`. Use um papel de monitoramento com escopo adequado e não exporte texto SQL nem payloads.
3. Compare as sessões observadas por usuário de aplicação e banco com a alocação declarada por processo. Uma amostra curta valida as premissas desse ambiente, não um limite de saturação nem uma garantia para qualquer carga.
4. Acompanhe a folga de sessões junto com recusas de conexão, latência de transações e commits, esperas por bloqueios, requisições HTTP retidas e crescimento do armazenamento. A prontidão sozinha não prova que um rollout tem capacidade livre.
5. Perto do limite, reduza o excedente ou drene e retire um grupo antigo de API ou workers antes de iniciar o substituto. Mantenha o acesso de recuperação disponível e execute comandos de esquema apenas na janela de atualização planejada. Se não houver sobreposição segura, use a atualização documentada com parada total.

O Server nativo se recusa a iniciar se houver limites de admissão de filas de tarefas definidos. `DW_WORKER_LONG_POLL_MAX_CONCURRENT` e `DW_QUERY_TASK_POLL_MAX_CONCURRENT` limitam os polls que cada nó mantém. O pool fixo do Server, de quatro conexões por processo, limita as sessões SQL; dimensione os slots e o número de workers do SDK pela concorrência de tarefas e reserve capacidade para conclusões, heartbeats, requisições do operador e verificações de saúde.

Use um endpoint de banco direto e gravável como referência. Um proxy de conexões deve ser qualificado com a release exata do Server, o modo de pool e as configurações de prepared statements, limites de transação, estado de sessão e bloqueios. A aceitação publicada do PgBouncer cobre apenas o PHP Server 2.9.8; qualifique sua release nativa, a versão do PgBouncer e o modo de pool antes de depender de um proxy. Antes de admitir tráfego, deixe o Server nativo verificar seu esquema na inicialização pelo endpoint escolhido.

`GET /api/ready` executa uma leitura de banco com parâmetros vinculados (`bound_read_query`) e as verificações de prontidão configuradas; ele deixa explicitamente a capacidade de escrita sem verificação. Uma conexão TCP, uma migração ou uma resposta de prontidão bem-sucedida não prova cada operação SQL do workflow nem a capacidade de commit. Réplicas de leitura não devem substituir o escritor autoritativo usado para claims e transições duráveis.

## Chart Helm para Kubernetes {#helm-chart-for-kubernetes}

O repositório Server mantém o
[código-fonte do chart e as orientações de release](https://github.com/durable-workflow/server/tree/main/k8s/helm/durable-workflow).
Instale o chart publicado pelo registro OCI:

```bash
helm install durable-workflow \
  %%artifact.helmChartRepository%% \
  --version %%artifact.helmChartVersion%% \
  --namespace durable-workflow --create-namespace \
  -f my-values.yaml
```

O chart executa o Server nativo: um único Deployment do Server, sem worker, agendador, Job de migração nem Redis. O arquivo de valores deve apontar para um banco de dados MySQL, MariaDB ou PostgreSQL externo, fornecer `DW_AUTH_TOKEN` e os tokens com escopo por papel por Kubernetes Secrets existentes e configurar ingress/TLS para o ambiente. O chart se recusa a gerar os manifestos sem o `DW_AUTH_TOKEN` compartilhado e recusa SQLite. Uma instalação nativa executa uma réplica por padrão; mais de uma réplica, ou escalonamento automático, exige que `native.storage.existingClaim` indique um volume ReadWriteMany para os objetos de payload externo. O chart não cria persistência ou infraestrutura gerenciada pelo provedor. Fixe a imagem do Server por digest para uma implantação reproduzível.

O chart 6.0.0 removeu o runtime PHP 2.x. `runtime: php` e tags de imagem 2.x recusam a renderização, e uma atualização com `runtime` vazio recusa uma release que ainda executa PHP. Uma release que já executa o modo nativo passa para 6.0.0 removendo `runtime` dos valores ou definindo-o como `native`. Uma release que ainda executa PHP permanece no chart 5.x (5.12.0 é o último chart com `runtime: php`) até passar para o modo nativo: siga o [guia de migração de PHP para o Server nativo](./polyglot/server.md) e o [runbook de migração para o Server nativo](%%artifact.serverTakeoverRunbookUrl%%), defina `runtime: native` e então atualize para o chart 6.0.0. Consulte as [notas do chart 6.0.0](%%artifact.helmChartUpgradeUrl%%#chart-600--server-3530-native).

O chart 1.1.0 muda a imagem padrão do Server 3.0.5 para o 3.3.2, que exige a [atualização do schema nativo](#native-schema-upgrade-3-0-to-3-3) da versão 8 para a 11. Um `helm upgrade` comum a partir do chart 1.0.x altera apenas a imagem, e os novos pods se recusam a iniciar com `native_schema_upgrade_required`. Siga as [etapas Chart 1.1.0 / Server 3.3.2](%%artifact.helmChartUpgradeUrl%%#chart-110--server-332-native) do chart: reduza o Server a zero réplicas com o escalonamento automático desativado, faça backup do banco de dados e então atualize para o chart 1.1.0 com `native.schemaUpgrade.enabled=true`. O hook `pre-upgrade` do chart executa `schema-upgrade` uma vez antes de os novos pods iniciarem, e somente quando o `lookup` do Helm mostra todos os Servers parados. Renderizações do Argo CD, do Flux e do `helm template` recusam o hook; nesses casos, use o Job manual do README do chart. Um `helm rollback` para uma revisão do chart 1.0.x não traz o Server de volta, porque a 3.0.x recusa o banco de dados atualizado: em vez disso, restaure o backup.

O chart 1.2.0 muda a imagem padrão para o Server 3.4.0 sem mudança de esquema, então a partir do chart 1.1.0 basta um `helm upgrade` comum. Os pods native também ganham uma pausa `preStop` (`native.preStopSleepSeconds`, padrão 5) e um período de carência de encerramento de 70 segundos. O chart 1.3.0 muda a imagem padrão para o Server 3.5.0, que precisa da [atualização de esquema de 11 para 12](#native-schema-upgrade-3-5): escale o Server para zero, faça backup do banco e execute `helm upgrade` com `native.schemaUpgrade.enabled=true` (ou o Job manual), depois escale de volta. Veja as [notas do Chart 1.3.0 / Server 3.5.0](%%artifact.helmChartUpgradeUrl%%#chart-130--server-350-native) do chart. Voltar para o chart 1.2.0 significa restaurar esse backup. O chart 1.4.0 muda a imagem padrão para o Server 3.6.0 sem mudança de esquema, então um `helm upgrade` simples a partir do chart 1.3.0 basta, e voltar para o 1.3.0 é só uma troca de imagem. Veja as [notas do Chart 1.4.0 / Server 3.6.0](%%artifact.helmChartUpgradeUrl%%#chart-140--server-360-native) do chart. O chart 1.5.0 muda a imagem padrão para o Server 3.7.0. No MySQL, ele precisa da [atualização de esquema de 12 para 13](#native-schema-upgrade-3-7): escale o Server para zero, faça backup do banco e execute `helm upgrade` com `native.schemaUpgrade.enabled=true` (ou o Job manual), depois escale de volta. Voltar para o chart 1.4.0 no MySQL significa restaurar esse backup. No MariaDB e no PostgreSQL, basta um `helm upgrade` simples, e voltar é só uma troca de imagem. Veja as [notas do Chart 1.5.0 / Server 3.7.0](%%artifact.helmChartUpgradeUrl%%#chart-150--server-370-native) do chart. O chart 1.6.0 muda a imagem padrão para o Server 3.8.0, que precisa da [atualização de esquema](#native-schema-upgrade-3-8) em todos os backends: escale o Server para zero, faça backup do banco e execute `helm upgrade` com `native.schemaUpgrade.enabled=true` (ou o Job manual), depois escale de volta. Voltar para o chart 1.5.0 significa restaurar esse backup. O chart fixa a imagem por tag. Em instalações com controle de mudanças, defina também `image.digest` como o índice multiarquitetura da 3.8.0, `sha256:7988a23525d9e50e997a9f6f02e801300ed4f626de3cf6977033657ae7e9f58e`, para o qual tanto `durableworkflow/server:3.8.0` quanto `ghcr.io/durable-workflow/server:3.8.0` resolvem. Veja as [notas do Chart 1.6.0 / Server 3.8.0](%%artifact.helmChartUpgradeUrl%%#chart-160--server-380-native) do chart.

### Escolher uma versão do chart {#helm-chart-selection}

Cada versão do chart registra em `appVersion` do `Chart.yaml` a imagem do Server com que foi testada; chart e Server têm números de versão independentes. A [combinação compatível selecionada](./compatibility.md#last-qualified-reproducible-tuple) associa o chart **%%artifact.helmChartVersion%%** ao Server **%%artifact.helmChartAppVersion%%**, usando os mesmos metadados da tabela e do comando de instalação. A [verificação OCI/do pacote publicado](%%artifact.helmChartQualificationUrl%%) comprova esse par, não uma nova instalação Kubernetes.

Para outra versão do Server, inspecione o `Chart.yaml` do chart publicado candidato (o [código do chart selecionado](%%artifact.helmChartSourceUrl%%) é um exemplo) e selecione uma versão exata cujo `appVersion` corresponda ao Server desejado. Leia as [notas UPGRADING](%%artifact.helmChartUpgradeUrl%%) da versão selecionada, incluindo cada versão do chart atravessada. Não deduza a versão do chart a partir da versão do Server nem selecione um chart não publicado do código atual.

Sobrescrever `image.tag` altera a imagem sem alterar o `appVersion` registrado no chart. Isso cria uma combinação personalizada até que ela receba sua própria qualificação de manifestos gerados, bootstrap, rollout e runtime. Inclua os backups normais e os limites de rollback no plano de atualização; gerar os manifestos com sucesso não comprova que a implantação funciona.

O histórico publicado inclui uma exceção: o chart 0.2.2 atravessou uma versão minor do Server com um número patch do chart. A [correção publicada posterior](https://github.com/durable-workflow/server/blob/2.11.0/k8s/helm/durable-workflow/docs/UPGRADING.md#chart-022--server-210) reconhece essa exceção e retoma a política declarada de versões minor. Versões históricas ficam inalteradas; esta nota não seleciona a combinação posterior de Server/chart.

## Executar workers dos SDKs no Kubernetes {#sdk-workers-on-kubernetes}

Implante os workers da sua aplicação separadamente do Server. Construa uma imagem com seus handlers registrados de Go, PHP, Python, Rust ou TypeScript e as dependências do SDK travadas. Use um entrypoint em forma exec para que o processo do worker receba `SIGTERM`. Substitua a imagem abaixo pelo digest imutável desse build.

Para workers no mesmo cluster, use o nome, o namespace e a porta reais do Service do Server. A release Helm do comando de instalação acima, `durable-workflow` no namespace `durable-workflow`, serve `http://durable-workflow-server.durable-workflow.svc.cluster.local:8080`; outro nome de release muda o nome do Service. Workers fora do cluster precisam da URL HTTPS acessível do ingress ou do balanceador, com verificação normal de certificados. Mantenha os orçamentos de long poll e de transporte alinhados com [as orientações de timeout](#worker-long-poll-timeout-budgets).

Crie um Secret no namespace Kubernetes do Pod do worker usando sua credencial existente. Mantenha o token fora do manifesto e da imagem. O namespace do Server é um limite do produto distinto do namespace Kubernetes.

```bash
kubectl -n durable-workflow create secret generic orders-worker-auth --from-literal=token="$DW_WORKER_TOKEN"
```

Salve como `orders-worker.yaml`. A URL do Server, o namespace, a fila de tarefas e o token usam os [nomes de variáveis de ambiente compartilhados por todos os SDKs](./polyglot/sdk-environment.md). O `Client.from_env()` do Python e as integrações com frameworks os leem diretamente. Caso contrário, o entrypoint os passa ao cliente do SDK e ao Worker. Dê a cada processo ativo seu próprio worker ID e registre os handlers da fila configurada.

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

Aplique o Deployment e aguarde o rollout:

```bash
kubectl apply -f orders-worker.yaml
kubectl -n durable-workflow rollout status deployment/orders-worker
```

Réplicas e recursos são exemplos iniciais, não garantias de capacidade. Ajuste-os conforme a duração real das tarefas, o uso de memória, os limites dos serviços dependentes e os [orçamentos de admissão do worker](./polyglot/task-queue-admission.md). Um Deployment disponível não comprova o registro do SDK nem trabalho útil. Verifique registros recentes e a build e fila esperadas; depois inicie e conclua um workflow representativo. Executar no Kubernetes não fornece automaticamente um endpoint HTTP de saúde ao worker do SDK. Use uma probe da aplicação quando houver uma e não use a saúde do Server como liveness do worker.

### Escalar workers dos SDKs a partir de zero {#sdk-workers-from-zero}

O Server nativo 3.14.0 ou posterior pode ativar um Deployment de workers a partir de zero réplicas. Confira se `/api/cluster/info` anuncia `capabilities.prometheus_text_metrics`. Forneça ao Prometheus um token de coleta exclusivo de leitura por meio de `DW_METRICS_TOKEN` vindo de um Secret do Kubernetes. Colete `/metrics?namespace=default` e aplique um `ScaledObject` do KEDA ao Deployment de workers do SDK. Configure `minReplicaCount: 0`, `activationThreshold: "0"` e um limiar baseado nos slots de tarefas por réplica. [Manifestos para Prometheus e KEDA](https://github.com/durable-workflow/server/tree/3.19.0/k8s/helm/examples/autoscaling)

```promql
(
  sum(dw_task_queue_dispatchable_tasks{namespace="default",task_queue="orders"})
  + sum(dw_task_queue_leased_tasks{namespace="default",task_queue="orders"})
)
or (vector(0) and on() up{job="durable-workflow-server"} == 1)
```

A consulta usa um destino de coleta saudável para o namespace e retorna zero quando a fila está vazia. Ajuste o namespace, a fila de tarefas e o seletor `up` à implantação. Tarefas com lease mantêm os workers ativos. Atividades pausadas aguardam a retomada do despacho. Confira as tarefas pendentes da coorte antes de reduzir as réplicas de um build de workers. [Guia de rollout por build ID](./polyglot/worker-build-id-rollout.md#pending-workflow-tasks-by-cohort)

### Entregar SIGTERM e aguardar a limpeza {#sdk-worker-pod-shutdown}

| SDK | Encerramento do processo worker |
| --- | --- |
| Go | Passe um contexto de `signal.NotifyContext(ctx, syscall.SIGTERM)` para `Worker.Run(ctx)` e aguarde seu retorno. O worker para o poll, concede às atividades em execução o `ShutdownTimeout` (20 segundos por padrão) antes de cancelá-las com `worker.ErrWorkerShutdown`, aguarda seus relatórios e remove o registro. Veja o [worker do SDK Go](/docs/polyglot/go/#worker). |
| PHP | Use o loop gerenciado `Worker::run()` com `pcntl` instalado. Seu handler de sinais solicita a parada; a tarefa síncrona ativa chega a um ponto de parada antes da limpeza e remoção do registro gerenciadas. Um loop próprio em torno de `tick()` não fornece esse ciclo de vida. Veja o [encerramento gracioso do PHP](https://php.durable-workflow.com/operate/graceful-shutdown/). |
| Python | Conecte `SIGTERM` ao encerramento do mesmo Worker e aguarde tanto `Worker.stop()` quanto sua tarefa de execução. Defina `shutdown_timeout` explicitamente. O trabalho aceito compartilha esse prazo de drenagem. Cancelar um await não força a parada de uma thread síncrona ativa; uma parada não confirmada continua sendo um erro. Use o [exemplo de processos separados e sinais](https://python.durable-workflow.com/guides/separate-workers/) e o [contrato do ciclo de vida](https://python.durable-workflow.com/reference/worker/). |
| Rust | Passe a `Worker::run_until(...)` um future que resolva com Unix `SIGTERM` e aguarde seu resultado. Um future que trate apenas Ctrl-C não processa o sinal de término do Pod. Os handlers assíncronos devem ceder o controle; limite o trabalho bloqueante separadamente. Veja [Worker::run_until](https://rust.durable-workflow.com/durable_workflow/struct.Worker.html#method.run_until). |
| TypeScript | Passe a `worker.run({ signal })` um `AbortSignal` que seja abortado com `SIGTERM` e aguarde sua conclusão. O worker para de fazer poll, dá às atividades em execução `activityShutdownGraceMs` (10 segundos por padrão) antes que seu `ctx.signal` seja abortado com `worker_shutdown`, e cancela o registro. Veja [Worker do SDK TypeScript](/docs/polyglot/typescript/#worker). |

Reserve em `terminationGracePeriodSeconds` tempo suficiente para o poll, o encerramento das tarefas aceitas e a limpeza de HTTP, sessões e registro do SDK instalado. Confira os 75 segundos do exemplo contra os limites reais da aplicação. O Kubernetes inclui qualquer hook `preStop` nesse mesmo período de tolerância e força a parada dos processos restantes após seu término. Um hook que apenas dorme não solicita drenagem ao SDK nem estende seu prazo. Veja o [fluxo de término de Pods do Kubernetes](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination-flow).

Ensaie o término em estado ocioso e durante trabalho com duração limitada. Trate erros de limpeza, registro retido ou encerramento forçado como parada incompleta. Um worker substituto continua o trabalho durável conforme seus leases, tentativas e prazos registrados. Uma atividade interrompida pela parada já consumiu uma tentativa, então, sem uma [política de retentativa](./polyglot/activity-options.md#default-attempts), ela falha. Parar um Pod não cancela um workflow nem desfaz um efeito externo. Antes de mudar de build, siga o [rollout por build ID do worker](./polyglot/worker-build-id-rollout.md) e mantenha suas verificações de compatibilidade, replay e rollback.

## Alta disponibilidade e failover em região única {#single-region-high-availability-and-failover}

O failover de alta disponibilidade em região única é hoje um contrato candidato **não verificado e com suporte**, baseado na forma de cluster pequeno e no chart Helm. Ele mira os modos de falha que o motor foi projetado para suportar **dentro de uma região**: failover do banco gerenciado (RDS Multi-AZ, failover de cluster Aurora, Cloud SQL HA, promoção com Patroni etc.), perda de um nó de API, perda de um worker e reinício de todos os nós de API. A recuperação ativo/passivo entre regiões é outra avaliação com suporte; consulte [Múltiplas regiões ativo/passivo](#activepassive-multi-region) abaixo.

O contrato pretendido — comportamento do motor, regras de prontidão, metas de recuperação por evento, regras contra split-brain e o teste de aceitação do ensaio — está na biblioteca workflow em [`docs/deployment/ha-failover.md`](https://github.com/durable-workflow/workflow/blob/main/docs/deployment/ha-failover.md) e no servidor independente em [`docs/ha-failover-validation.md`](https://github.com/durable-workflow/server/blob/main/docs/ha-failover-validation.md). Esta seção é a face pública desses documentos.

### Situação da evidência da release {#release-evidence-status}

Nenhum resultado aprovado de release exata está vinculado a nenhuma release pública do servidor. O repositório do Server publica um executor de ensaio nativo, e sua CI o executa contra imagens publicadas, mas nenhum resultado foi vinculado aqui ainda como evidência de release. O `GET /api/cluster/info` nativo informa `single_region_failover_contract: false`. Não trate a presença do executor, seu manifesto de cenários ou um ensaio específico de uma implantação como evidência de que a imagem publicada passou na matriz completa. Por isso, a alta disponibilidade em região única continua com suporte.

A linguagem de uso por conta própria só é autorizada depois que uma execução sem código-fonte usar a release exata documentada do servidor para imagem, executor e topologia Compose e publicar um `single-region-failover-result.json` com `outcome: "pass"`, `runner_blocked: false`, cada entrada de `phase_outcomes` com `status: "pass"`, todos os veredictos de limites de recuperação aprovados e evidência de cada cenário exigido no [manifesto público de cenários de failover em região única](/platform-conformance/single-region-failover-scenarios.json). Esse resultado público aprovado deve ser vinculado nesta seção e citar a mesma imagem de servidor que `%%artifact.serverDockerHubImage%%`. Até que todas essas condições sejam atendidas, os limites de recuperação abaixo são metas de avaliação, não afirmações de validação da imagem publicada.

### Topologia candidata {#candidate-topology}

O contrato de alta disponibilidade pretendido vale quando a implantação corresponde à forma de cluster pequeno ou ao chart Helm e o operador mantém três regras:

- **Sempre um único endpoint gravável do banco de workflow.** O failover gerenciado (RDS Multi-AZ, failover de cluster Aurora, Cloud SQL HA, Patroni etc.) é permitido desde que o primário anterior seja isolado — revogando o usuário de escrita, rebaixando com `read_only=on`, cortando a replicação ou restaurando de um snapshot sabidamente bom — antes de poder se reconectar. Um proxy de conexões deve preservar a semântica de banco usada pelo Server e passar pela qualificação da release exata para seu modo e configurações. Consulte [Orçamentos de conexões SQL](#sql-connection-budgets).
- **Um único volume de payload compartilhado.** Todas as réplicas montam o mesmo armazenamento para os objetos de payload externos, e seu ponto de recuperação acompanha o do banco.
- **Todas as réplicas executam a mesma release.** Cada réplica executa a API e suas passagens de manutenção; não há agendador separado para manter como instância única, e o banco impede que um agendamento dispare duas vezes quando várias réplicas executam a manutenção.

### Comportamento por evento e metas de recuperação {#per-event-behavior-and-recovery-targets}

O contrato pretendido do motor define metas de recuperação limitadas para cada classe de evento. Elas não são garantias da imagem publicada enquanto o controle de evidência estiver fechado. O tempo de recuperação observado pelo operador é a meta do motor mais a latência de promoção do próprio serviço gerenciado.

| Evento | Comportamento candidato do motor | Meta de recuperação (depois que o substrato ou nó volta) |
| --- | --- | --- |
| Failover do banco gerenciado | Gravações retornam erro e não são armazenadas em buffer silenciosamente. Leituras retornam erro. `/api/ready` falha em todos os nós de API. Nenhum trabalho confirmado é perdido. | Uma reconexão do pool de conexões, mais um ciclo de `task_repair` (3 s por padrão), mais um timeout de long poll (30 s por padrão, 60 s no máximo) para pollers em andamento. |
| Perda de um nó de API (1 de N) | O balanceador remove o nó com falha dentro do seu intervalo de prontidão. Requisições em andamento para ele falham no balanceador e o cliente tenta novamente. | Intervalo de prontidão do balanceador (controlado pelo operador, normalmente 5–10 s). |
| Perda de um worker | Tarefas mantidas pelo worker com falha ficam pausadas até o lease expirar. Depois disso, as tarefas de workflow são oferecidas de novo, e as atividades recebem outra tentativa se a [política de retentativa](./polyglot/activity-options.md#default-attempts) delas permitir. Os outros workers continuam reivindicando suas próprias tarefas. | Expiração do lease (5 min para tarefas de atividade), mais um ciclo de `task_repair`. |
| Reinício de todos os nós de API | Disparos de agendamentos, aplicação de timeouts de atividade e limpeza de histórico ficam pausados enquanto nenhum nó está em execução. Eles retomam a partir do estado durável quando um nó volta, e um agendamento mantém sua contagem exata de execuções. | Latência de reinício do orquestrador, mais um ciclo de manutenção. |

### Regras de balanceador, prontidão e mudança de tráfego {#load-balancer-readiness-and-traffic-shift-rules}

O balanceador na frente dos nós de API é o único ponto de decisão para admitir tráfego durante um failover:

- Ligue o balanceador a **`GET /api/ready`**, não apenas a `/api/health`. `/api/health` só prova que o processo serve HTTP; `/api/ready` informa a conectividade com o banco e as verificações de prontidão configuradas. Ele não exercita cada operação SQL do workflow nem verifica a capacidade de escrita. Durante uma queda do banco, `/api/ready` falha corretamente em todos os nós — o balanceador DEVE tolerar esse estado em que todos estão fora em vez de voltar a uma lista desatualizada de "último estado bom conhecido".
- Use um intervalo de verificação de 5–10 segundos e um limite de remoção de 2–3 falhas consecutivas.
- Não exija sessões fixas; o smoke test de cluster pequeno prova que um worker externo pode fazer polling por `server-a` e concluir por `server-b`.

Depois da recuperação do substrato, a sequência de verificação recomendada é esperar `/api/ready` retornar 200 em pelo menos um nó, consultar `/api/cluster/info` pelo balanceador com um token de administrador para confirmar a identidade do build, emitir `POST /api/worker/register` para um worker de teste pelo endpoint balanceado e então retomar o tráfego externo.

### Execute o ensaio com os artefatos exatos {#run-the-exact-artifact-rehearsal}

O ensaio nativo do repositório do Server exercita a matriz de falhas sem compilar código do produto a partir de um checkout. Sua topologia Compose executa dois nós de API nativos atrás de um endpoint nginx sobre um banco MySQL. O executor e a topologia Compose devem vir da mesma tag de release que a imagem do servidor; não combine um checkout móvel da branch padrão com uma imagem arbitrária. Em um host limpo com Docker Engine, Docker Compose v2, Docker Buildx, Python 3.11 ou mais recente, uma GitHub CLI com suporte a `gh attestation verify` e acesso a registries públicos, execute:

<!-- docs-example id="single-region-failover-exact-release" -->
```bash
export DW_SERVER_RELEASE=%%artifact.serverGitTag%%
git clone --depth 1 --single-branch --branch "$DW_SERVER_RELEASE" \
  https://github.com/durable-workflow/server.git "server-$DW_SERVER_RELEASE"
cd "server-$DW_SERVER_RELEASE"
export DW_SERVER_IMAGE="durableworkflow/server:%%artifact.serverVersion%%"
scripts/conformance/single-region-failover-published-artifacts.sh \
  --result-dir ./failover-result
```

O executor exige uma tag ou um digest público concreto do servidor, verifica a proveniência assinada da imagem contra a tag de release, baixa cada imagem auxiliar, resolve todas as imagens de execução para digests de repositório e recusa seções build do Compose, montagens do código-fonte do produto, referências de servidor locais ou móveis e imagens do PHP Server 2.x.

O `single-region-failover-result.json` resultante usa o esquema `durable-workflow.v2.single-region-failover.result`. Ele registra as versões exatas de artefatos e ferramentas, a topologia normalizada, as transições de prontidão, os tempos de recuperação medidos e os veredictos de limites, as identidades de workflow, execução, tarefa e agendamento, e as verificações de duplicação e perda para conclusão entre nós, perda de um nó de API, interrupção do banco, perda do lease de um worker e continuidade dos agendamentos após o reinício de todos os nós de API.

Um resultado valida a interrupção e a recuperação visíveis para o motor contra a imagem publicada somente quando passa no controle de evidência da release acima. Um resultado com falha, parcial ou bloqueado pelo executor é evidência de diagnóstico, não validação. Nem mesmo uma referência aprovada transforma o reinício de um contêiner MySQL local em evidência do mecanismo de promoção de um provedor de nuvem. Guarde a evidência do provedor sobre promoção, isolamento, RPO e tempo decorrido junto ao resultado de referência antes de afirmar alta disponibilidade de um serviço gerenciado.

### Acréscimos ao conjunto de recuperação {#recovery-packet-additions}

Uma implantação em cluster pequeno ou com Helm que afirme este contrato DEVE ampliar seu conjunto de recuperação (conforme o [Operator Operating Envelope](/docs/operator-operating-envelope)) com evidência de ensaio para cada classe de evento:

- um failover do banco gerenciado concluído sem perda de gravações confirmadas e dentro do tempo de recuperação limitado acima;
- uma perda de nó de API absorvida pelo balanceador dentro do intervalo de prontidão configurado, sem perda de gravações confirmadas;
- uma perda de worker que preserva a execução durável até o lease expirar, a reivindica após o limite de reparo configurado e a conclui exatamente uma vez;
- um reinício de todos os nós de API que não produz disparos de agendamento duplicados nem deixa nenhum agendamento sem avaliação além do seu `next_fire_at` mais um ciclo.

Enquanto o controle de evidência da release estiver fechado, toda implantação continua com suporte mesmo que seu próprio ensaio passe. Depois que um resultado público com todas as fases aprovadas abrir o controle, uma implantação só passa a ser por conta própria sob este contrato quando sua evidência de ensaio específica do ambiente estiver registrada no conjunto de recuperação do operador e for renovada na cadência publicada pelo Operator Operating Envelope.

### Limites de alegações não suportadas de alta disponibilidade {#boundary-against-unsupported-ha-claims}

O contrato de alta disponibilidade em região única é deliberadamente restrito. O seguinte fica **fora** dele e continua exigindo um projeto com suporte; a própria topologia faz parte do risco do produto:

- topologias de banco ativo/ativo com vários escritores;
- múltiplas regiões ativo/passivo e failover regional automático ou sem intervenção para topologias auto-hospedadas (a [próxima seção](#activepassive-multi-region) mantém a orientação de avaliação);
- replicação síncrona de banco entre regiões (RPO=0);
- filas de tarefas fixadas em uma região e impostas pelo motor como eixo de roteamento;
- validação de Kubernetes gerenciado específica de cada provedor além do contrato de empacotamento do chart publicado;
- promessas amplas de SLA de "cinco noves" ou "zero downtime" além dos tempos de recuperação limitados acima.

O contrato é *recuperação limitada em eventos nomeados*, não uma promessa de disponibilidade que dependa das escolhas de banco, rede e orquestrador do operador. A linguagem comercial ou de SLA para implantações auto-hospedadas NÃO DEVE cruzar essa linha sem validação dedicada.

## Múltiplas regiões ativo/passivo {#activepassive-multi-region}

Múltiplas regiões ativo/passivo é um **guia de avaliação com suporte**, não um contrato por conta própria comprovado dentro do envelope operacional suportado. Use esta seção para revisar uma arquitetura candidata e preparar com o suporte um ensaio específico do seu ambiente antes de depender dela em produção. Cada região continua partindo de um caminho documentado de nó único, cluster pequeno ou chart Helm, mas esses contratos de região única não estabelecem replicação entre regiões, failover, failback, RPO, RTO nem comportamento em split-brain. O material de projeto mais detalhado — autoridade dos dados, premissas de replicação, comportamento de namespaces, filas de tarefas e workers, o runbook de failover e failback, isolamento e compromissos de consistência e latência — está na biblioteca workflow em [`docs/deployment/multi-region.md`](https://github.com/durable-workflow/workflow/blob/main/docs/deployment/multi-region.md) e no servidor independente em [`docs/multi-region-validation.md`](https://github.com/durable-workflow/server/blob/main/docs/multi-region-validation.md). Nenhum ensaio nativo de múltiplas regiões foi publicado ainda.

A forma candidata a avaliar:

- Uma **região ativa** executando o contrato validado de nó único ou cluster pequeno: réplicas nativas do Server atrás de um balanceador, MySQL ou PostgreSQL externo compartilhado como banco durável gravável, o volume de payload compartilhado e workers externos.
- Uma **região standby** com um standby replicado de forma assíncrona do banco de workflow e do volume de payload, nenhum Server em execução e zero ou mais contêineres de Server e workers preparados que permanecem parados até a promoção.
- Um **failover regional** que é trabalho explícito do operador: parar o tráfego de escrita para a região com falha, confirmar o estado da replicação em relação ao RPO publicado, promover o banco standby, executar no novo primário qualquer `schema-upgrade` exigido pela release, iniciar as réplicas do Server na nova região ativa, mudar os endpoints dos workers, mudar o tráfego externo e reconstruir as projeções derivadas. Não existe failover automático entre regiões.
- Um **failback** que executa a mesma sequência no sentido inverso quando a região original volta a operar, com o primário recuperado isolado (revogando o usuário de escrita, rebaixando com `read_only=on`, cortando a replicação ou restaurando de um snapshot sabidamente bom) antes de se reconectar como standby.

Autoridade dos dados e premissas de replicação:

- O banco de workflow é a única fonte de verdade durável e está ligado a uma região: a qualquer momento, exatamente uma região grava nele. O banco da região standby é uma réplica de leitura até a promoção. O objetivo de ponto de recuperação (RPO) é o atraso da replicação assíncrona; o objetivo de tempo de recuperação (RTO) é o tempo de execução do runbook do operador.
- Objetos de payload externos ficam no volume de payload da região. Replique-o junto com o banco e trate um objeto de payload ausente após a promoção como perda de dados dentro do RPO.
- A visibilidade é servida pelo banco da região ativa. Primeiro promova, depois leia.

Comportamento de namespaces, filas de tarefas e registro de workers:

- Namespaces e filas de tarefas ficam armazenados no banco de workflow e sobrevivem à promoção exatamente como estavam no último commit replicado. O motor não os particiona por região.
- Os workers da nova região ativa se registram no endpoint de API local após a promoção. Os registros existentes da região com falha permanecem no banco e expiram pelo caminho normal de expiração de workers.
- Rollouts por build ID e o estado do ciclo de vida das implantações sobrevivem ao failover porque ficam no banco de workflow.

Compromissos de consistência e latência em regime normal:

- Inícios de workflow, sinais e atualizações são confirmados no banco da região ativa; a latência deles é a latência de commit dessa região, e eles são recusados enquanto a autoridade é retirada durante um failover.
- A entrega de tarefas de workflow e de atividade segue o contrato de região única dentro da região ativa.
- Os agendamentos disparam a partir das réplicas do Server na região ativa e ficam pausados enquanto nenhuma réplica está em execução; os disparos retomam a partir das linhas duráveis de agendamento após a promoção.
- Leituras de visibilidade são read-after-write apenas dentro da região ativa; o motor não oferece read-your-writes entre regiões nem RPO=0.

O limite de recuperação de desastres é explícito: este projeto candidato não substitui backups nem evidências. O conjunto de recuperação documentado no [Operator Operating Envelope](/docs/operator-operating-envelope) continua obrigatório, ampliado com o SLO de atraso de replicação, a latência do runbook de promoção, a data do último ensaio de failover bem-sucedido e o procedimento de isolamento do primário recuperado.

Para implantações auto-hospedadas, múltiplas regiões ativo/passivo e ativo/ativo, failover regional automático, replicação síncrona entre regiões (RPO=0), visibilidade ativa entre regiões e filas de tarefas fixadas em uma região como eixo de roteamento imposto pelo motor continuam [com suporte](/docs/support), porque a própria topologia faz parte do risco do produto.

## Contrato de prontidão {#readiness-contract}

Use verificações de integridade e de prontidão:

- `GET /api/health` comprova que o processo está atendendo HTTP.
- `GET /api/ready` informa as verificações de dependências configuradas,
  incluindo conectividade, migrações e prontidão do namespace padrão. Não
  comprova todas as operações SQL de workflows nem a capacidade de escrita disponível.
- `GET /api/cluster/info` comprova que um cliente autenticado consegue descobrir
  a identidade do build, os protocolos do plano de controle e de workers, os
  codecs de payload e as capacidades do servidor.
- `POST /api/worker/register` comprova que workers conseguem se autenticar no
  namespace e na fila de tarefas esperados.

Não mude o tráfego com base apenas em `/api/health`.
