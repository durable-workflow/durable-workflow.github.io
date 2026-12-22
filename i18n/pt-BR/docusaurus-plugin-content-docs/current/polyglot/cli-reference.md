---
sidebar_position: 4
title: Referência de comandos da CLI
description: Referência dos comandos da CLI Durable Workflow, modos estáveis de saída, opções comuns e comportamento de falhas.
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - referência de comandos dw
  - saída da CLI
  - ponte de webhook
  - comando de workflow
---

# Referência de comandos da CLI {#cli-command-reference}

Esta página documenta a interface de comandos `dw` v2 como contrato para
operadores e automação. Use o [guia da CLI](/docs/polyglot/cli) para instalação
e configuração de perfis; use esta página ao conectar scripts, jobs de CI,
runbooks ou agentes de IA a formatos exatos de comando.

Todos os comandos apoiados pelo servidor usam a versão `2` do protocolo do
plano de controle do servidor independente. A CLI valida os manifestos de
protocolo publicados antes de confiar nos campos canônicos de requisição e resposta.

## Opções globais {#global-options}

Comandos apoiados pelo servidor aceitam estas opções, salvo indicação contrária.

| Opção | Significado |
| --- | --- |
| `--server`, `-s` | URL base do servidor. Sobrescreve perfis e variáveis de ambiente nesta invocação. |
| `--namespace` | Namespace de destino. Sobrescreve o namespace do perfil. |
| `--token` | Token bearer desta invocação. Prefira perfis com `--token-env` para automações armazenadas. |
| `--env` | Perfil nomeado de ambiente da CLI. Nomes desconhecidos falham em vez de usar fallback. |
| `--output=table\|json\|jsonl` | Contrato de saída. `table` é legível por pessoas, `json` é um documento JSON e `jsonl` é um objeto JSON por linha para comandos de listagem. |
| `--json` | Alias local de saída JSON nos comandos que o expõem. |

Comandos que aceitam payloads do chamador usam um contrato compartilhado de entrada:

| Opção | Significado |
| --- | --- |
| `--input`, `-i` | Documento de entrada inline. |
| `--input-file` | Lê entrada de um arquivo ou `-` para stdin. Mutuamente exclusivo com `--input`. |
| `--input-encoding=json\|raw\|base64` | Decodifica entrada como JSON, passa texto bruto como um argumento ou decodifica base64 como um argumento. Padrão `json`. |

Entrada JSON para inícios de workflow, sinais, consultas, atualizações,
agendamentos e conclusões de atividade representa o array de argumentos
posicionais v2. Entradas raw e base64 tornam-se um argumento posicional para
que o servidor ainda receba o array canônico `input`.

## Conexão e diagnósticos {#connection-and-diagnostics}

