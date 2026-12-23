---
sidebar_position: 1
title: Migração do modo embarcado para Server
description: Mova uma implantação v2 embarcada no Laravel para o servidor independente Durable Workflow.
---

# Migração do modo embarcado para Server {#embedded-to-server-migration}

Este é o runbook do lado do Server para migrar uma implantação Laravel embarcada
(`durable-workflow/workflow`) para o Server. A biblioteca embarcada está
congelada: recebe correções de segurança, mas nenhum recurso novo.

Comece por [Migrar do pacote Laravel](/docs/laravel-adoption/). Esse guia cobre
os dois pontos de partida, Workflow v1 e 2.0 embarcado, e as mudanças na
aplicação: instalar o SDK PHP e sua ponte Laravel, portar o código de workflows
e atividades e o plano de drenagem, transição e rollback. Use esta página para
os detalhes do lado do Server: implantar o Server ao lado da aplicação,
verificar o registro dos workers, rotear novos inícios e importar execuções 2.0
embarcadas elegíveis. Uma aplicação v1 migra da mesma forma, mas suas execuções
v1 existentes terminam no v1: elas não podem ser importadas.

A migração é um caminho de adoção, não uma movimentação do banco no local.
O servidor independente controla novos inícios pelo plano de controle,
histórico durável, agendamentos, registros de workers e entrega de tarefas
por HTTP. Seus workers de aplicação continuam responsáveis pelo código de
workflow e atividade.

<div
  data-public-payload-codec-contract="avro-only"
  data-payload-codec="avro"
  data-authority-manifest="https://durable-workflow.github.io/sdk-neutrality-contract.json"
  data-legacy-v1-import-drain="internal">
  O Durable Workflow tem um único codec público de payload: <code data-payload-codec-field="codec">avro</code>.
  JSON é o transporte de documentos HTTP, não um codec de payload durável.
  Leitores v1 exclusivos de PHP permanecem internos ao caminho de importação/drenagem
  e não podem ser selecionados para novas execuções v2. Veja o <a href="/docs/polyglot/avro-value-protocol/">protocolo Avro Value</a>.
</div>

Este é um guia de migração para infraestrutura própria.

## Limite atual {#current-boundary}

Suportado hoje:

- Iniciar novos workflows pela API do plano de controle ou CLI do servidor.
- Registrar workers Go, PHP, Python, Rust, TypeScript ou HTTP personalizados no servidor.
- Consultar e concluir tarefas de workflow e atividade pelo protocolo de workers.
- Importar execuções v2 embarcadas para o Server, inclusive as que ainda estão
  abertas. O Server recusa as que não consegue continuar e informa o motivo.
- Exportar pacotes de histórico de execuções fechadas de v2 embarcado ou v2
  servidor para auditoria, diagnóstico e transferência para arquivo.
