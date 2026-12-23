---
title: "Mover cargas entre runtimes"
description: "Drene as execuções existentes e direcione novos inícios de um Server sob sua administração para outro."
tags:
  - migration
  - operations
  - polyglot
---

# Mover cargas entre runtimes {#moving-between-runtimes}

Direcione novos inícios ao destino enquanto as execuções existentes terminam na origem. Este procedimento cobre Servers independentes. Exportar o histórico preserva evidências, mas não transfere uma execução ativa originada no Server. A [importação de embedded v2](../laravel-adoption.md#from-embedded-v2) aceita apenas origens embedded elegíveis.

## Escolha o destino {#paths}

| Mudança | Preparação do destino |
| --- | --- |
| Server próprio para outro Server próprio | Implante o destino com seu próprio banco autoritativo, armazenamento de payloads e credenciais. Siga o [guia de implantação](../deployment.md). |
| PHP Server 2.x para o Server atual | [Saia do PHP Server 2.x](#php-server-2). |

## Saia do PHP Server 2.x {#php-server-2}

O PHP Server 2.x terminou na versão 2.11.8 e não recebe correções de segurança. A
imagem dele contém uma versão do Laravel com vulnerabilidades conhecidas. Até
concluir a migração, bloqueie na frente dele todas as requisições `/storage/*` e
leia o
[aviso de segurança](https://github.com/durable-workflow/server/blob/3f21b754418ffea5e786f2bd48481a35c92ab1a2/docs/security/retired-php-server-2026-11-13.md).

Há dois caminhos:

- **Deixe-o terminar.** Inicie o Server atual ao lado dele, envie para lá os novos
  workflows e pare o antigo quando a última execução dele tiver terminado. O
  restante desta página descreve esse caminho.
- **Assuma o banco de dados dele.** O `upgrade-takeover` do Server 3.75.1 assume o
  banco de dados do PHP Server 2.11.8, e o Server atual faz o resto ao iniciar.
  Funciona com SQLite, MySQL 8.0 e
  PostgreSQL 17. Antes, pare todos os processos PHP e faça um backup, porque a
  única forma de voltar atrás é restaurá-lo. Ensaie em uma cópia. O
  [guia de takeover](%%artifact.serverTakeoverRunbookUrl%%) traz os comandos e
  lista o que é recusado.

O Server atual não tem Redis, worker de fila, agendador nem comando de bootstrap,
e não aceita assinaturas HMAC. Em vez delas, dê aos seus clientes e workers um
[token](./server.md#authentication).

### Configurações do Server 2.x {#settings-that-stop-the-start}

O Server atual ignora uma configuração que não conhece e registra um aviso com o
nome dela. Isso inclui todos os nomes `WORKFLOW_SERVER_…`: use o nome `DW_…` da
[referência de configuração](./server-config-reference.md). Muitas configurações do
Server 2.x não existem mais, como as de papéis de processo, assinaturas HMAC e
limites de tarefas.

O Server 3.75.1, que assume um banco de dados, é mais rigoroso: com algumas das
configurações antigas, ele não inicia e informa qual é. Nesse caso, remova-a.

### Migrar um mapeamento do PHP Server 2.x {#moving-a-php-server-2x-mapping}

O Server atual não lê `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` nem
`DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY`. Para
manter o endpoint HTTPS, migre-o para um transportador de chamadas de serviço:

- Copie o transportador para o arquivo de transportadores. Transportadores e
  `auth_refs` usam os mesmos nomes de campos que em
  `durable-workflow.external-executor.config`. Acrescente `namespaces` e
  defina `auth_ref` no próprio transportador, porque o arquivo de
  transportadores não tem `defaults`, `mappings` nem sobreposições.
- Use uma referência de autenticação `env`, `token_file` ou `hmac_sha256`. O
  Server nativo recusa `profile`, `mtls` e `signed_headers`.
- Publique uma operação de serviço para cada antigo mapeamento. Coloque o
  `handler` do mapeamento no `handler_binding` da operação e chame a operação
  a partir do workflow em vez de agendar uma atividade.

O endpoint continua recebendo um envelope `external-task-input` e retornando
um envelope `external-task-result`.

### Migre uma release do Helm {#moving-a-helm-release}

O chart 5.12.0 é o último que consegue executar o PHP Server 2.x com
`runtime: php`. Primeiro migre a release para o Server atual com o chart 5.x e
depois atualize para o chart 6.

## Prepare os dois runtimes {#prepare}

Registre cada endpoint de origem, namespace, ID da instância e da execução, fila de tarefas, tipos de workflow/activity e dependências do armazenamento de payloads. Preserve um caminho de recuperação testado para o armazenamento próprio. Verifique a versão e as capacidades reais do destino, credenciais por papel, registros de workers e tipos anunciados.

## Mude novos inícios em grupos pequenos {#cutover}

1. Execute o destino e seus workers ao lado da origem. Conclua um canário com identidade única, atividades representativas e resultados. Isole seus efeitos do trabalho real do negócio.
2. Inventarie todos os produtores de inícios: chamadas da aplicação, agendamentos, adaptadores webhook/bridge e chamadas de serviço. Escolha um ponto de corte para uma família de workflows. Coordene pausas de agendamentos e registro no destino para que os dois runtimes não iniciem a mesma ocorrência.
3. Direcione os novos inícios dessa família ao destino. Mantenha na aplicação um registro do endpoint e namespace que aceitaram cada workflow. Reutilizar uma chave de negócio em outro runtime não fornece deduplicação entre runtimes.
4. Mantenha sinais, aprovações, atualizações, consultas, cancelamento e leitura de resultados/histórico no runtime que possui a execução. Preserve workers, filas, timers, credenciais e acesso aos payloads da origem. Alterar a URL do cliente não move trabalho aceito nem suas leases de atividade.
5. Verifique resultados e falhas antes de mover a próxima família. Se o resultado de um início for incerto por causa do transporte, esclareça-o no runtime original antes de enviá-lo a outro. Uma execução longa que nunca chega ao estado terminal não foi drenada.

## Preserve evidências antes da retirada {#preserve-evidence}

Exporte o histórico que precisa reter, incluindo cada execução de continuação necessária, bytes originais dos payloads e codecs. Verifique integridade e completude com um consumidor compatível e retenha a identidade exata do produtor. O [guia de exportação e replay](../testing.md#service-sdk-replay) explica as verificações separadas. Exportações de auditoria não tornam execuções do Server elegíveis à importação de estado ativo.

Exporte do sistema que executou o workflow. Se uma verificação recusar uma exportação, não altere números ou checksums para forçar aceitação nem destrua a origem autoritativa enquanto as evidências necessárias estiverem indisponíveis ou não verificáveis.

## Retire a origem por último {#retire-source}

Confirme que não restam execuções não terminais da origem em todos os namespaces relevantes e em todas as páginas de listagem. Inclua pais/filhos em espera e execuções criadas por produtores restantes. Um endpoint saudável, uma primeira página vazia ou métricas indisponíveis não comprovam ausência de trabalho aberto. Confirme que nenhum chamador, callback ou worker depende da origem e que os arquivos necessários podem ser lidos.

Desprovisionar remove dados ativos e credenciais e não é pausar/retomar.

## Reverta o roteamento sem mover execuções {#rollback}

Direcione inícios futuros de volta apenas a uma origem saudável e compatível. Execuções já aceitas pelo destino continuam pertencendo a ele e precisam de seus workers e do roteamento de comandos até terminarem. Preserve os dois registros de propriedade e evite inícios duplicados. Não restaure armazenamento antigo sobre estado aceito mais recente nem retome uma segunda cópia ativa da execução.
