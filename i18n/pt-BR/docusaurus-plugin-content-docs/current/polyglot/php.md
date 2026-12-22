---
sidebar_position: 9
title: SDK PHP
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK PHP Durable Workflow
  - worker PHP remoto
  - cliente PHP do servidor independente
---

# SDK PHP {#php-sdk}

Este SDK de primeira parte é independente
de framework: fornece cliente do plano de controle, autenticação, transporte,
codec público de payload, handler de replay e ciclo de vida gerenciado de
worker remoto sem exigir Laravel.

## Experimentar a Sample App {#try-the-sample-app}

A aplicação [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) da Sample App é uma
aplicação Laravel padrão que executa seu workflow com o SDK PHP no modo de
serviço. Clone a Sample App ou
[abra-a no GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
e execute:

<!-- docs-example id="sdk.php.sample-app-php-laravel" -->
```bash
scripts/dev php-laravel
```

O comando inicia um Server e um Waterline locais e, em seguida, a aplicação e
seu worker. O README da aplicação lista os arquivos para ler primeiro, e
`scripts/dev test php-laravel` executa nela o cenário compartilhado de aprovação de pedidos.

O início rápido e a referência da API mantidos pelo pacote abaixo continuam
sendo o caminho direto para quem deseja adicionar o SDK a um projeto existente
sem a Sample App.

Para integração inicial passo a passo, caminhos de frameworks, testes,
implantação e solução de problemas, use o
[portal do desenvolvedor PHP](https://php.durable-workflow.com/). Para
assinaturas exatas de construtores, tipos de retorno e classes de exceção,
use sua [referência gerada da API](https://php.durable-workflow.com/api/),
separada do portal. O
[contrato legível por máquina](https://php.durable-workflow.com/quickstart-contract.json)
do portal identifica pacote, formatos de runtime, credenciais por papel,
arquivos-fonte distribuídos, resultado esperado e teste de fumaça com artefato
publicado como um único caminho testado.

Vai migrar uma aplicação da biblioteca Laravel embarcada
(`durable-workflow/workflow`) ou do Workflow v1? Siga
[Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/).

## Requisitos {#requirements}

- PHP 8.1 ou posterior para o SDK independente de framework
- Para a ponte Laravel do modo de serviço no SDK PHP 3.51.0 e posteriores: PHP
  8.2 ou posterior e Laravel 12.77.0 ou posterior na 12.x, ou Laravel 13.46.0 ou
  posterior na 13.x com PHP 8.3 ou posterior
- Um [Server sob sua administração](/docs/polyglot/server/) acessível

## Instalar {#install}

Instale o SDK PHP publicado atual. O requisito exato abaixo é gerado pela
fonte de autoridade de artefatos publicados atualizada a partir do registro,
e o Composer registra o pacote resolvido em `composer.lock`:

<!-- docs-example id="php.sdk.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

O SDK usa o pacote oficial Composer `apache/avro` para o envelope público de
payload. Seu grafo de dependências de produção exclui Laravel, Illuminate,
`durable-workflow/workflow` e `durable-workflow/server`.

Desde a 3.61.0, o decodificador binário de Avro aplica os limites que todos os
SDKs do Durable Workflow compartilham. Um payload decodifica no máximo
1.048.576 valores, contando uma vez cada valor e cada chave de mapa; se passar
disso, é recusado com `avro_value_limit_exceeded`. Um bloco de array ou de mapa
que declara mais itens do que os bytes restantes no payload é recusado com
`avro_block_count_exceeds_input` antes de qualquer alocação, e o aninhamento
continua limitado a 1.024 níveis. Toda recusa é uma `CodecException` cuja
mensagem começa pelo seu código. `new AvroPayloadCodec(maxValues: ..., maxDepth: ...)`,
passado como `Client(codec: ...)`, define os limites. `maxDepth` só pode reduzir
o limite de aninhamento, por exemplo para 64, e um limite menor também recusa
payloads já registrados em históricos de workflow.

## Iniciar e inspecionar um workflow {#start-and-inspect-a-workflow}

O início rápido mantido pelo SDK cria um projeto Composer limpo, define um
workflow e uma atividade com atributos, inicia o worker, inicia um workflow
único e aguarda o resultado. Os mesmos arquivos distribuídos `bootstrap.php`,
`worker.php` e `client.php` são instalados a partir do pacote e executados pelo
teste de fumaça protegido com artefato publicado, portanto esta página não
mantém uma segunda listagem de código.

Escolha apenas o valor da conexão de runtime:

| Runtime | Valor passado a `Client` | Comportamento do caminho de requisição do SDK |
| --- | --- | --- |
| Server sob sua administração | Origem simples como `http://localhost:8080` | Adiciona um segmento `/api`; chamadores não acrescentam `/api`. |

Abra o [caminho PHP testado](https://php.durable-workflow.com/) para os
comandos exatos e o código visível. Operações de cliente leem
`DURABLE_WORKFLOW_CLIENT_TOKEN`; o polling do worker lê
`DURABLE_WORKFLOW_WORKER_TOKEN`. O guia mantém essas credenciais em processos
separados sem exibir nem versionar seus valores.

`Worker::register()` descobre handlers `#[Workflow]` e `#[Activity]` no mesmo
arquivo-fonte. O guia também documenta a alternativa direta
`registerWorkflow()`/`registerActivity()` para código orientado a callables.
O bootstrap elimina a escolha do caminho do autoloader pelos usuários quando
esses arquivos distribuídos executam em um projeto independente, checkout do
SDK, pacote instalado ou playground/container que os coloca ao lado de seu
diretório Composer `vendor/`.

`WorkflowHandle` acompanha a execução atual após uma transição de continuar
como novo. Use seus métodos de execução selecionada quando uma operação
precisar permanecer protegida para uma execução específica.

## Ciclo de vida, atualizações, agendamentos e visibilidade {#lifecycle-updates-schedules-and-visibility}

O cliente público atual vai além do tratamento de resultados da execução selecionada:

- `WorkflowHandle` expõe `describe`, `result`, `signal`, `query`, `cancel`
  e `terminate`, com variantes de execução selecionada para segurança específica por execução.
- `Client` expõe `listWorkflows` com filtragem e paginação no servidor,
  `workflowHistory`, `updateWorkflow`, `cancelWorkflow` e `terminateWorkflow`.
- `requestCancellation()` solicita limpeza limitada de workers cooperantes.
  `cancel()` e `cancelWorkflow()` existentes fecham a execução imediatamente.
  Veja [cancelamento cooperativo](/docs/polyglot/cancellation) para o contrato
  de autoria e recuperação. O código do workflow cancela parte de si mesmo com
  um [escopo de cancelamento](/docs/polyglot/cancellation#cancellation-scopes).
- Métodos de agendamento cobrem criação, descrição, listagem, atualização,
  pausa, retomada, disparo, preenchimento retroativo e exclusão.
- A visibilidade operacional inclui `listNamespaces`, `listWorkers` e
  `listTaskQueues`, com métodos correspondentes de descrição.

Workers remotos registram handlers de workflow, atividade, consulta e
atualização por `registerWorkflow`, `registerActivity`, `registerQuery` e
`registerUpdate`. Use a [referência gerada da API do SDK PHP](https://php.durable-workflow.com/api/)
para parâmetros e tipos de retorno completos.

## Validadores de atualização {#update-validators}

A partir do PHP SDK 3.32.0, um workflow pode recusar uma atualização antes que ela seja aceita. Coloque `#[UpdateValidator]` em um método da classe do workflow, ao lado do handler `#[Update]`. A forma de baixo nível é `Worker::registerUpdateValidator($workflowType, $updateName, $callable)`, chamada depois de `registerUpdate()`.

```php
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Worker\QueryContext;

final class OrderWorkflow
{
    #[Update('approve')]
    public function approve(QueryContext $context, int $amount): int
    {
        return $amount;
    }

    #[UpdateValidator('approve')]
    public function validateApprove(QueryContext $context, int $amount): void
    {
        if ($amount <= 0) {
            throw new \DomainException('The amount must be positive.');
        }
    }
}
```

O validador recebe um `QueryContext` com o histórico confirmado da execução, seguido dos argumentos da atualização. O worker anuncia o validador ao Server e consulta juntas as tarefas de workflow e de validação de atualização. O registro é recusado com `update_validation_tasks_unavailable` quando o Server não anuncia a validação síncrona de atualizações. Para cada tarefa de validação, o worker executa apenas o validador:

- Se ele retornar normalmente, aprova a atualização e o Server a aceita.
- Se ele lançar uma exceção ou retornar `false`, a atualização é rejeitada com `update_validator_rejected`, a mensagem e a classe da exceção e os erros de campo de um método `errors()` da exceção. A atualização nunca é aceita e seu handler nunca é executado. O Server registra a rejeição apenas como um evento de auditoria `UpdateRejected`.
- Tentar agendar trabalho durável é recusado com `UpdateValidatorCommandRefused`, o que rejeita a atualização.

No cliente, `updateWorkflow()` lança `UpdateFailed`. `rejectedByValidator()` identifica uma rejeição do validador e `validationErrors()` retorna seus erros de campo. `validationFailed()` é verdadeiro quando o Server não conseguiu obter uma decisão a tempo; nada foi aceito, então repita com o mesmo ID de solicitação.

Validadores nunca são executados durante o replay. Cada validação vê apenas o histórico confirmado antes da própria tarefa, então duas validações simultâneas podem passar em uma verificação que apenas uma delas deveria passar. Um worker com validadores não usa polls de workflow transportados. Os interceptadores do worker envolvem as tarefas de validação de atualização por meio de `executeUpdateValidation()`; eles veem a decisão do validador, mas não podem alterá-la.

## Logging de workflow ciente do replay {#workflow-logging}

O worker faz o replay de um workflow a partir do histórico a cada tarefa de workflow, então uma chamada de log comum no código do workflow se repete uma vez por passo concluído. O PHP SDK 3.32.0 e posteriores oferecem `$context->logger()`. Ele retorna um logger PSR-3 que grava pelo logger passado ao `Worker` (o argumento nomeado `logger`), e apenas quando o código é executado além do histórico confirmado da execução:

```php
use DurableWorkflow\Worker\WorkflowContext;

function approve(WorkflowContext $context, string $orderId): string
{
    $context->logger()->info('Approval started', ['order_id' => $orderId]);
    $decision = $context->activity('review', [$orderId]);
    $context->logger()->info('Review finished', ['decision' => $decision]);

    return $decision;
}
```

Cada linha traz `namespace`, `workflow_type`, `workflow_id` e `workflow_run_id`. `$context->replayState()` retorna `WorkflowReplayState::Replaying`, `Executing` ou `Unavailable`, e `isReplaying()` é sua forma booleana. Use-os apenas para diagnóstico; nunca escolha comandos de workflow com base neles.

As linhas só são gravadas depois que o Worker envia a tarefa de workflow que executou o código e o Server a aceita. Um replay substituído, um replay especulativo que o Server recusa e uma conclusão rejeitada não gravam nada. Código que aguarda um handle pendente de filho ou de operação sem registrar um passo registra uma única vez, na tarefa que passa da espera. Uma chamada a `logger()` dentro de uma closure de side effect não grava nada.

Se o worker morrer entre a aceitação pelo Server e a gravação, essas linhas se perdem. Este é um logger de processo, não um outbox para efeitos de negócio. Mantenha os handlers de log rápidos e não bloqueantes: um handler que espera pela rede trava o worker e pode custar a ele o lease da tarefa. Falhas do logger são capturadas e nunca alteram os comandos do workflow.

## Contexto de novas tentativas e execução proprietária da atividade {#activity-retry-context}

A partir do Native Server 3.35.0, atividades remotas recém-agendadas sem prazo de início à conclusão, de agendamento à conclusão ou de heartbeat têm um prazo padrão de uma hora por tentativa. Consulte a [configuração do namespace e as regras de prazo](./activity-options.md#default-remote-activity-deadline). Sem uma política de novas tentativas, uma atividade tem [uma única tentativa](./activity-options.md#default-attempts).

O SDK PHP **3.6.1 ou posterior** expõe `$context->retryInfo`, `$context->workflowId` e `$context->runId` nas atividades em modo de serviço. Verifique `$context->retryInfo->isLastConfiguredAttempt() === true` para identificar a última tentativa configurada de uma política limitada. `attemptNumber` preserva o número da tentativa recebido originalmente.

O snapshot distingue três estados: `policyProvided === false` indica que a tarefa recebida omitiu a política; um valor raiz `null` fornecido representa uma política legada desconhecida; um objeto com `max_attempts: null` explícito significa tentativas ilimitadas. O retorno `null` de `maxAttempts()` sozinho não comprova novas tentativas ilimitadas. O SDK não inventa um limite padrão. Cancelamento, falhas não recuperáveis por nova tentativa, encerramento do workflow e prazos vencidos podem terminar a execução antes de esgotar o limite.

Os IDs do workflow e da execução identificam a execução proprietária original. Identidades legadas ausentes permanecem `null`. Atividades locais preservam os IDs conhecidos do pai sem herdar uma política remota de novas tentativas. Para sinalizar o workflow proprietário, exija os dois IDs, direcione o sinal a `runId` e reutilize um ID de requisição estável do evento de negócio entre tentativas.

Processe os sinais de forma idempotente para o evento de negócio. Um ID de requisição estável, por si só, não garante a admissão única do sinal.

Consulte os [exemplos completos da última tentativa e do sinal para a própria execução](https://php.durable-workflow.com/build/workflows-activities/) no guia do SDK PHP.

## Identidade lógica de execução de atividade {#activity-identity}

PHP SDK **3.10.0 ou posterior** expõe `ActivityContext::activityExecutionId`, somente leitura e nullable, recebido no claim da atividade. Ele identifica a atividade lógica entre tentativas. `workflowId` e `runId` identificam a instância e a execução do workflow proprietário; `activityAttemptId` identifica uma tentativa. Não substitua uma identidade lógica ausente por um ID de tarefa, tentativa ou sessão.

O SDK preserva exatamente a string não vazia recebida. Valores omitidos, null, vazios ou que não sejam strings produzem `null`. Use uma chave de negócio da aplicação quando ela não estiver disponível. O [exemplo de chave de serviço do SDK](https://php.durable-workflow.com/build/workflows-activities/#inspect-retry-budget-and-the-owning-workflow) mostra esse fallback; a [referência da propriedade](https://php.durable-workflow.com/api/classes/DurableWorkflow-Worker-ActivityContext.html#property_activityExecutionId) define a API pública. Delimite as chaves por aplicação e efeito, use chaves distintas para efeitos distintos e reconcilie resultados incertos com o destino. A identidade é metadado público, não autoridade do claim nem garantia de efeitos externos exatamente uma vez.

Callbacks remotos comuns e supervisionados cooperativamente leem o campo real do claim. Callbacks de sessão só o expõem quando o claim o inclui. Callbacks locais inline e sem Server que não tenham admissão do Server têm identidade de execução `null`, mesmo quando os IDs do workflow/run pai são conhecidos. O código histórico prepared-local encaminha o ID de admissão validado; esse comportamento de código não comprova suporte prepared-local nativo. São limites de código/fluxo de dados, não observações instaladas de novas tentativas em todos os modos.

## Heartbeats de atividade {#activity-heartbeats}

Para atividades remotas, chame `ActivityContext::heartbeat($details)` durante trabalho de atividade limitado, bem antes do tempo limite de heartbeat configurado. A primeira janela começa na reivindicação pelo runtime, não quando o PHP recebe a tarefa. Latência das requisições, pausas e novas tentativas de transporte consomem essa janela. Siga as [orientações de cadência](../features/heartbeats.md#heartbeat-cadence-and-receipts).

O método retorna `void`. No caminho direto do handler, uma resposta de parada lança `ActivityCancelled`. Falhas HTTP e de transporte de `Client::heartbeatActivityTask()` aparecem como `ServerException`. Um worker com supervisão cooperativa pode parar ou abandonar seu callback quando um heartbeat ou uma verificação de posse falha, em vez de entregar uma resposta normal ao código da atividade. Não suponha que a limpeza sempre será executada, não suprima um erro de perda de autoridade nem envie sucesso depois de perdê-la.

### Retomar após um heartbeat confirmado {#resume-activity-checkpoint}

Quando o worker e o servidor oferecem a versão 1 da retomada por heartbeat, um heartbeat com dados da aplicação pode gravar um checkpoint para a execução lógica da atividade. No início de uma nova tentativa, use `$context->lastHeartbeatCheckpoint()` para ler o snapshot fixo e o horário original de confirmação. Uma tentativa compatível sem dados gravados retorna `null`. Um contexto incompatível informa `ActivityHeartbeatResumeUnavailable`.

Se a confirmação do heartbeat se perder, retome a partir do estado que o servidor gravou. A política de novas tentativas e os prazos continuam valendo. Use chaves de idempotência estáveis e confira o comprovante do provedor antes de repetir uma operação externa. A operação externa tem seu próprio commit. [Novas tentativas de atividades e idempotência](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [Exemplo de checkpoint do SDK](https://github.com/durable-workflow/sdk-php/blob/3.33.0/docs/sdk-reference.md#resume-an-activity-from-its-last-acknowledged-heartbeat).

Quando uma operação externa exige posse exclusiva, faça o provedor rejeitar tokens de fencing obsoletos.

## Executar um worker PHP remoto {#run-a-remote-php-worker}

Handlers de workflow são callables comuns executados como código linear
dentro de uma Fiber gerenciada. Chame operações como
`WorkflowContext::activity()` diretamente; o SDK suspende a Fiber em decisões
duráveis e retorna resultados registrados durante o replay sem repetir a
atividade externa. Não declare um workflow como Generator nem use yield com
comandos `WorkflowContext`: resultados Generator são rejeitados. O worker
gerenciado registra seus nomes de tipo de workflow e atividade, faz poll no
protocolo público, envia heartbeats, conclui ou falha tarefas e trata o
encerramento gracioso quando `pcntl` está disponível.

### Seleção da primeira conclusão {#first-completion-selection}

Use `WorkflowContext::select()` para iniciar dois membros independentes, como
uma atividade, um workflow filho, um temporizador, uma espera por condição ou
um grupo de workflows filhos, e retomar a partir do primeiro vencedor
confirmado duravelmente. O Native Server admite apenas os pares que lista em
`selection_member_pairs` e recusa outras formas; consulte
[pares de seleção](../features/concurrency.md#selection-pairs).
O `SelectionResult` retornado contém chaves e identidades estáveis dos membros
e um handle por membro:

```php
$selected = $ctx->select([
    'resolver' => fn () => $ctx->activity('resolve-request', [$requestId]),
    'deadline' => fn () => $ctx->sleep(2),
]);

if ($selected->key === 'deadline') {
    $selected->handles['resolver']->cancel();
}
```

A seleção não cancela os não vencedores. Chame `await()` em um handle para
consumir seu resultado eventual ou `cancel()` para registrar cancelamento
explícito. Um worker frio ou replay de histórico concluído consome o vencedor
registrado mesmo quando eventos de entrada duplicados ou posteriores e eventos
terminais aparecem em outra ordem de entrega. `cancel()` retorna void e não
informa seu resultado terminal. Somente o histórico
`SelectionOperationCancelled` prova que o cancelamento venceu; o replay avança
além de uma solicitação de cancelamento sem marcação e, se a operação concluiu
primeiro, `await()` ainda retorna esse resultado.

### Durações {#durations}

A partir do SDK PHP 3.9.0, temporizadores e tempos limite de workflow aceitam
strings e intervalos de duração. `sleep()`,
`deferTimer()`, o `timeout` de `waitCondition()` e `deferCondition()`, as opções
de tempo limite de atividades, as opções `execution_timeout_seconds` e
`run_timeout_seconds` de workflows filhos e a opção `wait_timeout_seconds` de
operações de serviço aceitam segundos como int ou float, uma string como
`'30 minutes'`, ou um `DateInterval` ou `CarbonInterval`:

```php
use Carbon\CarbonInterval;

$verified = $ctx->waitCondition(
    static fn (): bool => $ctx->signals('verify') !== [],
    key: 'email-verified',
    timeout: '30 minutes',
);

$ctx->sleep(CarbonInterval::hours(2));

$receipt = $ctx->activity('payments.capture', [$orderId], [
    'start_to_close_timeout' => '30 seconds',
    'schedule_to_close_timeout' => '10 minutes',
]);
```

Cada valor é convertido uma única vez em segundos inteiros, arredondando para
cima; assim, `'30 minutes'`, `1800` e `CarbonInterval::minutes(30)` registram o
mesmo histórico. Strings são convertidas exatamente como fazem `timer()` e
`await()` na biblioteca Laravel embarcada, então as durações continuam iguais
quando você migra para o modo de serviço. O SDK rejeita strings ISO 8601 como `'PT30M'`
(passe `new DateInterval('PT30M')` em vez disso), valores negativos, frações de
um mês ou de uma unidade de calendário maior, partes com mais de 15 dígitos inteiros
e texto que não pode ser interpretado. Uma string numérica como `'30'` mantém seu
significado anterior: temporizadores e tempos limite de condição a arredondam
para cima em segundos inteiros, e as opções de atividades e de workflows filhos
a repassam sem alteração. Uma duração zero é válida para temporizadores,
esperas por condição e `wait_timeout_seconds`; tempos limite de atividades e de
workflows filhos exigem pelo menos um segundo. Releases anteriores do SDK aceitam
apenas segundos. O SDK PHP 3.9.0 adiciona `nesbot/carbon` como dependência
obrigatória para interpretar durações. O SDK PHP 3.52.0 e versões posteriores
exigem Carbon 3.15.2 ou posterior (`^3.15.2`) e deixam de oferecer suporte ao
Carbon 2, que não tem correção para
[GHSA-5m4p-gmwq-gpww](https://github.com/advisories/GHSA-5m4p-gmwq-gpww) nem
[GHSA-2v85-79j8-g549](https://github.com/advisories/GHSA-2v85-79j8-g549). Se
outras dependências da sua aplicação mantêm o Carbon em 2.x, migre para o
Carbon 3 antes de atualizar o SDK. Strings de duração muito grandes com partes em
milissegundos ou microssegundos podem ser convertidas em segundos inteiros
diferentes no Carbon 3 e no Carbon 2. Antes que workers com Carbon 3 façam o
replay de históricos registrados com Carbon 2, verifique essas durações ou
troque-as por segundos inteiros. A
[referência de durações do SDK PHP](https://php.durable-workflow.com/build/workflows-activities/#durations)
lista todas as unidades.

## Horário do workflow seguro para replay {#replay-safe-workflow-time}

`WorkflowContext::replayNow()` retorna o horário de negócio UTC seguro para
replay como `DateTimeImmutable`. Na entrada normal, é o início do run (para um sucessor de redrive, o início do run original) vindo do
`replay_clock` da tarefa (Server 3.6.0 e posteriores). Depois de cada passo
durável consumido compatível (atividades, temporizadores, workflows filhos,
grupos validados), é o horário registrado desse passo. Uma espera de condição
marcada para o relógio de resolução v1 retorna seu instante de resolução
registrado quando um sinal a satisfaz (PHP SDK 3.39.0 e posteriores, com o
Server nativo 3.34.0 ou o Workflow 2.48.0). Qualquer outra espera de condição
satisfeita mantém o valor anterior, e uma espera de condição que expira retorna
o horário registrado do seu temporizador de timeout (PHP SDK 3.37.0 e
posteriores). Veja [Esperas de condições](./python.md#condition-wait-clock).
Leituras repetidas entre passos duráveis retornam o mesmo valor, e cada replay
retorna os mesmos valores. Depois de `select()`, o relógio retorna o horário registrado da decisão de seleção (PHP SDK 3.36.0 e posteriores), mesmo quando um membro perdedor termina mais tarde. Ordene os eventos emitidos por offset do stream, sequência da outbox ou um contador local ao workflow, não por este horário.

Quando o SDK não consegue comprovar o horário, ele lança
`DurableWorkflow\Exception\ReplayClockUnavailable`. Isso inclui efeitos
colaterais, marcadores de versão e atividades locais, que continuam
indisponíveis até que o Core defina um horário persistido para eles. Uma
leitura do relógio logo depois de um desses passos não é portável entre runners
nem em frotas mistas; veja
[Leituras do relógio após passos inline não são portáveis](./python.md#inline-step-clock-reads).
Handlers de consultas e atualizações leem snapshots do histórico e nunca reconstroem o
corpo do workflow. Veja a
[semântica de relógio entre SDKs](./python.md#advancing-replay-clock) para a
lista completa, o status de lançamento e a nota de atualização.

## Limpeza de tempo limite e orçamento de histórico {#timeout-cleanup-and-history-budget}

O SDK PHP 3.63.0 e posteriores definem a
[limpeza acionada pelo prazo](../features/timeouts.md#timeout-cleanup) no início.
`Client::startWorkflow()`, `signalWithStart()` e `prepareSignalWithStart()`
aceitam `timeoutCleanupSeconds`, enviado apenas quando definido. Um filho aceita a
opção `timeout_cleanup_seconds`, em segundos ou em qualquer formato de duração. O SDK
recusa uma reserva fora do intervalo de 1 a 86.400 segundos, ou que não seja menor que
cada tempo limite definido, antes de enviar a requisição. Quando nenhum worker ativo na
fila anuncia a limpeza de tempo limite, o início lança
`DurableWorkflow\Exception\TimeoutCleanupNotSupported`. Esse é o
`422 timeout_cleanup_not_supported` do Server, com a fila em `$taskQueue`. Um worker
PHP anuncia a limpeza de tempo limite quando é executado com
`enableCooperativeCancellation: true`.

```php
$client->startWorkflow('orders.process', $orderId, 'orders',
    executionTimeoutSeconds: 3600,
    timeoutCleanupSeconds: 120,
);
```

`WorkflowContext::historyBudget()` retorna o
[orçamento de histórico](../features/continue-as-new.md#history-budget) do Server para a
tarefa de workflow atual: `eventCount`, `sizeBytes`, `fanOut`, `pressure`,
`pressureDimensions` e `continueAsNewRecommended`. A primeira execução registra a
leitura no histórico como um efeito colateral, e cada replay retorna o valor registrado.
Portanto, um loop que continua como novo seguindo a recomendação continua na mesma
iteração em todo replay. Cada chamada registra um evento.

## Compatibilidade de entrada e recuperação {#entry-compatibility-and-recovery}

**Suporte publicado.** O SDK PHP 2.5.4 introduziu a proteção de entrada abaixo, com roteamento e recuperação no Server 2.9.9. Essas são as versões mínimas para esses recursos; instale as versões estáveis atuais para receber correções de segurança.

O worker gerenciado verifica a entrada posicional registrada do handler antes de entrar em sua Fiber. Argumentos obrigatórios ausentes ou tipos PHP declarados incompatíveis geram `DurableWorkflow\Exception\WorkflowEntryArgumentsMismatch` e o motivo de tarefa `workflow_entry_arguments_mismatch`. Valores padrão opcionais preenchem apenas entradas omitidas; nunca substituem um valor registrado incompatível. Um `TypeError` lançado após a entrada bem-sucedida continua sendo uma falha da aplicação.

O worker anuncia `workflow_entry_arguments_validation` automaticamente. Com o suporte correspondente do Server, a tarefa recusada fica bloqueada para replay e a execução original permanece não terminal. Um runtime antigo pode tentar executar novamente a tarefa com falha, portanto atualizar apenas o SDK não estabelece o contrato completo de recuperação.

Inspecione o original com `Client::describeWorkflow($workflowId, $runId)` e o endpoint de depuração da execução selecionada. Restaure código compatível antes de chamar `Client::repairWorkflow($workflowId, $runId)` e verifique se a mesma execução continua sem alterar entrada, histórico, identidade de roteamento ou prazos. Não capture essa falha dentro do corpo do workflow nem repare repetidamente código incompatível. Consulte o [procedimento de recuperação de serviço](../failures-and-recovery.md#service-entry-recovery) e o [roteamento de definições](./worker-compatibility-routing.md#definition-fingerprint-evolution).

## Pontes Laravel e Symfony {#laravel-and-symfony-bridges}

O mesmo pacote distribui integrações de primeira parte para
[modo de serviço Laravel](https://github.com/durable-workflow/sdk-php#laravel-service-mode)
e [modo de serviço Symfony](https://github.com/durable-workflow/sdk-php#symfony-service-mode).

A partir do SDK PHP 3.51.0, a ponte Laravel lê as
[variáveis de ambiente compartilhadas por todos os SDKs](./sdk-environment.md)
para a URL do Server, as credenciais, o namespace e a fila de tarefas.

Para migrar uma aplicação Laravel existente do Workflow v1 ou da biblioteca
embarcada para esta ponte, incluindo drenagem e rollback, siga
[Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/).

### Registrar os handlers da integração Laravel {#laravel-bridge-handlers}

O worker Laravel em modo de serviço atende apenas as classes listadas em `handlers` no
`config/durable-workflow.php`. Ele resolve cada classe listada pelo container e registra os
métodos `#[Workflow]` e `#[Activity]` dela. Ele não procura classes com atributos na aplicação,
então uma classe que não está na lista nunca é atendida, e o worker não avisa sobre isso.
Adicione cada nova classe de workflow ou de atividade à lista na mesma alteração:

```php
// config/durable-workflow.php
'handlers' => [
    App\Workflows\OrderWorkflow::class,
    App\Activities\OrderActivities::class,
],
```

Depois que `php artisan durable-workflow:worker` se registra no Server, ele exibe os tipos de
workflow e de atividade que atende:

```text
Registered and polling: runtime=localhost:8080 namespace=default queue=php-workers workflows=[orders.process] activities=[orders.charge, orders.refund] credential_role=worker.
```

Confira se cada tipo de que a implantação precisa aparece em `workflows=[...]` ou
`activities=[...]`, inclusive atividades chamadas por workflows em Rust ou Python. O worker
também registra os mesmos valores no log como `worker.registered_and_polling`, com
`workflow_types` e `activity_types` no contexto, para que uma verificação de implantação possa
lê-los do log. Com a lista `handlers` vazia, o worker se recusa a iniciar.
[Opções de atividade entre SDKs](./activity-options.md) relaciona as opções que workflows em
PHP, Python e Rust passam para a mesma atividade.

## Interceptadores de worker {#worker-interceptors}

Os interceptadores de worker estão disponíveis a partir do SDK PHP 3.32.0. Passe
`interceptors` ordenados para `Worker::create()` (ou para o construtor de `Worker`) para adicionar
logs de auditoria, tags de métricas, contexto de tenant ou tracing em torno de cada tarefa uma única vez,
em vez de em cada handler. Cada interceptador implementa
`DurableWorkflow\Worker\Interceptor\WorkerInterceptor`; estenda
`PassthroughWorkerInterceptor` para implementar apenas os hooks de que precisar. O formato
dos hooks corresponde aos interceptadores dos SDKs [Python](./python.md#worker-interceptors) e
[Rust](./rust.md#worker-interceptors).

Este interceptador de auditoria registra em log o resultado de cada tarefa de workflow e cada tentativa de atividade:

```php
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Interceptor\ActivityInterceptorContext;
use DurableWorkflow\Worker\Interceptor\PassthroughWorkerInterceptor;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskInterceptorContext;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskOutcome;
use Psr\Log\LoggerInterface;

final class AuditInterceptor extends PassthroughWorkerInterceptor
{
    public function __construct(private readonly LoggerInterface $audit)
    {
    }

    public function executeWorkflowTask(WorkflowTaskInterceptorContext $context, callable $next): WorkflowTaskOutcome
    {
        $outcome = $next($context);
        $this->audit->info('workflow task', [
            'workflow_id' => $context->workflowId,
            'workflow_type' => $context->workflowType,
            'attempt' => $context->workflowTaskAttempt,
            'replayed_history' => $context->replaying,
            'commands' => $outcome->commandTypes(),
        ]);

        return $outcome;
    }

    public function executeActivity(ActivityInterceptorContext $context, callable $next): mixed
    {
        $this->audit->info('activity started', [
            'activity_type' => $context->activityType,
            'attempt' => $context->attemptNumber,
            'workflow_id' => $context->workflowId,
        ]);
        try {
            return $next($context);
        } finally {
            $this->audit->info('activity finished', ['activity_type' => $context->activityType]);
        }
    }
}

$worker = Worker::create($client, 'orders', container: $container,
    interceptors: [AuditInterceptor::class]);
```

| Hook | Contexto | Retorno de `$next` |
| --- | --- | --- |
| `executeWorkflowTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `workflowId`, `runId`, `workflowTaskAttempt`, `historyLength`, `replaying` (também `replayState()`), `updateId`, `observabilitySupported` | `WorkflowTaskOutcome` com uma cópia dos comandos |
| `executeActivity($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `activityType`, `arguments`, `attemptNumber`, `taskId`, `activityAttemptId`, `workflowId`, `runId`, `local`, `activityContext`, `observabilitySupported` | o resultado da atividade |
| `executeQueryTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `queryName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | o resultado da consulta |
| `executeUpdateValidation($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `updateName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | `UpdateValidationOutcome` com `approved`, `reason`, `message`, `failureType`, `validationErrors` |

Os interceptadores executam na ordem em que você os lista. O primeiro interceptador é o
wrapper mais externo: ele executa primeiro antes da tarefa e por último depois dela. Cada hook
chama `$next($context)` para continuar a cadeia. Quando o tracing está configurado, os
spans internos do worker permanecem como os mais externos, de modo que os interceptadores executam dentro do
span ativo da tarefa.

Interceptadores de tarefa de workflow não conseguem quebrar o determinismo:

- `executeWorkflowTask` envolve o código do workflow que produz os comandos de uma tarefa
  de workflow, uma vez por tentativa da tarefa. `replaying` é `true` quando tarefas de workflow
  anteriores já registraram comandos, de modo que o código do workflow reexecutou primeiro esse
  prefixo confirmado. O resultado contém apenas os comandos que esta tarefa adiciona;
  comandos reproduzidos nunca são reenviados.
- `replayState()` informa o mesmo como o `WorkflowReplayState` que
  `WorkflowContext::replayState()` usa: `Replaying` ou `Executing`.
- Uma tentativa repetida (`workflowTaskAttempt > 1`) pode repetir um resultado cuja tarefa
  falhou, portanto torne idempotentes as gravações de auditoria externas.
- Tarefas de atualização (com `updateId` definido) executam o handler de atualização sobre o estado confirmado
  sem reexecutar o corpo do workflow; para elas, `replaying` apenas informa que
  existem comandos anteriores.
- O worker envia exatamente os comandos que o código do workflow produziu. O
  resultado é uma cópia; retornar um resultado diferente, ou passar um contexto
  diferente para `$next`, não altera nada.
- Uma falha do código do workflow chega ao worker inalterada, mesmo que um
  interceptador a capture e retorne normalmente.
- Uma exceção lançada por um interceptador faz a tarefa de workflow falhar. Nada é
  registrado e o Server tenta executar a tarefa novamente. Pular `$next`, ou chamá-lo mais
  de uma vez, faz a tarefa falhar com `WorkflowTaskInterceptorViolation`.

Interceptadores de validação de atualização (`executeUpdateValidation()`)
envolvem a execução do validador de uma atualização antes que o Server aceite a
atualização. Eles veem a decisão como um `UpdateValidationOutcome` somente
leitura e não podem alterar a decisão, os argumentos da atualização nem o
histórico que o validador lê: o validador sempre executa em modo somente leitura
na sua própria Fiber, com a cópia da tarefa mantida pelo worker, e o worker
responde com a decisão do próprio validador. Uma exceção do interceptador, ou
pular `$next` ou chamá-lo mais de uma vez
(`UpdateValidationInterceptorViolation`), responde à tarefa com
`update_validation_worker_failed`, então a atualização não é aceita e quem
chamou pode tentar novamente.

Interceptadores de atividade e de consulta podem alterar argumentos com
`$context->withArguments(...)` e podem alterar o valor retornado, porque
resultados de atividade são registrados uma única vez e consultas não registram nada. Exceções
de atividade passam por todos os interceptadores, a menos que um deles as trate. Interceptadores
de atividade envolvem atividades remotas e locais; `local` as diferencia. Com
cancelamento cooperativo, os callbacks de atividades remotas, locais cooperativas e locais preparadas
e seus interceptadores executam no processo filho da atividade, portanto alterações de memória
ali não chegam ao processo do worker.

### Configuração de contêiner e de framework {#worker-interceptor-configuration}

Passe instâncias ou nomes de classe de interceptadores. Nomes de classe são resolvidos a partir do
contêiner PSR-11 passado ao worker, da mesma forma que os handlers com atributos.
Sem um contêiner, um nome de classe não pode ter argumentos obrigatórios no construtor.

No modo de serviço do Laravel e do Symfony, liste as classes de interceptadores em
`worker.interceptors`. Elas são resolvidas a partir do contêiner do framework nessa
ordem:

```php
// config/durable-workflow.php
'worker' => [
    'interceptors' => [App\Durable\AuditInterceptor::class],
],
```

```yaml
# config/packages/durable_workflow.yaml
durable_workflow:
  worker:
    interceptors:
      - App\Durable\AuditInterceptor
```

A [referência do SDK PHP](https://github.com/durable-workflow/sdk-php/blob/main/docs/sdk-reference.md#worker-interceptors)
traz o contrato completo dos interceptadores.

## Resultados de consulta com valores binários {#query-binary-results}

O PHP SDK 3.18.2 corrige a conclusão de consultas para resultados Avro válidos com bytes `AvroBinaryValue` aninhados. `result_envelope` continua sendo a representação autoritativa. O SDK omite apenas a projeção simples opcional `result` quando não pode ser codificada em JSON; resultados comuns compatíveis com JSON mantêm essa projeção.

Os [controles instalados do PHP 3.18.2 publicado / Server nativo 3.9.1](https://github.com/durable-workflow/sdk-php/pull/415#issuecomment-6858062312) (PHP 8.3.36, linux/amd64, SQLite) verificam uma ida e volta real do Worker para bytes binários aninhados, JSON comum, zero com sinal e `null`, além de conclusão do workflow e desregistro limpo do Worker. É uma correção compatível de consultas; não adiciona capability nem estabelece suporte completo a chaves de requisição ou limpeza por timeout. Consulte o [guia PHP de consultas](https://php.durable-workflow.com/build/messages/#register-a-read-only-query).

## Ler uma atualização aceita mais tarde {#read-an-update-outcome}

O PHP SDK %%artifact.publishedPhpSdkVersion%% selecionado permite ler uma atualização retida pelo ID estável sem admiti-la novamente. `Client::updateOutcome($workflowId, $updateId)` usa `waitFor: 'completed'` por padrão: trabalho pendente lança `UpdateStillPending`; um resultado concluído pode legitimamente ser `null`. `updateOutcomeReceipt()` usa `waitFor: 'accepted'` por padrão e retorna o recibo do Server para inspecionar `update_status` e `wait_timed_out` separadamente do resultado concluído.

Essas leituras GET exigem a capability `update_outcome_reads` (Server nativo 3.6.0 ou posterior). Sem ela, o SDK lança `LogicException` e não reenvia a atualização. Uma exceção pendente do `updateWorkflow()` inicial preserva o ID de requisição do chamador. Uma leitura GET pendente preserva `updateId`, mas a chave original pode estar indisponível: `$pending->requestId` então é `''`, ou seja, desconhecida. Continue lendo com esse ID de atualização; nunca envie uma chave vazia, inferida ou com hash interno como ID original.

O [guia PHP publicado](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update) mostra o handler e a jornada do cliente. Os [controles com PHP 3.18.1 instalado / Server nativo 3.9.1](https://github.com/durable-workflow/sdk-php/pull/411#issuecomment-6855609359) verificam leituras de pendente até concluído com null sem uma segunda admissão, além do [tratamento do tamanho de conclusão](./server-config-reference.md#workflow-task-completion-size). Essa evidência não estabelece aceitação completa de chaves no #216 compartilhado nem suporte nativo a limpeza por timeout.

### Falhas de entrada e replay de atualizações {#update-input-and-replay-failures}

A partir do SDK PHP 3.44.0, um worker que não conseguir decodificar ou vincular os argumentos de uma atualização atribuída informa `update_argument_decode_failed` com texto fixo antes de chamar o handler. A atualização falha e a execução continua. Durante o replay, argumentos ilegíveis de uma atualização persistida fazem a tarefa do workflow falhar com `payload_type_mismatch` e a sequência do evento no histórico. Um worker compatível pode retomar a mesma execução. O PHP lê atualizações registradas com `updates()` sem executar novamente seus handlers.

Sem proteção de payload, o Native Server recusa, no envio, argumentos que não correspondem ao contrato do handler da execução e retorna `invalid_update_arguments`. A atualização não é atribuída a nenhum worker. Com proteção de payload, o worker verifica os argumentos.

No Native Server 3.35.0, o recibo de falha entregue ao chamador contém uma mensagem e um ID de falha. O tipo de exceção aparece somente no evento de histórico `UpdateCompleted` sem proteção. Com proteção de payload, o Native registra `ProtectedUpdateFailed` e devolve a mensagem genérica “Protected update execution failed.”. [Server #1508](https://github.com/durable-workflow/server/issues/1508) acompanha a preservação do código fixo em falhas protegidas.

## Atualizar para o SDK PHP 3.12 a 3.14 {#upgrade-to-3-12-through-3-14}

PHP `^8.1`, os pisos da ponte Laravel, o protocolo de workers `1.20` e o plano de controle `2` não mudam em relação à 3.11. Verifique estas mudanças de comportamento antes de implantar:

- **Updates que ultrapassam a espera.** A partir da 3.13, quando uma espera `waitFor: 'completed'` termina antes de o update acabar, `Client::updateWorkflow()` e `WorkflowHandle::update()` lançam `UpdateStillPending`. Versões anteriores devolviam o recibo do Server como se fosse o resultado do update. Para continuar esperando, chame o update de novo com `$pending->requestId`. Isso não aplica o update duas vezes.
- **Registro de worker obsoleto.** A partir da 3.13, `Worker::run()` se registra de novo após `stale_worker_registration` em vez de parar. As tarefas que o worker isolado mantinha são descartadas sem conclusão. O Server oferece de novo as tarefas de workflow e dá outra tentativa a uma atividade se a [política de novas tentativas](./activity-options.md#default-attempts) dela permitir. Cada recuperação registra `worker.reregistered` e incrementa `durable_workflow_worker_reregistrations`. Passe `stopOnStaleRegistration: true` para manter o comportamento antigo.
- **Backoff de atividades locais.** A partir da 3.13, uma atividade local com mais tentativas do que entradas em `backoff_seconds` repete o último atraso em vez de tentar de novo imediatamente, como as atividades agendadas pelo Server.
- **Esperas de condição em grupos no Server native.** O Server native ainda não aceita uma espera de condição ou de sinal dentro de `all()` ou `parallel()`. A partir da 3.13.1, o worker faz essa tarefa de workflow falhar com `grouped_condition_wait_unsupported` e continua rodando, em vez de encerrar. Aguarde a condição fora do grupo.

Novidades destas versões:

- **Sufixos de histórico sticky (3.14).** Os workers anunciam `sticky_history_suffix`. No Server 3.5.0 ou posterior, um worker que já tem o histórico de uma execução recebe só os eventos após a sequência que guardou em cache. Um sufixo que não continua exatamente o histórico em cache é descartado e o histórico completo é buscado. Servers mais antigos continuam enviando o histórico completo.
- **Origem do schedule (3.13).** `WorkflowContext::scheduleOrigin()` retorna o id do schedule, o horário da ocorrência e o número do disparo que iniciou a execução, ou `null` em um início comum. O valor é o mesmo no replay. A partir do Server 3.5.0, uma execução que continua como nova mantém sua origem de schedule.
- **Continuações de atividade (3.12).** Passe `enableActivityContinuation: true` ao construtor de `Worker` para enviar os próximos comandos do workflow junto com um resultado de atividade bem-sucedido quando o Server anuncia `activity_workflow_continuation` (Server native 3.4.0 ou posterior). O padrão é `false`. Ativá-la hoje custa vazão: no nosso benchmark sob carga, os workflows ficaram 24–49% mais lentos com ela ativada e usaram o dobro de transações de banco de dados ([medição](https://github.com/durable-workflow/server/issues/1078)). Use a 3.12.1 ou posterior se ativar, e esvazie ou desative esses workers antes de rebaixar o Server ou adicionar nós de Server mais antigos. A partir do PHP SDK 3.38.0, omitir a opção usa a versão 2 das continuações de atividade quando o Server a negocia e, caso contrário, mantém a conclusão comum. Passe `false` para desativá-la ([guia de workers](https://github.com/durable-workflow/sdk-php/blob/main/docs/portal/build/workers.md#activity-continuations)).

Veja o [changelog da 3.14.0](https://github.com/durable-workflow/sdk-php/blob/3.14.0/CHANGELOG.md) para a lista completa.

## Atualizar para o SDK PHP 3.10 e 3.11 {#upgrade-to-3-10-and-3-11}

Leia o [guia de atualização do SDK PHP](https://github.com/durable-workflow/sdk-php/blob/3.11.0/docs/portal/operate/upgrading.md)
antes de implantar. Atualize juntos todos os workers que podem receber trabalho
de uma fila de tarefas, incluindo pools de standby e de escalonamento automático.

- **Ponte Laravel.** A partir da 3.10, a ponte Laravel do modo de serviço segue
  o Workflow 2.21: PHP `^8.2` e Laravel com patches `^12.69.0|^13.30.0`. Laravel
  10 e 11 deixam de ser suportados. O provider recusa versões de framework e PHP
  não suportadas ou desconhecidas antes de registrar qualquer coisa. O SDK
  básico mantém suporte a PHP `^8.1` e Symfony 6.4/7/8.
- **Fingerprints de condição.** A partir da 3.10, novas esperas por condição
  registram fingerprints de predicado v2 (`dwphp2:sha256:`). Workers mais
  antigos os rejeitam, então reverter workers para versões anteriores à 3.10
  depois que existirem esperas v2 pode fazer o replay falhar. Pare ou drene os
  workers antigos antes que os substitutos iniciem, implante os fontes PHP de
  forma atômica e reinicie todo worker de longa duração, inclusive workers que
  usam OPcache. Workers que fazem replay de esperas v2 precisam do tokenizer do
  PHP. Esperas v1 existentes continuam exigindo correspondência exata da linha
  do código-fonte.
- **Credenciais estáticas.** A partir da 3.10, credenciais estáticas são
  validadas exatamente como fornecidas. UTF-8 malformado, espaços em branco
  Unicode em qualquer extremidade e caracteres de controle embutidos agora
  geram falha em vez de serem removidos ou ignorados. Verifique os valores
  compartilhados, de cliente, de worker e de repasse entre processos do
  framework antes de atualizar.
- **Prazos de ocorrência.** Na 3.11, uma nova espera por condição de nível
  superior mantém seu primeiro prazo entre despertares falsos quando o Server
  anuncia `condition_wait_occurrence_deadline` (Server nativo 3.3.0 ou
  posterior). Sem essa capacidade, os workers enviam os mesmos comandos de
  antes. Esperas por condição agrupadas ainda não aderem. Em um Server mais
  antigo, atualize todos os workers da fila para a 3.11 antes de atualizar o
  Server. Em um Server que já anuncia a capacidade, drene ou pare todos os
  workers mais antigos antes que qualquer worker 3.11 consuma a fila. Depois
  que existir uma espera ancorada, não reverta os workers dessa fila para
  versões anteriores à 3.11.

O SDK PHP 3.10 também adiciona `WorkflowContext::startChildWorkflow()`, que
retorna um `ChildWorkflowHandle` assim que o início do filho é confirmado e
exige um runtime que anuncie `child_workflow_start_turn`. Outras adições são
`ActivityContext::activityExecutionId`, declarações tipadas opcionais para
`upsertSearchAttributes()`, iteradores preguiçosos de lista e histórico de
workflows e a opção de Worker `enableCompletionPipelining`, cujo padrão é
`false`. Polls transportados pela conclusão são usados somente quando o runtime
os anuncia. Consulte o
[changelog da 3.11.0](https://github.com/durable-workflow/sdk-php/blob/3.11.0/CHANGELOG.md)
para a lista completa.

## Limite do protocolo e dos releases {#protocol-and-release-boundary}

O SDK declara sua faixa de servidores suportados, versão do protocolo de
workers, versão do plano de controle e codecs de payload nos metadados
Composer. O servidor também publica seu conjunto aceito de protocolos e codecs
em `GET /api/cluster/info`. Verifique a descoberta do runtime na implantação
em vez de deduzir compatibilidade da versão de patch do servidor.

O SDK PHP é versionado independentemente do pacote Laravel. Mantenha a versão
publicada exata fixada nos exemplos executáveis e avalie as notas de release ao
atualizar o SDK. A compatibilidade segue o contrato declarado pelo SDK, não a
igualdade de números de versão entre pacotes.

## Referências relacionadas {#related-references}

- [Server independente](/docs/polyglot/server/)
- [Modos de implantação](/docs/polyglot/deployment-modes/)
- [Protocolo de workers](/docs/polyglot/worker-protocol/)
- [Índice de capacidades](/docs/capabilities/)
- [Portal do desenvolvedor PHP](https://php.durable-workflow.com/)
- [Referência da API PHP](https://php.durable-workflow.com/api/)
- [Contrato executável de início rápido PHP](https://php.durable-workflow.com/quickstart-contract.json)
- [Código-fonte do SDK PHP](https://github.com/durable-workflow/sdk-php)

## Execuções abertas em uma ramificação de versão {#workflow-version-usage}

O SDK PHP 3.19.0 e posteriores oferecem `Client::workflowVersionUsage($workflowType, $changeId, $minVersion, $state, $limit, $cursor)`. Ele retorna uma página tipada de execuções abertas: contagens de execuções legacy, current e unknown, o estado, a versão registrada e o motivo de unknown de cada execução, e um `nextCursor` opaco. Exige um servidor que anuncie `capabilities.workflow_version_usage` (Server 3.12.0 ou posterior). Servidores mais antigos lançam `ServerCapabilityUnavailable` antes de enviar qualquer solicitação de uso. Use-o na [verificação de uso de versões](/docs/features/versioning/#check-version-usage) antes de aposentar uma ramificação de versão.

## Páginas de lista e histórico de workflows {#workflow-list-and-history-pages}

Estas chamadas publicadas retornam **uma página**, não uma leitura completa automática: `Client::listWorkflows(...)` / `Client::workflowHistory(...)`. Continue com o token opaco retornado preservando namespace, filtros e workflow/execução selecionados; encerre no token nulo/vazio e trate erros de página. Uma página parcial não é um bundle de replay. Use a API de exportação de histórico do SDK para replay sem servidor. O [cliente publicado PHP 3.2.0](https://github.com/durable-workflow/sdk-php/blob/3.2.0/src/Client.php) define os parâmetros de página.

O SDK PHP 3.10.0 e posteriores também oferecem `Client::iterateWorkflows()` e `Client::iterateWorkflowHistory()`. Eles leem de forma preguiçosa uma listagem completa de workflows ou o histórico de uma execução exata, uma página por vez, preservando o cursor opaco, o namespace e os filtros. Erros em páginas posteriores são propagados, e continuações malformadas ou ciclos de token são recusados em vez de truncar ou entrar em loop. Consulte o [cliente publicado PHP 3.11.0](https://github.com/durable-workflow/sdk-php/blob/3.11.0/src/Client.php).

Uma observação instalada normalmente pelo registro com PHP SDK **3.18.2** e Server nativo **3.8.0** retornou 5 workflows filtrados em 3 páginas de lista com dois itens e todos os 3 eventos da execução original em 2 páginas com dois itens. Ela verificou a criação sob demanda e a primeira entrega, a exclusão de um tipo externo e o cancelamento do registro do Worker. Consulte a [prova instalada](https://github.com/durable-workflow/sdk-php/pull/425#issuecomment-6941089985) e o [guia do cliente PHP](https://php.durable-workflow.com/getting-started/client-setup/). Essa evidência vale apenas para a tupla indicada; não qualifica outra implementação nem outro runtime.

## Relatórios de falha com limites {#bounded-failure-reports}

O SDK PHP **3.5.0** introduziu limites para os relatórios de falha enviados. Os padrões são **62 KiB UTF-8 para a mensagem**, **128 KiB para a pilha**, **64 KiB para os detalhes e diagnósticos opcionais serializados em conjunto** e **1 MiB para o corpo completo codificado em JSON**. Marcadores, escapes JSON, identidade da concessão e outros comandos do lote contam para esse limite do corpo. Um limite de transporte configurado ou informado pelo transporte menor tem precedência. Tipo, classe e código da falha, política de novas tentativas e identidade da concessão são preservados.

`withFailureReportLimit()` retorna um novo cliente com um limite menor para a requisição completa, de 1 a 1.048.576 bytes. Use a instância retornada. Um limite menor declarado pelo transporte também se aplica.

```php
<?php

use DurableWorkflow\Client;

$client = (new Client(
    baseUri: 'https://workflow.example.com',
    controlToken: 'operator-token',
    workerToken: 'worker-token',
))->withFailureReportLimit(512 * 1024);
```

Um marcador visível de truncamento e as contagens originais de bytes identificam os campos reduzidos. Os detalhes Avro permanecem inteiros ou são omitidos por completo. Um envelope obrigatório que não possa ser representado gera `DurableWorkflow\Exception\FailureReportRefused` antes do envio HTTP. As falhas locais são normalizadas antes que o código do workflow as observe. Assim, a primeira execução e o replay a frio veem a mensagem persistida. Uma mensagem local já observada permanece imutável durante o ajuste final do lote.

## Causas de falhas de atividade {#activity-failure-causes}

O PHP SDK **3.53.0** e posteriores podem informar por que uma atividade falhou com uma cadeia de causas portáveis. Encadeie exceções `FailureCause` sob a `ActivityFailure` por meio de `previous`, com a causa imediata primeiro:

```php
use DurableWorkflow\Exception\ActivityFailure;
use DurableWorkflow\Exception\FailureCause;

throw new ActivityFailure('ledger.limit_exceeded', 'The ledger limit was exceeded', 7,
    previous: new FailureCause('ledger.storage_busy', 'Storage busy.',
        new FailureCause('ledger.connection_reset', 'Connection reset.')));
```

O código de workflow as lê com `ActivityFailed::causes()`, que retorna objetos `ActivityFailureCause` com `failureType` e `message`:

```php
use DurableWorkflow\Exception\ActivityFailed;

$reasons = [];
try {
    $context->activity('ledger.post', [$entry]);
} catch (ActivityFailed $failure) {
    foreach ($failure->causes() as $cause) {
        $reasons[] = $cause->failureType.': '.$cause->message;
    }
}
```

O Worker só envia causas quando o Server anuncia a capacidade `activity_failure_cause_chain`, o que exige o Server nativo 3.54.0 ou posterior com `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. Com proteção de payloads, ele não envia nenhuma. A lista para no primeiro elo que não é uma `FailureCause` e na primeira causa que não cabe nos limites anunciados. As strings nunca são aparadas nem truncadas. Se o Server recusar a lista, o Worker registra `worker.activity_failure_causes_refused` e informa a mesma falha mais uma vez sem causas. As causas nunca mudam o tipo informado, os detalhes nem a decisão de nova tentativa.

Os workers de workflow registram `activity_failure_cause_chain_reader`. Atualize-os antes de ativar a configuração do Server. Uma execução que guarda causas só é exportada como envelope portável: `Client::exportPortableWorkflowHistory($workflowId, $runId)` o solicita e o verifica, e `Replayer::replayPortableHistory()` o reproduz. Veja a ordem de implantação em [Cadeias de causas de falhas de atividade](../failures-and-recovery.md#activity-failure-cause-chains).