- Observar workflows gerenciados pelo servidor pelas APIs, CLI e SDKs que leem
  seu estado ou ativar a
  [interface Waterline integrada ao Server](/docs/monitoring#built-in-waterline)
  (3.52.1 e posteriores). O pacote Waterline na
  aplicação Laravel original continua lendo somente o estado daquele runtime embarcado.

Não suportado como operação automática hoje:

- Mover execuções v1 para o servidor.
- Reproduzir histórico v1 com workers não PHP.

Planeje a transição para que execuções v1 drenem onde começaram. Execuções v2
embarcadas podem drenar no local ou ser movidas pelo fluxo de importação abaixo.

## Contrato de modo de implantação {#deployment-mode-contract}

Para a comparação congelada entre embarcado e serviço, veja
[Modos de implantação](/docs/polyglot/deployment-modes). Este guia acrescenta
quatro regras específicas de transição ao contrato compartilhado:

- Execuções embarcadas existentes continuam onde começaram.
- Novas execuções gerenciadas pelo servidor usam chaves estáveis de tipos,
  nomes de namespace, filas e o contrato Avro desde a primeira transição.
- Sinais, consultas, atualizações, reparo, cancelamento, terminação e
  arquivamento continuam sendo roteados ao runtime que possui a execução de destino.
- Cada implantação Waterline continua apontando para o runtime e namespace
  que deve observar; ela não mescla execuções embarcadas e gerenciadas pelo servidor.

## Invariantes da transição {#cutover-invariants}

Mantenha estas regras durante toda a migração:

- Configure o servidor como dependência remota explícita: defina URL base,
  namespace, fila e material de autenticação diretamente em vez de inferir
  de configurações locais da aplicação Laravel.
- Mantenha estáveis IDs de workflow, regras de seleção de execução, chaves de
  tipos de workflow/atividade, tag de codec (`avro`) e marcadores de
  compatibilidade nos dois runtimes.
- Roteie sinais, consultas, atualizações, reparo, cancelamento, terminação e
  arquivamento ao mesmo runtime que possui a execução de destino.
- Pare os workers de fila embarcados antes de exportar uma execução e, antes de
  iniciá-los de novo, feche na aplicação Laravel cada execução aberta importada.
- Trate a neutralidade de linguagem como parte do contrato: workflows
  gerenciados pelo servidor usam aliases estáveis e o schema fixo Avro Value,
  não nomes de classes ou formatos de payload exclusivos de PHP.

## Fase A: preparar v2 embarcado {#phase-a-prepare-embedded-v2}

Antes de implantar o servidor, faça a aplicação embarcada usar contratos
independentes de linguagem. Isso reduz o código alterado na transição.

1. Defina chaves estáveis de tipos de workflow e atividade.

   ```php
   // config/workflows.php
   'v2' => [
       'types' => [
           'workflows' => [
               'orders.process' => App\Workflows\ProcessOrderWorkflow::class,
           ],
           'activities' => [
               'orders.reserve-inventory' => App\Activities\ReserveInventory::class,
               'orders.capture-payment' => App\Activities\CapturePayment::class,
           ],
       ],
   ],
   ```

2. Use essas chaves em todos os limites externos.

   Clientes Server enviam `workflow_type: "orders.process"`, e workers
   registram `supported_workflow_types` / `supported_activity_types` com as
   mesmas strings. Não exponha FQCNs PHP como contrato público durável.

3. Use o contrato de payload Avro v2.

   ```php
   // config/workflows.php
   'serializer' => 'avro',
   ```

   Avro é obrigatório para novos workflows v2 embarcados e gerenciados pelo
   servidor. Um leitor PHP legado só pode ser mantido no caminho de
   importação/drenagem v1 enquanto execuções v1 antigas terminam.

4. Escolha nomes de namespace e fila de tarefas.

   Escolha nomes que possa manter estáveis durante a transição para Server:

   ```bash
   export DURABLE_WORKFLOW_NAMESPACE=production
   export DURABLE_WORKFLOW_TASK_QUEUE=orders
   ```

5. Decida se marcadores de compatibilidade são necessários.

   Uma implantação de frota única pode deixar a compatibilidade sem valor.
   As mecânicas padrão de rollout v2 (canário, drenagem, rollback, diagnóstico
   de replay) operam em um contrato v2 estável; não há um caminho de adoção
   "v2 de frota mista". Se uma janela de divergência de builds ocorrer durante
   a transição, defina `DW_V2_CURRENT_COMPATIBILITY` e
   `DW_V2_SUPPORTED_COMPATIBILITIES` antes para impedir que um novo build
   reserve execuções de um build incompatível nessa janela.

## Fase B: implantar o Server ao lado do embarcado {#phase-b-deploy-the-server-beside-embedded}

Execute o Server independente ao lado da aplicação Laravel enquanto ela
continua tratando execuções embarcadas existentes. Implante-o a partir da
imagem publicada, como descrito no
[guia do Server sob sua administração](/docs/polyglot/server/#published-image--compose).
Para desenvolvimento local, um único `DW_AUTH_TOKEN` é suficiente. Em
ambientes compartilhados, use credenciais com escopo por papel:

```bash
DW_AUTH_DRIVER=token
DW_AUTH_TOKEN=shared-secret
DW_WORKER_TOKEN=worker-secret
DW_OPERATOR_TOKEN=operator-secret
DW_ADMIN_TOKEN=admin-secret
```

O Server exige `DW_AUTH_TOKEN`. Trate-o como o token de administrador.

Verifique a descoberta e crie o namespace:

```bash
export SERVER=http://localhost:8080
export ADMIN_TOKEN=admin-secret
export OPERATOR_TOKEN=operator-secret

curl "$SERVER/api/health"

curl "$SERVER/api/cluster/info" \
  -H "Authorization: Bearer $OPERATOR_TOKEN"

curl -X POST "$SERVER/api/namespaces" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{"name":"production","description":"Production workflows","retention_days":30}'
```

O servidor rejeita requisições do plano de controle sem
`X-Durable-Workflow-Control-Plane-Version: 2`; workers usam o cabeçalho
separado `X-Durable-Workflow-Protocol-Version: 1.0`.

## Fase C: conectar workers {#phase-c-connect-workers}

Workers devem se registrar antes de fazer polling. O registro anuncia runtime,
fila e as chaves de tipos que o worker pode executar. Em uma aplicação Laravel,
`php artisan durable-workflow:work`, da ponte Laravel do SDK PHP, faz o registro
e o polling por você; consulte [executar
workers](/docs/laravel-adoption/#run-workers). A requisição abaixo mostra o
mesmo registro no nível do protocolo.

```bash
export WORKER_TOKEN=worker-secret

curl -X POST "$SERVER/api/worker/register" \
  -H "Authorization: Bearer $WORKER_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Protocol-Version: 1.0" \
  -H "Content-Type: application/json" \
  -d '{
    "worker_id": "orders-php-1",
    "task_queue": "orders",
    "runtime": "php",
    "sdk_version": "<installed-sdk-version>",
    "supported_workflow_types": ["orders.process"],
    "supported_activity_types": [
      "orders.reserve-inventory",
      "orders.capture-payment"
    ],
    "max_concurrent_workflow_tasks": 10,
    "max_concurrent_activity_tasks": 50
  }'
```

Depois execute workers para o mesmo namespace e fila. Workers Go, Python, Rust e
TypeScript se registram e fazem poll da mesma forma pelos respectivos SDKs.
Workers personalizados podem usar o
[Protocolo de workers](/docs/polyglot/worker-protocol) diretamente.

Verifique a visibilidade antes da transição:

```bash
curl "$SERVER/api/workers" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"

curl "$SERVER/api/task-queues/orders" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

## Fase D: rotear novos inícios para o Server {#phase-d-route-new-starts-to-the-server}

Transfira uma família de workflows por vez. Mantenha aplicação embarcada e
workers de fila executando para execuções antigas até drenarem.

Inicie primeiro um workflow de validação em paralelo:

```bash
curl -X POST "$SERVER/api/workflows" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  -d '{
    "workflow_id": "orders-shadow-1001",
    "workflow_type": "orders.process",
    "task_queue": "orders",
    "input": [{"order_id":"1001","mode":"shadow"}]
  }'
```

Acompanhe a execução:

```bash
curl "$SERVER/api/workflows/orders-shadow-1001" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

Depois de o caminho de validação funcionar, mova o chamador de produção de
`WorkflowStub::start()` para o cliente do SDK PHP
(`LaravelWorkflowClientInterface` no Laravel), a CLI ou a API HTTP. Mantenha
sinais, consultas, atualizações, cancelamento e terminação roteados ao mesmo
runtime que iniciou o workflow. Um workflow iniciado embarcado deve receber
comandos embarcados; um iniciado no servidor deve receber comandos do plano
de controle do servidor.

## Fase E: importar execuções v2 embarcadas elegíveis {#phase-e-import-eligible-embedded-v2-runs}

O mais simples é deixar onde estão as execuções que terminam em breve. As outras o
Server pode assumir no meio do caminho: uma execução que espera um sinal, um
temporizador ou uma atividade continua lá, com o mesmo ID de workflow e o mesmo histórico. Para
isso, você precisa do Server 3.75.0 ou posterior.

Uma importação acontece por inteiro ou não acontece. O Server verifica primeiro se
consegue continuar a execução. Se não consegue, recusa a importação, informa o
motivo e não grava nada.

### 1. Tenha um worker pronto no Server {#1-have-a-worker-ready-on-the-server}

O workflow e suas atividades já precisam estar portados e registrados com as mesmas
chaves de tipo da aplicação embarcada (fases A e C). O código novo precisa executar
os mesmos passos na mesma ordem que o antigo.

Uma execução iniciada antes de seu workflow ter uma chave de tipo traz, no lugar
dela, o nome da classe. Registre o workflow portado com esse nome:

```php
#[Workflow('App\\Workflows\\ProcessOrderWorkflow')]
```

### 2. Pare os workers de fila embarcados e exporte a execução {#2-stop-the-embedded-queue-workers-and-export-the-run}

Pare os workers de fila que executam workflows e atividades e deixe que terminem o
que estão fazendo. Depois, exporte cada execução na aplicação Laravel:

```bash
php artisan workflow:v2:history-export order-201 \
  --output=storage/workflow-history/order-201.json
```

```text
Exported workflow history for run [01mafzetvgjrkzhp9teac9mgnq] to [storage/workflow-history/order-201.json].
```

Exporte sem ocultar dados. O Server recusa pacotes com dados ocultos, porque
precisa das entradas e dos resultados reais.

Até concluir o passo 5, não envie sinais, atualizações nem cancelamentos à
execução. O arquivo exportado não os conteria, e eles se perderiam.

### 3. Teste a importação {#3-try-the-import}

Com `dry_run=true`, o Server verifica tudo e não grava nada. O `import_id` é um
nome que você escolhe para esta migração. Uma execução importada o mantém.

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

A resposta é `200` com `"eligible": true`, ou `422` com os motivos:

```json
"eligibility": {
  "eligible": false,
  "errors": [
    {
      "rule": "open_run.condition_wait",
      "message": "The open run waits, or has waited, on a condition, and this Server can't continue such a run. Let the run finish in the source application, then import it."
    }
  ],
  "warnings": []
}
```

### 4. Importe a execução {#4-import-the-run}

Envie a mesma requisição sem `dry_run=true`:

```bash
curl -X POST "$SERVER/api/workflows/import/embedded-v2?import_id=orders-cutover" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "Content-Type: application/json" \
  --data-binary @storage/workflow-history/order-201.json
```

A resposta é `201`. Se você enviar o mesmo arquivo de novo, a resposta é `200` com
`already_imported`, e nada muda.

### 5. Feche a execução na aplicação Laravel {#5-close-the-run-in-the-laravel-application}

A importação não altera a cópia embarcada. Sem este passo, os dois lados
continuariam a execução e chamariam suas atividades duas vezes. Antes de iniciar de
novo os workers de fila, termine (terminate) cada execução importada que ainda
estava aberta:

```php
use Workflow\V2\WorkflowStub;

WorkflowStub::load('order-201')->terminate('Imported into the Server');
```

A partir de agora, envie ao Server os sinais, consultas, atualizações e
cancelamentos da execução.

### 6. Verifique se a execução continua {#6-check-that-the-run-goes-on}

```bash
curl "$SERVER/api/workflows/order-201" \
  -H "Authorization: Bearer $OPERATOR_TOKEN" \
  -H "X-Namespace: production" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2"
```

`status` mostra em que ponto a execução está. Em uma execução importada,
`engine_source` é `embedded_v2_import`, e `import_id` é o nome que você escolheu.
Um temporizador mantém seu horário original. Se ele passou durante a mudança, o workflow
continua imediatamente.

### Execuções que o Server não assume {#runs-that-the-server-doesnt-take-over}

Deixe estas execuções terminarem na aplicação Laravel. Quando uma execução termina,
estes limites deixam de valer, e você pode importá-la para manter seu histórico.

| A execução aberta | `rule` na resposta |
| --- | --- |
| espera, ou já esperou, por uma condição (`await` com uma closure) | `open_run.condition_wait` |
| iniciou um workflow filho, ou é um | `open_run.child_workflow`, `open_run.child_of_parent` |
| espera um sinal com limite de tempo, ou esperou por um em vão | `open_run.signal_timeout` |
| espera com `select()` o primeiro de vários resultados | `open_run.selection` |
| tem um grupo paralelo com membros que não são atividades nem temporizadores, ou um grupo dentro de outro | `open_run.group_member`, `open_run.nested_group` |
| tem um limite de tempo para o workflow inteiro | `open_run.workflow_timeout` |
| já está fazendo a limpeza após um cancelamento | `open_run.cancellation_delivered` |
| tem um temporizador cancelado | `open_run.timer_cancelled` |
| usa um fluxo de mensagens | `open_run.message_stream` |
| aceitou uma atualização que o workflow ainda não aplicou | `open_run.update_not_applied` |
| tem uma tarefa de workflow ou de atividade com falha | `open_run.task_failed` |
| está fixada a um marcador de compatibilidade de workers | `open_run.compatibility` |

Estes casos você mesmo pode resolver:

| `rule` na resposta | O que fazer |
| --- | --- |
| `tasks.leased_task_present` | Um worker de fila ainda tinha uma tarefa quando você exportou. Pare os workers, espere a tarefa terminar e exporte de novo. |
| `bundle.redacted_payloads` | Exporte de novo sem ocultar dados. |
| `bundle.integrity_failed` | O arquivo foi alterado depois da exportação. Exporte de novo. |
| `workflow.non_terminal_not_current` | O workflow tem uma execução mais recente. Exporte essa. |
| `workflow.source_runtime_unsupported` | O arquivo vem de um Server ou do Workflow v1. Só é possível importar execuções do pacote embarcado 2.0. |

## Fase F: adicionar workers poliglotas {#phase-f-add-polyglot-workers}

Depois de uma família de workflows executar pelo servidor, adicione workers
Go, Python, Rust, TypeScript ou personalizados registrando o mesmo namespace, fila e chaves de
tipos. Todo payload público v2 usa `avro`; mantenha entradas e saídas de
atividade independentes de linguagem: arrays, objetos, strings, números,
booleanos e nulos.

Use o guia de [Go](/docs/polyglot/go), [Python](/docs/polyglot/python),
[Rust](/docs/polyglot/rust) ou [TypeScript](/docs/polyglot/typescript). Para implementações HTTP diretas,
use a [referência do protocolo de workers](/docs/polyglot/worker-protocol).

## Checklist da transição {#cutover-checklist}

- [ ] Execuções v1 estão drenadas ou intencionalmente mantidas no motor v1.
- [ ] v2 embarcado usa chaves estáveis de tipos, não FQCNs PHP, nos limites externos.
- [ ] Todo novo workflow v2 usa o único codec público `avro`.
- [ ] `/api/health` e `/api/cluster/info` do Server passam a partir da rede de implantação.
- [ ] O namespace de destino existe no servidor.
- [ ] Workers registram a fila e as chaves de tipos suportadas esperadas.
- [ ] Um workflow de validação inicia, é reservado por um worker e chega ao estado esperado.
- [ ] Operadores podem listar workflows, inspecionar filas e ver registros de workers.
- [ ] Iniciadores embarcados antigos estão pausados ou movidos para evitar
  inícios com chaves de negócio duplicadas nos dois runtimes.
- [ ] As execuções a importar foram exportadas com os workers de fila embarcados
  parados, e o Server as aceita com `dry_run=true`.
- [ ] Cada execução aberta importada foi terminada (terminate) na aplicação Laravel.
- [ ] Execuções importadas mostram `engine_source: embedded_v2_import` e o seu `import_id`.
- [ ] Execuções antigas fechadas que só precisam de retenção são exportadas
  para armazenamento durável.

## Solução de problemas {#troubleshooting}

| Sintoma | Causa provável | Correção |
| --- | --- | --- |
| `missing_control_plane_version` | Cliente chamou uma rota de controle sem o cabeçalho v2 | Envie `X-Durable-Workflow-Control-Plane-Version: 2` |
| `missing_protocol_version` | Worker chamou uma rota de worker sem o cabeçalho do protocolo | Envie `X-Durable-Workflow-Protocol-Version: 1.0` |
| `namespace_not_found` | O namespace não foi criado no servidor | Crie-o com `POST /api/namespaces` |
| Polls de worker não retornam tarefa | Fila, chave de tipo, namespace ou marcador de compatibilidade divergente | Compare payload de início, registro do worker e visibilidade da fila |
| Payload v1 não pode ser decodificado por worker não PHP | A execução contém histórico v1 nativo de PHP | Mantenha a execução no caminho interno PHP v1 de importação/drenagem; não a roteie a worker v2 |
| Workflow antigo não responde a sinal/consulta/atualização do servidor | A execução foi iniciada embarcada | Envie comandos pela aplicação embarcada até terminar |
| A importação responde `422` | O Server não consegue continuar esta execução, ou a exportação não pode ser usada | Procure a `rule` na [fase E](#phase-e-import-eligible-embedded-v2-runs) |
| Uma execução importada aparece, mas nada acontece | Nenhum worker registrou o tipo da execução na fila dela | Compare `workflow_type` e `task_queue` da execução com `GET /api/workers` |
| Uma atividade executou duas vezes depois de uma importação | A cópia embarcada ainda estava aberta quando seus workers de fila foram reiniciados | Termine (terminate) a execução importada na aplicação Laravel; veja a [fase E](#phase-e-import-eligible-embedded-v2-runs) |

## Guias relacionados {#related-guides}

- [Migrar do pacote Laravel](/docs/laravel-adoption/)
- [Configuração do Server](/docs/polyglot/server)
- [SDK PHP](/docs/polyglot/php)
- [Variáveis de ambiente dos SDKs](/docs/polyglot/sdk-environment)
- [Protocolo de workers](/docs/polyglot/worker-protocol)