| Comando | Finalidade | Opções importantes |
| --- | --- | --- |
| `dw --version` | Imprime a identidade de build da CLI. Quando `DW_ENV` ou `DURABLE_WORKFLOW_SERVER_URL` seleciona um destino, também faz uma breve sondagem de compatibilidade. | `-V`, `--version` |
| `dw server:health` | Verifica saúde e acesso autenticado ao servidor. | opções globais, `--json` |
| `dw server:info` | Mostra versão do servidor, manifesto de topologia de papéis, manifestos de protocolo, contrato de requisições, protocolo de workers, fatos da frota e metadados de compatibilidade. | opções globais, `--json` |
| `dw doctor` | Explica o estado resolvido de perfil/servidor/token/TLS, avisos remotos de compatibilidade e próximos passos. | opções globais, `--json` |
| `dw debug workflow <workflow-id>` | Captura diagnóstico de execução presa: estado, tarefas pendentes, fatos da fila, falhas e metadados de compatibilidade. | `--run-id`, opções globais, `--json` |
| `dw server:start-dev` | Executa um Server de desenvolvimento local embutido no `dw`, com SQLite incluído. Não exige PHP, Docker nem uma instalação separada do Server. | `--port` (padrão `8080`; `0` escolhe uma porta livre), `--host` (somente loopback, padrão `127.0.0.1`), `--data-dir`, `--token-file`, `--token`, `--db=sqlite` |
| `dw scaffold worker`, `dw scaffold client` | Escreve, em bash ou Python, um [script que não precisa de SDK](#scaffold). | `--lang=bash\|python`, `--kind=activity\|workflow`, `--type`, `--queue`, `--out`, `--force` |
| `dw watch workflow <workflow-id>` | Consulta um workflow até estado terminal ou limite de polling configurado. | `--run-id`, `--interval`, `--max-polls`, opções globais |
| `dw upgrade` | Substitui o binário independente `dw` em execução por um release mais novo (ou fixado). Recusa reescrever instalações no vendor do Composer e no cellar do Homebrew. | `--tag`, `--dry-run`, `--force`, `--output=table\|json` |

Use `server:info` para validar o formato do contrato, `doctor` para explicar
por que uma CLI não se comunica com um servidor e `debug workflow` quando o
suporte precisar de uma captura de execução legível por máquina.

### Server de desenvolvimento local {#local-development-server}

`dw server:start-dev` executa um Durable Workflow Server e um banco SQLite
incluído, compilados dentro do `dw`. Inicie-o de qualquer diretório; PHP,
Docker, Redis, uma instalação separada do Server e downloads de runtime não são
necessários. Ele cria seu schema e o namespace `default`, e executa seus
próprios temporizadores e tarefas de manutenção. Seus workers do SDK continuam
executando o código de workflows e atividades separadamente. Use-o apenas para
desenvolvimento local; para qualquer ambiente compartilhado, execute um Server
publicado.

```bash
dw server:start-dev
dw server:start-dev --port=9000 --data-dir=./workflow-data
```

| Opção | Padrão | Comportamento |
| --- | --- | --- |
| `--host` | `127.0.0.1` | Endereço de escuta. Somente `127.0.0.1`, `::1` e `localhost` são aceitos. |
| `--port`, `-p` | `8080` | Porta de escuta. `--port=0` escolhe uma porta livre. |
| `--data-dir` | `dev-server` ao lado do arquivo de configuração da CLI | Diretório que guarda o banco SQLite e o armazenamento de payloads. |
| `--token-file` | nenhum | Lê um token bearer personalizado de um arquivo privado, ou do stdin redirecionado com `--token-file=-`. |
| `--token` | `dev-token` | Token bearer personalizado na linha de comando. Outros usuários locais podem lê-lo na lista de processos, por isso prefira `--token-file`. |
| `--db` | `sqlite` | Driver de banco incluído. `sqlite` é o único valor. |

Ao iniciar, o comando mostra o endereço em que está escutando, por exemplo
`Durable Workflow development Server listening on http://127.0.0.1:8080`, e o
diretório de dados. Com `--port=0`, essa linha mostra a porta escolhida. Com o
token padrão, ele também mostra um comando `dw env:set` pronto para executar
com esse endereço. Conecte-se de outro terminal:

```bash
dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default
dw doctor
```

Os dados persistem entre execuções. Com o local padrão dos perfis, o diretório
de dados é `~/.config/dw/dev-server`; ele segue `XDG_CONFIG_HOME` e
`DW_CONFIG_HOME` como o arquivo de perfis. Apenas um Server de desenvolvimento
pode usar um diretório de dados por vez. Um diretório de dados de um `dw` mais
antigo é atualizado no local na primeira inicialização, e um gravado por um
`dw` mais novo é recusado. Ctrl+C ou SIGTERM para o Server e mantém os dados.

A autenticação está sempre ativa. O token padrão é `dev-token`. Um token
personalizado de `--token` ou `--token-file` nunca é exibido, e os erros citam o
arquivo de token, mas não seu conteúdo. Crie o arquivo de token com permissões
apenas para o dono:

```bash
(umask 077; printf '%s\n' "$DEV_TOKEN" > ./dev.token)
dw server:start-dev --port=0 --token-file=./dev.token
printf '%s\n' "$DEV_TOKEN" | dw server:start-dev --token-file=-
```

O arquivo de token contém apenas o token em uma linha, como texto UTF-8; uma
quebra de linha final é ignorada. Escreva a forma para stdin como
`--token-file=-`, porque `--token-file -` é lido como valor ausente.

O comando se recusa a iniciar, com código de saída 2, quando:

- `--host` não é um endereço de loopback, ou `--db` não é `sqlite`;
- `--token` e `--token-file` são informados juntos, ou o token está vazio;
- `--token-file=-` é usado enquanto o stdin é um terminal, que exibiria o token;
- o arquivo de token não é um arquivo comum ou, no Unix, pertence a outro
  usuário ou tem algum bit de permissão de grupo ou de outros (use `chmod 600`);
- o arquivo de token não é UTF-8 válido, começa com uma marca de ordem de bytes,
  tem mais de 4096 bytes, ou contém mais de uma linha ou espaços ao redor.

Problemas de token são recusados antes de qualquer diretório de dados ou banco
ser criado. O comando também recusa um diretório de dados em uso por outro
Server de desenvolvimento, ou que seja compartilhado, vinculado ou substituído.
As [notas da versão 2.15.0 da CLI](https://github.com/durable-workflow/cli/releases/tag/2.15.0)
listam todas as regras do arquivo de token.

Versões do `dw` anteriores à 2.9.0 têm um `server:start-dev` diferente: ele
executa `php artisan serve` em um projeto Laravel existente e configurado, e
exige PHP no `PATH`. Atualize o `dw` com o [guia da CLI](/docs/polyglot/cli)
para usar o Server de desenvolvimento descrito aqui.

Para um Durable Workflow Server independente com imagens publicadas, siga o
[início rápido de serviço](/docs/quickstart).

### Informações do servidor e topologia de papéis {#server-info-and-role-topology}

`dw server:info` é a interface CLI de `GET /api/cluster/info`. No modo tabela,
inclui uma seção `Topology:` que resume o contrato publicado para o nó que respondeu:

- `Supported Shapes` e `Current Shape` identificam formatos válidos de
  implantação e qual este nó está servindo agora.
- `Current Process Class` e `Current Roles` nomeiam classe de processo e
  conjunto de papéis do nó que respondeu.
- `Matching Role`, `Matching Partitions` e `Matching Backpressure` expõem
  formato do matching, responsabilidade pelo despertar, modo de despacho e
  primitivas de partição que determinam a reserva de trabalho pronto.
- `Matching Discovery Limits` resume o contrato numérico congelado do matching:
  `poll_batch_cap`, `availability_ceiling_seconds`, `wake_signal_ttl_seconds`,
  `workflow_task_lease_seconds` e `activity_task_lease_seconds`, permitindo
  verificar a implantação contra o contrato documentado sem procurar no código do pacote.
- `Current Write Boundaries` lista as superfícies de escrita durável atualmente
  controladas pelos papéis deste nó.
- `Scaling Boundaries` e `Failure Domains` informam qual fator de carga ou
  primeiro sinal de falha esperar para cada papel.

Use `--output=json` quando scripts precisarem do manifesto bruto.
`topology.schema` e `topology.version` fixam a revisão do contrato para
detectar divergências de formato; `topology.execution_mode` informa o modo de
despacho servido pelo nó. Os campos estáveis de máquina ficam em `topology`,
incluindo `supported_shapes`, `current_shape`, `current_process_class`,
`current_roles`, `matching_role`, `role_catalog`, `authority_boundaries`,
`authority_surfaces`, `supported_topologies`, `scaling_boundaries` e
`failure_domains`. O bloco `topology.matching_role` também publica
`partition_primitives` e `backpressure_model` para scripts verificarem os
eixos de roteamento usados na descoberta de tarefas prontas sem interpretar
prosa. `topology.matching_role.discovery_limits` expõe o contrato numérico
congelado do matching: `poll_batch_cap`, `availability_ceiling_seconds`,
`wake_signal_ttl_seconds`, `workflow_task_lease_seconds` e
`activity_task_lease_seconds`, permitindo fixar os números do pacote workflow
sem extrair dados de uma seção para pessoas.

```bash
dw server:info --output=json \
  | jq '.topology | {current_shape, current_process_class, current_roles, matching_role, scaling_boundaries, failure_domains}'
```

Para o significado dos campos, veja
[Topologia de papéis do Server](/docs/polyglot/server-role-topology).

### Informações do servidor e saúde da coordenação {#server-info-and-coordination-health}

`dw server:info` também publica o veredito de segurança de rollout de todos os
namespaces para ler a saúde da coordenação sem uma interface de saúde
separada. No modo tabela, a CLI exibe `Coordination Health:` sob `Topology:`.
Em `--output=json`, os mesmos dados ficam em `coordination_health`, com estes
campos estáveis de máquina:

- `coordination_health.schema` e `coordination_health.version` fixam a revisão do contrato.
- `coordination_health.namespace_scope` informa se o veredito cobre um namespace ou a frota inteira.
- `coordination_health.status` e `coordination_health.http_status` informam o
  veredito geral e o bloqueio HTTP aplicado à prontidão.
- `coordination_health.generated_at` registra quando o snapshot foi obtido.
- `coordination_health.categories` resume contagens por categoria (como `correctness`, `safety`, `routing`).
- `coordination_health.warning_checks` e `coordination_health.error_checks`
  listam nomes das verificações que levaram a aviso ou erro para scripts
  decidirem pelos pontos de falha.
- `coordination_health.checks[]` é o array de detalhes por verificação, em que
  cada entrada fixa `name`, `status`, `category` e `message` usados para
  explicar degradação. O inventário congelado sempre inclui
  `worker_compatibility`, `task_transport`, `routing_health`,
  `durable_resume_paths`, verificações de projeção/agendador e `activity_path`.
  `activity_path` é a contraparte de atividades de `task_transport`: apresenta
  execuções cujos prazos schedule-to-start, start-to-close, schedule-to-close
  ou heartbeat passaram sem aplicação, além do backlog sustentado de novas
  tentativas de atividades. Renomear `activity_path` é alteração de protocolo.

```bash
dw server:info --output=json \
  | jq '.coordination_health | {status, http_status, namespace_scope, warning_checks, error_checks}'
```

Para o contrato de prontidão subjacente, veja a
[Referência da API do Server](/docs/polyglot/server-api-reference).

### Autoatualização {#self-upgrade}

`dw upgrade` baixa o artefato da plataforma correspondente do release GitHub
de `durable-workflow/cli`, verifica-o com o `SHA256SUMS` do release e substitui
o binário somente se o checksum corresponder. Use `--tag` para fixar uma tag,
`--dry-run` para resolver o release de destino e imprimir URLs sem baixar e
`--force` para baixar e substituir mesmo se as versões atual e de destino coincidirem.

O comando recusa reescrever instalações gerenciadas por outra ferramenta.
A saída JSON usa um campo estável `status` para a automação decidir sem interpretar prosa:

| `status` | Significado |
| --- | --- |
| `upgraded` | Binário substituído por `target_version`. |
| `noop` | `current_version` já corresponde a `target_version`; `--force` ignora isso. |
| `dry-run` | `--dry-run` resolveu `target_version`, `asset_url` e `checksum_url` sem baixar. |
| `refused` | Tipo de instalação não é binário de release independente (vendor Composer ou cellar Homebrew), ou não há artefato publicado para a plataforma. |
| `permission-denied` | O diretório de instalação não é gravável; o payload inclui um `hint` com o próximo passo recomendado. |
| `error` | Erro de busca do catálogo de releases, divergência de checksum ou erro de filesystem. |

Nas recusas, `installation.kind` identifica a ferramenta responsável
(`composer-vendor`, `homebrew`, `binary` ou `unknown`), e `reason` nomeia o
responsável correto a usar. Apenas um PHAR 2.x, executando seu próprio código
2.x, informa `phar`. Para automação pública sem código-fonte,
reinstale um release fixado por `https://durable-workflow.com/install.sh`;
para Homebrew gerenciado pelo tap, use `brew upgrade durable-workflow/tap/dw`.

## Perfis de ambiente {#environment-profiles}

Perfis ficam em `~/.config/dw/config.json` ou
`$XDG_CONFIG_HOME/dw/config.json` quando definido. Defina `DW_CONFIG_HOME` para
isolar um diretório de perfis de teste ou CI.

| Comando | Finalidade | Opções importantes |
| --- | --- | --- |
| `dw env:set <name>` | Cria ou atualiza um perfil nomeado. | `--server`, `--namespace`, `--token-env`, `--token`, `--tls-verify=true\|false`, `--profile-output=table\|json\|jsonl`, `--make-default`, `--json` |
| `dw env:list` | Lista perfis com tokens literais ocultos por padrão. | `--show-token`, `--json`, `--output=jsonl` |
| `dw env:show [name]` | Mostra um perfil, usando o atual por padrão. | `--show-token`, `--json` |
| `dw env:use <name>` | Define o perfil padrão. Nomes desconhecidos falham. | `--json` |
| `dw env:delete <name>` | Exclui um perfil. | `--json` |

Prefira `--token-env=NAME` em produção para manter segredos no ambiente de
runtime, não no arquivo de perfil.

## Comandos de workflow {#workflow-commands}

| Comando | Finalidade | Opções importantes |
| --- | --- | --- |
| `dw workflow:start` | Inicia um workflow pelo plano de controle. | `--type`, `--workflow-id`, `--business-key`, `--task-queue`, `--duplicate-policy`, `--memo`, `--search-attr key=value`, `--execution-timeout`, `--run-timeout`, `--wait`, opções de entrada, `--json` |
| `dw workflow:list` | Lista instâncias de workflow. | `--type`, `--status`, `--query`, `--limit`, opções globais de saída |
| `dw workflow:describe <workflow-id>` | Descreve a execução atual ou selecionada. | `--run-id`, `--follow`, `--json` |
| `dw workflow:list-runs <workflow-id>` | Lista execuções de uma instância. | `--json` |
| `dw workflow:show-run <workflow-id> <run-id>` | Mostra uma execução. | `--follow`, `--json` |
| `dw workflow:history <workflow-id> <run-id>` | Lê eventos do histórico da execução. | `--follow`, `--page-size`, `--json` |
| `dw workflow:history-export <workflow-id> <run-id>` | Exporta o pacote de histórico da execução. Payloads externos permanecem como referências. | `--output-file`, opções globais |
| `dw workflow:history-archive <workflow-id> <run-id> <directory>` | Grava um arquivo autossuficiente verificado de uma execução encerrada, incluindo os bytes de cada payload externo (Server native). | `--hold-ttl`, `--json`, opções globais |
| `dw workflow:history-archive-check <directory>` | Verifica um arquivo de histórico apenas a partir dos arquivos que o compõem. | `--json` |
| `dw workflow:signal <workflow-id> <signal-name>` | Envia um sinal. | `--request-id`, `--run-id`, opções de entrada, `--json` |
| `dw workflow:query <workflow-id> <query-name>` | Executa consulta de workflow somente leitura. | `--run-id`, opções de entrada, `--json` |
| `dw workflow:update <workflow-id> <update-name>` | Envia ou executa uma atualização. | `--wait=accepted\|completed`, `--request-id`, `--run-id`, opções de entrada, `--json` |
| `dw workflow:update-outcome <workflow-id> <update-id>` | Ler o resultado retido de uma atualização sem enviá-la novamente. | `--wait=accepted\|completed`, `--wait-timeout`, `--json` |
| `dw workflow:cancel [workflow-id]` | Fecha um workflow ou lote selecionado como cancelado; não executa limpeza no código do workflow. | `--reason`, `--run-id`, `--all-matching`, `--type`, `--status`, `--limit`, `--yes`, `--json` |
| `dw workflow:terminate <workflow-id>` | Força a terminação de um workflow. | `--reason`, `--run-id`, `--json` |
| `dw workflow:repair <workflow-id>` | Pede ao servidor para reparar uma execução presa ou retentável. | `--json` |
| `dw workflow:redrive <workflow-id> <run-id>` | Continuar uma execução com falha em uma nova execução que reutiliza os passos concluídos. Veja [Fazer redrive de uma execução com falha](../failures-and-recovery.md#redrive). | `--request-id`, `--json` |
| `dw workflow:archive <workflow-id>` | Arquiva uma execução fechada. | `--reason`, `--json` |

Exemplos:

```bash
dw workflow:start \
  --type=App\\Workflows\\ProcessOrder \
  --workflow-id=order-123 \
  --task-queue=payments \
  --input='["order-123"]' \
  --json

dw workflow:update order-123 approve --wait=completed --input='["manager"]'
dw workflow:cancel --all-matching='WorkflowType = "ImportJob"' --limit=25 --yes
```

`workflow:start`, `workflow:signal`, `workflow:query` e `workflow:update`
validam campos canônicos pelo contrato de requisições publicado pelo servidor.
Aliases legados não canônicos são rejeitados antes de enviar a requisição.

### Repetir um sinal ou uma atualização {#retry-a-signal-or-update}

`workflow:signal` e `workflow:update` enviam uma chave de comando como
`request_id` no corpo: o valor de `--request-id` ou uma chave `cli-signal-…` ou
`cli-update-…` gerada por invocação. A CLI envia cada comando uma única vez e
nunca o reenvia. Após uma resposta perdida, a chave usada é exibida e aparece em
`request_id` no envelope de erro JSON. Repita o mesmo comando com o mesmo
`--request-id`, o mesmo nome, a mesma entrada e o mesmo `--run-id`:

```bash
dw workflow:signal order-123 approve --input='["Grace"]' --request-id=approve-order-123
```

No Server nativo 3.9.2 e posteriores, a repetição retorna o recibo original
(`Retained: yes`) e não registra nada. Com a CLI 2.11.0 e posteriores:

- A mesma chave com nome, entrada ou destino de execução diferentes termina com
  o código `9` (`request_id_conflict`).
- Uma chave que corresponde a uma identidade legada ambígua termina com o
  código `10` (`request_id_ambiguous`).
- Um recibo legado exibe `Intent Verified: no (legacy receipt; ...)`. Ele é a
  admissão original, não uma prova de que a entrada da repetição corresponde a
  ele.

Nenhuma das recusas registra algo; não as repita sem alterações. A CLI 2.10.0 e
anteriores terminam com o código `2` para ambas as recusas. As chaves têm de 1
a 255 caracteres Unicode e são comparadas exatamente. Consulte
[chaves de comando de sinais e atualizações](./server-api-reference.md#command-keys)
para o contrato do Server.

### Ler o resultado de uma atualização {#read-update-outcome}

A CLI 2.8 e versões posteriores podem ler uma atualização aceita pelo seu
`update_id` quando o Server anuncia `capabilities.update_outcome_reads`
(nativo 3.6.0 ou posterior). Use o ID do recibo de aceitação:

```bash
dw workflow:update-outcome order-123 "$UPDATE_ID"
dw workflow:update-outcome order-123 "$UPDATE_ID" --wait=completed --wait-timeout=30
```

O padrão `--wait=accepted` responde imediatamente. Uma atualização aceita que
ainda não terminou continua pendente, inclusive quando a espera expira. Uma
atualização concluída pode ter um resultado null. `--json` retorna o recibo
validado. Use seu `update_status` para distinguir esses casos. Cada invocação
faz uma leitura do resultado e nunca envia a atualização novamente.

`--wait-timeout` exige `--wait=completed` e um inteiro de pelo menos um segundo.
Uma atualização que falhou sai com código 2. Um ID desconhecido ou removido sai
com 5, o que não prova que a atualização nunca foi aceita. Um Server sem a
capacidade, incluindo PHP Server 2.x, sai com 8 antes de enviar uma requisição
de resultado.

### Arquivos de histórico {#history-archives}

`dw workflow:history-archive` (dw 2.13.0 ou posterior, Server native
3.0.3 ou posterior, credencial de administrador) grava uma execução
encerrada em um diretório. Ele usa as rotas do Server de exportação de
histórico, busca de payloads externos e bloqueio de backup. O diretório contém a exportação de histórico do
Server, os bytes exatos de cada payload externo referenciado pela exportação,
um `manifest.json` com o codec, o tamanho e o SHA-256 de cada objeto, e um
`receipt.json`.

A cópia funciona assim:

1. O dw adquire o bloqueio de backup de payloads externos do Server, para que
   nenhum payload seja removido durante a cópia.
2. O dw busca cada objeto uma vez e confere seu tamanho e digest.
3. O dw verifica o diretório inteiro a partir do disco.
4. O dw confirma que o bloqueio nunca expirou.
5. Só então o dw grava o recibo.

O bloqueio é liberado em todos os caminhos. Isso inclui Ctrl-C (código de saída
130) e, no Unix, SIGTERM (código de saída 143). Nenhum recibo é gravado após um
sinal.

`--hold-ttl` define a duração do bloqueio em segundos: 900 por padrão, de 60 a
3600. Cada objeto precisa chegar dentro da metade dessa duração, então aumente o
valor para objetos grandes.

O comando informa um de três resultados:

| Resultado | Código de saída | Significado |
| --- | --- | --- |
| `verified` | 0 | O arquivo está completo. |
| `incomplete` | 1 | Nenhum recibo foi gravado. Execute o mesmo comando novamente para retomar. |
| `refused` | 2 | Nada foi copiado. A execução está aberta, limpa ou ocultada, seu histórico tem uma lacuna de sequência, ou ela contém uma referência que o transporte do runtime não consegue buscar. |

Outros backups usam o mesmo bloqueio, então uma cópia é recusada com HTTP 409
(código de saída 2) enquanto outro o mantém; tente novamente mais tarde. Um
token sem permissão de administrador recebe HTTP 403 (código de saída 4), e nada
é copiado. Um Server sem a rota do bloqueio de backup, ou um `--hold-ttl`
inválido, termina com o código 1. Os demais erros de conexão, autenticação e do
Server mantêm seus códigos de saída habituais.

`dw workflow:history-archive-check <directory>` não precisa de Server. Ele lê
cada arquivo de volta e informa `verified`, `incomplete` com uma constatação
codificada para cada verificação que falhou, ou `refused`.

O Server native 3.30.0 adiciona apenas um verificador offline,
`durable-workflow-server history-archive verify <directory>`, de que o
`dw workflow:history-archive` não precisa. O verificador lê
apenas o diretório, imprime o relatório JSON e só termina com 0 quando o
resultado é `verified`.

Um arquivo cobre apenas a execução selecionada. Ele não é um backup do banco de
dados. É gravado sem criptografia, e seu ciclo de vida é responsabilidade da
aplicação. O formato, o escopo e os códigos de constatação estão no
[guia de arquivos de histórico](https://github.com/durable-workflow/server/blob/main/docs/history-archives.md)
do Server.

## Inspeção de chamadas de serviço {#service-call-inspection}

Use `dw service-call:describe <endpoint> <service> <operation> <call-id>` para
inspecionar uma chamada Nexus durável no namespace do endpoint. Por exemplo,
`dw service-call:describe billing invoices create call-42 --namespace=shared --json`
retorna a resposta completa do Server.

A resposta preserva chamador original e destino vinculado, prazo da chamada,
status, resultado, registros de tentativas, falha tipada e referências retidas
de payload. Resultados bem-sucedidos permanecem em valores Avro sem perdas
`result_envelope`. Uma chamada aceita ou iniciada ainda está pendente, não é
um resultado concluído com sucesso.

O comando faz um único GET. Não solicita nova tentativa, cancelamento ou
download de objeto externo. O Server pode reconciliar uma chamada com o
resultado terminal de seu workflow vinculado ao atender a leitura. Aplicam-se
a autorização do namespace e todos os seletores de endpoint, serviço, operação e chamada.

## Comandos de adaptadores de ponte {#bridge-adapter-commands}

Comandos de ponte são ferramentas limitadas de entrada e transferência para
eventos de integração. Chamam a interface de adaptadores do servidor e
retornam o formato `durable-workflow.v2.bridge-adapter-outcome.contract` em
JSON. Não executam código de workflow nem controlam suas transições de estado.

| Comando | Finalidade | Opções importantes |
| --- | --- | --- |
| `dw bridge:webhook <adapter>` | Envia um evento de ponte de webhook que inicia, sinaliza ou atualiza um workflow pelo plano de controle. | `--action=start_workflow\|signal_workflow\|update_workflow`, `--idempotency-key`, `--target`, opções de entrada, `--correlation`, `--json` |

Exemplos:

```bash
dw bridge:webhook stripe \
  --action=start_workflow \
  --idempotency-key=stripe-event-1001 \
  --target='{"workflow_type":"orders.fulfillment","task_queue":"external-workflows","business_key":"order-1001"}' \
  --input='{"order_id":"order-1001"}' \
  --json

dw bridge:webhook pagerduty \
  --action=signal_workflow \
  --idempotency-key=pd-event-3003 \
  --target='{"workflow_id":"wf-remediation-42","signal_name":"incident_escalated"}' \
  --input='{"severity":"critical"}'
```

Use os campos de resultado da ponte em vez de inferir comportamento apenas do
status HTTP. `outcome`, `reason`, `control_plane_outcome`, `idempotency_key`
e o resumo `target` com dados sensíveis ocultos são o contrato de automação
para duplicatas, falhas de roteamento, payloads malformados e transferências aceitas.

## Comandos de agendamento {#schedule-commands}

| Comando | Finalidade | Opções importantes |
| --- | --- | --- |
| `dw schedule:create` | Cria um agendamento. | `--schedule-id`, `--workflow-type`, `--cron`, `--interval`, `--task-queue`, `--timezone`, `--execution-timeout`, `--run-timeout`, `--overlap-policy`, `--jitter`, `--max-runs`, `--paused`, `--note`, opções de entrada, `--json` |
| `dw schedule:list` | Lista agendamentos. | `--status`, `--type`, `--query`, `--limit`, `--next-page-token`, `--json` |
| `dw schedule:describe <schedule-id>` | Descreve um agendamento. | `--json` |
| `dw schedule:update <schedule-id>` | Atualiza especificação ou entrada do workflow. | opções de criação de agendamento, opções de entrada, `--json` |
| `dw schedule:pause <schedule-id>` | Pausa um agendamento. | `--note`, `--json` |
| `dw schedule:resume <schedule-id>` | Retoma um agendamento. | `--note`, `--json` |
| `dw schedule:trigger <schedule-id>` | Dispara um agendamento imediatamente. | `--overlap-policy`, `--json` |
| `dw schedule:backfill <schedule-id>` | Preenche retroativamente uma janela de tempo. | `--start-time`, `--end-time`, `--overlap-policy`, `--json` |
| `dw schedule:delete <schedule-id>` | Exclui um agendamento. | `--json` |

Use `--cron` ou `--interval` ao criar agendamentos por intervalo. Use
`--paused` para registrar na implantação sem iniciar trabalho ainda.

### Filtrar e paginar agendamentos {#schedule-list-filters}

`dw schedule:list` retorna uma página filtrada no namespace resolvido. Omitir `--namespace` seleciona apenas o namespace padrão resolvido, não todos os namespaces. Status, tipo de workflow e predicados de visibilidade se combinam com `AND`. A [qualificação dos artefatos publicados normais de CLI e PHP Server](https://github.com/durable-workflow/durable-workflow.github.io/issues/402#issuecomment-6370122227) verifica essas opções.

| Opção da CLI | Parâmetro de consulta do Server | Significado |
| --- | --- | --- |
| `--status` | `status` | `active` ou `paused`. |
| `--type` | `workflow_type` | Tipo exato de workflow. |
| `--query` | `query` | Expressão de visibilidade de agendamentos. |
| `--limit` | `page_size` | Tamanho de página de 1 a 200, padrão 50. |
| `--next-page-token` | `next_page_token` | Token opaco de continuação da resposta anterior. |

Em um namespace `production` existente com o atributo keyword `Region` registrado, liste os agendamentos pausados de `orders.rollup` na região `eu` e na fila de tarefas `orders`:

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json
```

Leia `next_page_token` na resposta JSON e atribua esse valor a `NEXT_PAGE_TOKEN`. Repita o mesmo namespace e os mesmos filtros para a próxima página:

```bash
dw schedule:list --namespace=production --status=paused --type=orders.rollup \
  --query='Region = "eu" AND TaskQueue = "orders"' --limit=25 --json \
  --next-page-token="$NEXT_PAGE_TOKEN"
```

Os tokens pertencem ao namespace e à seleção de filtros. Reinicie sem token após alterar filtros ou receber uma recusa por cursor obsoleto. Cada chamada lê uma página atual, não um snapshot fixo. Consulte as [restrições e os motivos de recusa da API de listagem de agendamentos](/docs/polyglot/server-api-reference#schedule-list-filters) para ver a gramática aceita e os campos da resposta.

## Comandos de workers e filas de tarefas {#worker-and-task-queue-commands}

| Comando | Finalidade | Opções importantes |
| --- | --- | --- |
| `dw worker:register [worker-id]` | Registra worker com metadados de capacidade e compatibilidade e imprime seu [token de registro](#worker-registration-token). | `--task-queue`, `--runtime`, `--sdk-version`, `--build-id`, `--workflow-type`, `--activity-type`, `--max-workflow-tasks`, `--max-activity-tasks`, `--capability`, `--json` |
| `dw worker:list` | Lista workers. | `--task-queue`, `--status`, opções globais de saída |
| `dw worker:describe <worker-id>` | Descreve um worker. | `--json` |
| `dw worker:heartbeat <worker-id>` | Informa que um worker registrado está ativo, para que ele não fique obsoleto, uma vez ou a cada `--interval` segundos até ser interrompido. | `--interval`, `--registration-token`, `--json` |
| `dw worker:deregister <worker-id>` | Remove o registro de um worker. | `--json` |
| `dw task-queue:list` | Lista filas ativas e status de admissão. | opções globais de saída |
| `dw task-queue:describe <queue>` | Descreve capacidade de workers, leases, orçamentos de despacho e capacidade pendente de consultas. | `--json` |
| `dw task-queue:build-ids <queue>` | Inspeciona estado das coortes por build id e status de rollout de uma fila. | `--json` |
| `dw task-queue:drain <queue>` | Marca uma coorte como drenando para parar de reservar novas tarefas. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:resume <queue>` | Limpa uma drenagem anterior para voltar a reservar trabalho. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retirement <queue>` | Mostra o que ainda impede a retirada de uma coorte de build ou da fila inteira, com contagens, amostras e passos de recuperação. Somente leitura. | `--build-id <value>`, `--unversioned`, `--json` |
| `dw task-queue:retire <queue>` | Retira uma coorte de build ou a fila inteira somente quando nada depende dela; uma recusa não altera nada. | `--build-id <value>`, `--unversioned`, `--expected-revision <revision>`, `--json` |
| `dw task-queue:pause-activities <queue>` | Retém o despacho de novas atividades em uma fila de tarefas até que seja retomado. | `--reason <text>`, `--json` |
| `dw task-queue:resume-activities <queue>` | Retoma o despacho de atividades em uma fila de tarefas pausada. | `--json` |
| `dw task-queue:activity-dispatch <queue>` | Mostra se o despacho de atividades está pausado, e quem o pausou ou retomou, quando e por quê. | `--json` |

Os comandos de fila são a visão operacional preferida para diagnósticos de
limitação, capacidade e ausência de workers. Veja
[Admissão de filas de tarefas](/docs/polyglot/task-queue-admission) para a
política do servidor e [Rollout por build id de workers](/docs/polyglot/worker-build-id-rollout)
para o ciclo completo de transição de sem versão para versionado, canário,
drenagem e rollback.

`dw task-queue:drain` e `dw task-queue:resume` exigem `--build-id <value>`
para uma coorte específica ou `--unversioned` para workers registrados sem
`build_id`. Combinar ambos falha rapidamente com erro de opção inválida.
Ambos são idempotentes: drenagens repetidas não alteram `drained_at`, e
retomar uma coorte já ativa não faz nada.

`dw task-queue:retirement` e `dw task-queue:retire` (CLI 2.12.0 e posteriores) inspecionam e retiram uma coorte de build (`--build-id <value>` ou `--unversioned`) ou, sem nenhuma das duas opções, todas as coortes da fila:

```bash
dw task-queue:retirement orders --build-id build-2026.04.20-a3f
dw task-queue:retire orders --build-id build-2026.04.20-a3f --expected-revision=sha256:...
```

A inspeção é somente leitura. Quando o alvo pode ser retirado, ela imprime o comando `dw task-queue:retire` correspondente, vinculado à revisão de inventário inspecionada. O servidor repete a verificação ao retirar. Uma retirada recusada é HTTP 409 e não altera nada: o `dw` mostra cada bloqueio com seu passo de recuperação e termina com o código `2`. Os dois comandos precisam de um servidor que anuncie `capabilities.worker_build_retirement` (servidor nativo 3.14.0 ou posterior); com qualquer outro servidor, o `dw` termina com o código `8` antes de enviar a requisição. Veja [Retirar um build ou uma fila](/docs/polyglot/worker-build-id-rollout#retire-a-build-or-queue) para o fluxo completo.

`dw task-queue:pause-activities`, `dw task-queue:resume-activities` e
`dw task-queue:activity-dispatch` (CLI 2.7.0 e posteriores) pausam, retomam e
mostram o despacho de atividades em uma fila de tarefas do namespace
selecionado, por exemplo durante uma queda de um serviço externo:

```bash
dw task-queue:pause-activities orders --reason='payments vendor outage'
dw task-queue:activity-dispatch orders
dw task-queue:resume-activities orders
```

Enquanto uma fila está pausada, nenhuma tarefa de atividade nela recebe lease.
Tarefas prontas continuam prontas e mantêm a contagem de tentativas,
atividades já em execução terminam e os prazos de atividade continuam
correndo, então um timeout schedule-to-start ou schedule-to-close ainda
dispara. Tarefas de workflow, sinais, queries e updates são entregues como
antes. `--reason` aceita até 1000 caracteres. Pausar e retomar são
idempotentes: `--json` retorna o `outcome` do Server (`paused`,
`already_paused`, `resumed` ou `not_paused`) com o estado `activity_dispatch`.
Uma pausa não é uma drenagem de build-id: para parar os workers de um build,
use `dw task-queue:drain`.

Os três comandos exigem um Server que anuncie
`capabilities.task_queue_activity_dispatch_pause` (Server nativo 3.8.0 ou
posterior). Em qualquer outro Server, incluindo o Server PHP 2.x publicado, o
`dw` sai com o código `8` antes de enviar a requisição.
`dw task-queue:describe` e `dw task-queue:list` mostram o estado do despacho
de atividades quando o Server o informa.

## Workers e clientes sem SDK {#scaffold}

`dw scaffold` escreve um pequeno worker ou cliente para um lugar em que um SDK
não cabe, como um cron job, um passo de CI ou um contêiner mínimo. Ele exige o
`dw` 2.39.0 ou posterior:

```bash
# A worker for the activity type greet
dw scaffold worker --kind=activity --type=greet --queue=demo

# A worker for the workflow type greeting, which runs greet and returns its result
dw scaffold worker --kind=workflow --type=greeting --queue=demo

# A script that starts greeting, reads its result, and sends signals, updates and messages
dw scaffold client --type=greeting --queue=demo
```

Inicie os dois workers e depois execute o workflow:

```bash
dw server:start-dev            # in its own terminal
./greet-activity-worker.sh     # in its own terminal
./greeting-workflow-worker.sh  # in its own terminal

./client.sh start hello-1 '["Ada"]'
./client.sh result hello-1     # "Hello, Ada!"
```

| Opção | Significado |
| --- | --- |
| `--lang` | `bash` (padrão) ou `python`. Os nomes dos arquivos Python usam underscores, como `greet_activity_worker.py`. |
| `--kind` | O que um worker executa: `activity` ou `workflow`. |
| `--type` | O tipo de atividade ou de workflow. Um cliente inicia esse tipo de workflow, `greeting` por padrão. |
| `--queue` | A fila de tarefas, `default` por padrão. |
| `--out` | O diretório em que os arquivos são gravados, o atual por padrão. |
| `--force` | Substitui arquivos que você alterou. Sem essa opção, o `dw` não mexe neles e termina com o código 2. |

Cada script lê `avro_json.sh` ou `avro_json.py`, que é gravado ao lado dele,
então copie os dois juntos. Workers nas duas linguagens podem atender um mesmo
workflow.

**Requisitos.** Os scripts bash precisam do curl e do jq 1.7 ou posterior. Os
scripts Python precisam apenas do Python 3.9 ou posterior, sem nada mais
instalado. Os dois precisam do Server nativo 3.74.0 ou posterior, e um worker que
encontra um anterior avisa e para. Eles usam `DURABLE_WORKFLOW_SERVER_URL`,
`DURABLE_WORKFLOW_AUTH_TOKEN` e `DURABLE_WORKFLOW_NAMESPACE` para se conectar e,
sem essas variáveis, conectam-se ao `dw server:start-dev`.

**Configurações do Server.** O `dw server:start-dev` vem com as configurações de
Avro JSON ativadas. Em qualquer outro Server, elas ficam desativadas até que
você [as ative](/docs/polyglot/avro-json-workers/#switches-and-capabilities). Um
worker de atividade precisa das três configurações de atividade, e um worker de
workflow, das três de workflow. Os comandos `signal`, `update` e `message` do
cliente precisam, cada um, de uma configuração de
[entrada do cliente](/docs/polyglot/avro-json-workers/#client-input). Um script
indica qualquer configuração que lhe falte.

**A função que você edita.** O `handle()` de um worker de atividade recebe os
argumentos da atividade e devolve o resultado dela. Em bash, ele os recebe como
um array JSON em `$1` e imprime o resultado como JSON, e a atividade falha quando
um comando falha, com o stderr como mensagem. Em Python, ele recebe e retorna
valores Python, e a atividade falha quando a função lança uma exceção. O
`handle()` de um worker de workflow recebe os argumentos e os resultados obtidos
até o momento e devolve o próximo passo: uma atividade, um resultado ou uma
falha.

**Novas tentativas.** Quem decide quantas vezes uma atividade é tentada é o
workflow, não o worker. Sem uma `retry_policy`, uma atividade tem uma única
tentativa, então uma atividade cujo worker é morto falha. O worker de workflow
gerado mostra como permitir mais. Enquanto `handle()` é executado, o worker
renova sua reserva da atividade. Com Ctrl+C ou SIGTERM, ele primeiro termina a
atividade e informa o resultado.

**Tipos de valores.** Os valores mantêm seu tipo, e os mapas, a ordem de seus
membros. Python usa `int`, `float`, `str` e `bytes`. Em bash e nas linhas de
comando dos dois clientes:

- `7` é um número inteiro e `7.0`, um decimal. O jq descarta o `.0` quando
  calcula, então `14 / 2` é o número inteiro `7`. Use a função `double` de
  `avro_json.sh` para manter um resultado decimal:
  `jq "$AVRO_JSON .[0] / 2 | double"`.
- Bytes são escritos como `{"$type": "bytes", "base64": "AP8="}`.

O `start` de um cliente envia JSON simples. Ele não consegue carregar bytes, e um
objeto vazio, `{}`, chega ao workflow como um array vazio.

**Quando usar um SDK.** Um worker de workflow gerado serve para uma série fixa de
atividades. Ele não faz replay do código do workflow, então sinais,
temporizadores, passos paralelos, workflows filhos e mudanças versionadas
precisam de um SDK. O mesmo vale para valores maiores que o limiar de
[armazenamento externo de payloads](/docs/features/external-payload-storage/) do
namespace, que esses scripts não conseguem ler. Eles param com uma mensagem
quando encontram um.

## Comandos do protocolo de workers {#worker-protocol-commands}

Estes são recursos de baixo nível do protocolo para diagnóstico, testes de
fumaça e experimentos de workers sem SDK. Workers normais devem usar o loop de
worker de seu SDK ou um script do [`dw scaffold`](#scaffold).

| Comando | Finalidade | Opções importantes |
| --- | --- | --- |
| `dw workflow-task:poll <worker-id>` | Consulta uma tarefa de workflow. | `--task-queue`, `--build-id`, `--poll-request-id`, `--history-page-size`, `--accept-history-encoding`, `--registration-token`, `--json` |
| `dw workflow-task:history <task-id> <page-token>` | Busca a próxima página do histórico de uma tarefa sob lease. | `--lease-owner`, `--attempt`, `--registration-token`, `--json` |
| `dw workflow-task:complete <task-id> <attempt>` | Conclui uma tarefa de workflow com um resultado JSON ou payloads de comandos, enviados como payloads Avro. | `--lease-owner`, `--complete-result`, `--command`, `--registration-token`, `--json` |
| `dw workflow-task:fail <task-id> <attempt>` | Informa falha de execução da tarefa para nova tentativa ou diagnóstico. Distinto de concluir com comando `fail_workflow`. | `--lease-owner`, `--message`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw query-task:poll <worker-id>` | Consulta e obtém lease de uma tarefa de consulta roteada. | `--task-queue`, `--json` |
| `dw query-task:complete <query-task-id> <attempt>` | Conclui uma consulta sob lease com resultado JSON e envelope correspondente. | `--lease-owner`, `--result`, `--registration-token`, `--json` |
| `dw query-task:fail <query-task-id> <attempt>` | Informa falha de consulta sob lease com motivo legível por máquina. | `--lease-owner`, `--message`, `--reason`, `--type`, `--stack-trace`, `--registration-token`, `--json` |
| `dw activity-task:poll <worker-id>` | Consulta e obtém lease de uma tarefa de atividade. | `--task-queue`, `--build-id`, `--poll-request-id`, `--registration-token`, `--json` |
| `dw activity:complete <task-id> <attempt-id>` | Conclui uma tentativa de atividade sob lease com um resultado JSON, enviado como payload Avro. | `--lease-owner`, opções de entrada, `--registration-token`, `--json` |
| `dw activity:fail <task-id> <attempt-id>` | Falha uma tentativa de atividade sob lease. | `--lease-owner`, `--message`, `--type`, `--non-retryable`, `--details`, `--registration-token`, `--json` |

Use `workflow-task:fail` para falhas de execução no worker, como divergências
de replay ou erros de desserialização; aponta para
`POST /worker/workflow-tasks/{taskId}/fail`. Concluir uma tarefa com comando
que falha o workflow é separado e passa por `workflow-task:complete` com o
payload apropriado.

`query-task:poll`, `query-task:complete` e `query-task:fail` acionam a interface
de consultas roteadas em `/worker/query-tasks/…`. Workers normais buscam
consultas por seu handler SDK; a CLI serve para diagnósticos, verificações de
paridade CLI/SDK e experimentos sem SDK. Falhas de consulta usam por padrão
`--reason=query_rejected`; use motivo estável como `unknown_query`,
`decode_failure` ou identificador de runtime para distinguir rejeições
esperadas de erros do runtime. O Server native só roteia consultas para workers
que registram a capability `query_tasks`; por isso, registre um worker da CLI
com `--capability=query_tasks` antes de ele buscar tarefas de consulta.

### Token de registro do worker {#worker-registration-token}

O Server native 3.50.0 e posteriores recusam uma requisição de lease que não
traga o token de registro de worker atual do dono do lease. Isso inclui o Server
de desenvolvimento que `dw server:start-dev` executa. Os comandos que enviam
requisições de lease são `workflow-task:complete`, `workflow-task:fail`,
`workflow-task:history`, `activity:complete`, `activity:fail`,
`query-task:complete` e `query-task:fail`; `worker:heartbeat` também precisa dele. Sem o token, o Server responde
`409 lease_credential_mismatch`. A CLI 2.17.1 e posteriores o enviam a partir de
`--registration-token` ou, sem essa opção, da variável de ambiente
`DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN`. `workflow-task:poll` e
`activity-task:poll` também o enviam.

O token é o `registration_token` que `worker:register` retorna. A saída legível
por humanos o imprime, e `--json` o inclui:

```bash
export DURABLE_WORKFLOW_WORKER_REGISTRATION_TOKEN=$(dw worker:register cli-worker \
  --task-queue=orders --workflow-type=orders.Checkout --capability=query_tasks \
  --json | jq -r .registration_token)
dw workflow-task:poll cli-worker --task-queue=orders --json
```

Registrar de novo o mesmo ID de worker substitui o token, e o antigo deixa de
funcionar. Dê a cada worker em execução seu próprio ID. O Server deixa de oferecer tarefas a um registro que não se reporta
há 30 segundos. A partir da CLI 2.18.0, `dw worker:heartbeat` informa que o
worker está ativo; com `--interval`, ele se repete até ser interrompido ou até
um heartbeat ser recusado. Mantenha um em execução em segundo plano enquanto
você conduz o worker manualmente:

```bash
dw worker:heartbeat cli-worker --interval=10 &
```

Resultados de workflow, argumentos e resultados de atividade, detalhes de falha
e resultados de consulta são payloads Avro. A partir da CLI 2.18.0, o `dw` os
recebe como JSON e codifica cada um em um envelope
`{"codec":"avro","blob":"..."}` com o codec do SDK de Rust, como fazem os SDKs.
Isso abrange `--complete-result`, os campos de payload de cada `--command`, a
entrada de `activity:complete`, `activity:fail --details` e
`query-task:complete --result`. Uma tarefa de workflow concluída sem resultado
retorna null. Um envelope explícito, como o envelope `arguments` de uma tarefa
sob lease, é enviado sem alterações:

```bash
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker \
  --command='{"type":"schedule_activity","activity_type":"orders.charge","arguments":["order-42"],"queue":"orders"}'
dw activity:complete TASK_ID ATTEMPT_ID --lease-owner=cli-worker --input='{"charged":true}'
dw workflow-task:complete TASK_ID ATTEMPT --lease-owner=cli-worker --complete-result='{"total":42}'
```

### Páginas de histórico de tarefa de workflow {#workflow-task-history-pages}

`workflow-task:history` é o wrapper de diagnóstico CLI do endpoint de páginas
de histórico no plano de workers. Use somente após `workflow-task:poll`
retornar uma tarefa sob lease com `next_history_page_token`; workers normais
devem deixar seu SDK buscar páginas adicionais.

<!-- docs-example id="cli.workflow-task-history.command" -->
```bash
dw workflow-task:history workflow-task-01 history-page-2 \
  --lease-owner=python-worker-1 \
  --attempt=2 \
  --json
```

A saída JSON é a resposta do servidor sem renomear campos:

<!-- docs-example id="cli.workflow-task-history.response" -->
```json
{
  "history_events": [
    {"event_id": 2, "event_type": "ActivityScheduled", "payload": {}}
  ],
  "total_history_events": 4,
  "next_history_page_token": "history-page-3"
}
```

Automações devem ler `history_events`, `total_history_events` e
`next_history_page_token`. O endpoint de histórico de worker não usa os
campos `events` ou `next_page_token` do histórico de execução no plano de controle.

## Comandos de namespace e atributos de busca {#namespace-and-search-attribute-commands}

| Comando | Finalidade | Opções importantes |
| --- | --- | --- |
| `dw namespace:list` | Lista namespaces. | opções globais de saída |
| `dw namespace:create <name>` | Cria um namespace. | `--description`, `--retention`, `--json` |
| `dw namespace:describe <name>` | Descreve um namespace. | `--json` |
| `dw namespace:update <name>` | Atualiza metadados de namespace. | `--description`, `--retention`, `--json` |
| `dw namespace:set-storage-driver <name> <driver>` | Configura a política de armazenamento externo do namespace usada quando payloads codificados excedem o limite de transferência. | `--threshold-bytes`, `--uri`, `--disable`, `--json` |
| `dw storage:test` | Grava e lê um payload pequeno inline e um grande externo pela política selecionada ou driver substituto. | `--driver=local`, `--small-bytes`, `--large-bytes`, opções globais, `--json` |
| `dw search-attribute:list` | Lista atributos de busca. | opções globais de saída |
| `dw search-attribute:create <name> <type>` | Registra um atributo de busca. | `--json` |
| `dw search-attribute:delete <name>` | Exclui um atributo de busca. | `--json` |

Tipos de atributos de busca são valores compatíveis com o servidor, como
`keyword`, `text`, `int`, `double`, `bool`, `datetime` e `keyword_list`.

Comandos de armazenamento externo chamam a API de armazenamento do namespace.
O Server armazena payloads externos apenas com o driver `local`, em um
diretório do filesystem que `--uri` indica como URI `file://`. Sem `--uri`, o
Server usa `storage/app/external-payloads/<namespace>` no seu diretório de
trabalho. Em uma implantação com vários nós, monte um único diretório
compartilhado no mesmo caminho em todos os processos do Server. Use
`--disable` para manter o registro da política impedindo novas transferências.

`dw` aceita apenas `local` como driver de `namespace:set-storage-driver` e
`storage:test --driver`. A partir da CLI 2.35.0, recusa qualquer outro driver,
incluindo `s3`, `gcs` e `azure`, com `driver must be one of: local.`, e recusa
um valor para `--disk`, `--bucket`, `--prefix`, `--region`, `--endpoint` ou
`--auth-profile`. As duas recusas terminam com código de saída 1 e não enviam
nenhuma requisição. Versões anteriores da CLI as enviavam: o Server recusa uma
política que indique outro driver com
`422 development_external_storage_driver_unqualified`, mantém apenas `--uri` de
uma política `local` e responde a `storage:test --driver` com
`storage_driver_unavailable` para qualquer driver que não seja o do namespace.

Exemplos:

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=2097152 \
  --json

dw storage:test --namespace=billing --large-bytes=2097152 --json
dw storage:test --namespace=billing --driver=local --small-bytes=128 --large-bytes=3145728 --json
```

Em JSON, `namespace:set-storage-driver` retorna o payload do namespace com sua
política `external_payload_storage`. `storage:test` retorna o status do
diagnóstico e objetos de resultado `small_payload` e `large_payload`;
automações devem decidir por esses campos em vez de interpretar a tabela para pessoas.

O diagnóstico também é a verificação operacional mais rápida do contrato de
envelope de referência. Um resultado aprovado de payload grande prova que a
política pode gravar bytes codificados, retornar uma referência
`durable-workflow.v2.external-payload-reference.v1`, reler o objeto e verificar
`size_bytes` e `sha256`. Um diagnóstico com falha deve ser tratado como
problema de política de armazenamento antes de permitir que workflows
transfiram payloads por esse namespace.

## Comandos do sistema {#system-commands}

Comandos do sistema expõem passagens de manutenção do servidor como operações
explícitas que podem ser usadas em scripts.

| Comando | Finalidade | Opções importantes |
| --- | --- | --- |
| `dw system:repair-status` | Mostra backlog/status de reparo de workflows. | `--json` |
| `dw system:repair-pass` | Executa uma passagem de reparo. | `--run-id`, `--limit`, `--json` |
| `dw system:activity-timeout-status` | Mostra backlog/status de timeout de atividades. | `--json` |
| `dw system:activity-timeout-pass` | Executa uma passagem de timeout de atividades. | `--task-id`, `--limit`, `--json` |
| `dw system:retention-status` | Mostra backlog/status de retenção. | `--json` |
| `dw system:retention-pass` | Executa uma passagem de limpeza por retenção. | `--run-id`, `--limit`, `--json` |

Prefira comandos de status antes dos de passagem em runbooks, para que
operadores vejam o escopo pendente antes de alterar o estado do servidor.

## Comandos de schema {#schema-commands}

| Comando | Finalidade | Opções importantes |
| --- | --- | --- |
| `dw schema:list` | Lista schemas publicados legíveis por máquina. | não exige conexão com servidor |
| `dw schema:show <command-name>` | Mostra o JSON Schema incluído para a saída de um comando. | `--output=json\|jsonl`; não exige conexão com servidor |
| `dw schema:manifest` | Mostra o manifesto de schemas. | não exige conexão com servidor |

Comandos de schema são úteis quando um cliente IA ou job de CI precisa do
contrato atual de plano de controle, resposta ou saída sem extrair prosa.
O [manifesto v4 atual](https://durable-workflow.github.io/cli-json-envelopes/v4/manifest.json)
vincula cada envelope JSON e schema JSONL por registro por resolvedor público
e digest. Seus campos de payload de início/execução e consulta/atualização
aceitam somente o codec `avro`. Os manifestos retidos
[v3](https://durable-workflow.github.io/cli-json-envelopes/v3/manifest.json) e
[v2](https://durable-workflow.github.io/cli-json-envelopes/v2/manifest.json)
continuam disponíveis com os bytes originais para consumidores fixados em revisão.

## Contrato de saída e códigos de saída {#output-and-exit-contract}

Use `--output=json` quando um comando retorna um objeto e `--output=jsonl`
quando uma listagem alimenta um processador de streams. Tabelas para pessoas
podem melhorar com o tempo; nomes de campos JSON são o contrato de automação.

Todos os comandos usam a política estável documentada no
[guia da CLI](/docs/polyglot/cli#exit-codes):

| Código | Significado |
| --- | --- |
| `0` | Sucesso. |
| `1` | O comando executou, mas falhou genericamente. |
| `2` | Uso local inválido ou erro de validação. |
| `3` | Falha de rede ou transporte. |
| `4` | Falha de autenticação ou autorização. |
| `5` | Recurso não encontrado. |
| `6` | Falha `5xx` no servidor. |
| `7` | Timeout. |
| `8` | Falha de compatibilidade: o comando recusou antes de enviar a requisição. |
| `9` | Uma chave de comando de sinal ou atualização já identifica um comando diferente (`request_id_conflict`, CLI 2.11.0+). |
| `10` | Uma chave de comando de sinal ou atualização corresponde a uma identidade legada ambígua (`request_id_ambiguous`, CLI 2.11.0+). |

Para pacotes de suporte, colete `dw doctor --output=json`,
`dw server:info --output=json` e `dw debug workflow <workflow-id> --output=json`.

## Guias relacionados {#related-guides}

- [CLI](./cli.mdx) cobre instalação, perfis e comportamento dos códigos de saída.
- [Server](./server.md) documenta o plano de controle HTTP chamado pelos comandos apoiados pelo servidor.
- [Capacidades de clientes e workers](./cli-python-parity.md) compara interfaces
  de cliente e worker de CLI, Go, PHP, Python, Rust e TypeScript.
