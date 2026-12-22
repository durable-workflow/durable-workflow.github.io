---
title: Cancelamento cooperativo
description: Solicite limpeza com prazo limitado em um workflow, seus filhos e suas atividades.
---

# Cancelamento cooperativo {#cooperative-cancellation}

O Server 2.5.0 adiciona cancelamento cooperativo por meio do protocolo 1.20.
Ele exige workers que habilitem explicitamente a cooperação. Verifique a
descoberta do runtime e o suporte a capacidades do SDK antes de usá-lo.

## Solicitar limpeza {#request-cleanup}

Use `requestCancellation()` no SDK PHP, `request_cancellation()` em Python ou
Rust, ou a rota `request-cancellation` do Server. A execução permanece ativa
enquanto o código do workflow trata a solicitação e realiza a limpeza. Uma
limpeza bem-sucedida encerra a execução como `Cancelled`.

```http
POST /api/workflows/{workflowId}/runs/{runId}/request-cancellation
X-Durable-Workflow-Control-Plane-Version: 2
Authorization: Bearer <operator-token>
X-Namespace: <namespace>
Content-Type: application/json

{"reason":"Order withdrawn","cleanup_timeout_seconds":30}
```

A execução selecionada ainda deve ser a atual. A primeira solicitação aceita
retorna HTTP 202. Uma duplicata retorna HTTP 200 com a identidade e o prazo da
solicitação original. Alterar o timeout em uma duplicata não amplia o
orçamento de limpeza.

O contexto imutável de cancelamento expõe os IDs da solicitação e da raiz, o
motivo, o solicitante, a origem, o horário da solicitação original, o prazo e a
linhagem ordenada. O código do workflow o recebe no ponto de entrega registrado.
Chamadas concluídas anteriormente são reproduzidas normalmente. Os auxiliares
determinísticos `deadline()` e `remaining()` permitem que a limpeza tome as
mesmas decisões após uma reinicialização.

O `cancel()` existente fecha uma execução imediatamente e não retoma a limpeza
do workflow. `terminate()` também a fecha imediatamente, com resultado
`Terminated`.

## O que a limpeza pode usar {#cleanup-steps}

Até o Server 3.74.0, inclusive, a limpeza de uma execução cancelada só pode usar
alguns passos:

| Passo | Na limpeza de uma execução cancelada |
| --- | --- |
| Atividade, atividade local, temporizador, efeito colateral | Funciona |
| Esperar um workflow filho iniciado antes da solicitação e que não é cancelado com a execução | Funciona |
| Novo workflow filho | Recusado |
| Grupo paralelo ou seleção, por exemplo uma atividade disputando com um temporizador | Recusado |
| Espera de uma condição ou de um sinal | Recusado |
| Novo escopo de cancelamento, mesmo protegido | Recusado |
| Memo, atributos de busca, marcador de versão | Recusado |

**Um passo recusado faz perder o restante da limpeza.** O Server recusa todas as
tentativas da tarefa de workflow, então nenhum passo posterior é executado.
Quando o tempo de limpeza se esgota, ele fecha a execução como `cancelled` com o
resultado de limpeza `deadline_expired`.

Para evitar isso:

- **Execute os passos um após o outro.** Se o seu SDK consegue iniciar uma
  atividade sem esperar por ela, inicie várias e depois espere por cada uma. Elas
  são executadas ao mesmo tempo sem um grupo.
- **Defina um timeout para a atividade** em vez de colocá-la em disputa com um
  temporizador.
- **Cancele um escopo em vez da execução** se a limpeza precisar de mais. Depois
  do cancelamento de um [escopo](#cancellation-scopes), todos esses passos
  funcionam. Faça o trabalho em um escopo e cancele-o a partir de um handler de
  sinal ou de atualização. A execução então é fechada como concluída, não como
  cancelada, a menos que o workflow a faça falhar.

Memo, atributos de busca, marcador de versão e um novo escopo também são
recusados entre a solicitação e a próxima espera do workflow. Nesse caso, o
workflow nunca recebe o cancelamento.

## Escolher políticas das operações {#choose-operation-policies}

| Política | Workflow filho | Atividade remota | Atividade local |
| --- | --- | --- | --- |
| TryCancel | Solicita limpeza do filho e continua a limpeza do pai | Solicita a parada do callback e continua a limpeza do workflow | Para o callback supervisionado e continua a limpeza |
| WaitCancellationCompleted | Aguarda o resultado terminal registrado do filho | Aguarda o recibo durável de parada do callback original | Aguarda o recibo durável de parada do callback original |
| Abandon | Deixa o filho independente | Deixa a atividade independente sob seu timeout total finito original | Rejeitada antes da admissão |

O encerramento do pai tem uma política separada. `RequestCancellation` envia
uma solicitação cooperativa com a linhagem de cancelamento original e o prazo
limitado. `RequestCancel` mantém seu comportamento legado de cancelamento
imediato.

Cada filho cooperante herda a identidade da solicitação raiz e o orçamento de
limpeza. Um filho pode receber um prazo menor, mas não pode ampliar esse
orçamento. Uma operação abandonada tem vida útil independente e fica fora dessa
espera pela limpeza.

## Supervisão e recuperação {#supervision-and-recovery}

Workers cooperativos observam o cancelamento independentemente dos heartbeats
das atividades da aplicação. PHP usa processos de callback supervisionados.
Python supervisiona callbacks assíncronos e síncronos. Rust supervisiona
futures de callbacks assíncronos. Trabalho desacoplado e serviços downstream
precisam de seu próprio comportamento de cancelamento e idempotência.

A limpeza pode usar um escudo de cancelamento para executar atividades
duráveis e temporizadores; consulte
[o que a limpeza pode usar](#cleanup-steps). O escudo preserva o prazo
original. Se um worker morrer, seu substituto reproduz o mesmo ponto de entrega
e as chamadas de limpeza concluídas antes de retomar. A expiração ou a
terminação revoga a autoridade de execução restante.

A compensação de sagas nos SDKs de PHP e Python é executada sob proteção automaticamente.

Uma tentativa antiga de atividade não pode publicar um resultado depois de ser
isolada por fencing. Efeitos externos já aceitos ainda precisam de idempotência
ou reconciliação na aplicação.

## Escopos de cancelamento {#cancellation-scopes}

Um escopo de cancelamento agrupa atividades, temporizadores e workflows filhos
para que o código do workflow possa cancelá-los juntos enquanto a execução
continua. Escopos exigem um worker cooperativo e um Server que anuncie
`server_capabilities.cancellation_scopes` na versão 1: Native Server
3.58.0 e posteriores. Os SDKs leem a capacidade quando o worker se
registra.

| | Go | PHP | Python | Rust |
| --- | --- | --- | --- | --- |
| Abrir um escopo | `workflow.WithCancellationScope(ctx, opts, body)` | `$context->cancellationScope($body)` | `yield from ctx.cancellation_scope(body)` | `ctx.cancellation_scope(shield_parent, body)` ou `ctx.open_cancellation_scope(shield_parent)` |
| Cancelá-lo | `scope.Cancel(ctx, workflow.ScopeCancelOptions{Reason: reason})` | `$scope->cancel($reason)` | `yield scope.cancel(reason)` | `scope.cancel(Some(reason))?` |
| Protegê-lo | `workflow.CancellationScopeOptions{Shielded: true}` | `shieldParent: true` | `shield_parent=True` | `shield_parent: true` |
| A chamada em espera recebe | `*workflow.CancellationError` com `ScopeID` definido | `WorkflowCancelled` com um `ScopedCancellationContext` | `CancellationScopeCancelled` | `Error::CancellationScopeRequested` |

- Atividades, temporizadores e workflows filhos iniciados no escopo são seus
  membros. Cancelar o escopo registra um comando `request_scope_cancellation`
  quando a tarefa de workflow é concluída. Nada é lançado nesse momento. Um
  timeout de limpeza opcional vai de 1 segundo a 1 hora, com 30 segundos por
  padrão.
- Em uma tarefa de workflow posterior, a chamada de escopo que o workflow está
  aguardando recebe o cancelamento. O Server isola por fencing as atividades e
  os temporizadores do escopo e pede que cada workflow filho seja cancelado sob
  sua política de cancelamento. Um filho com `WaitCancellationCompleted` retém
  a entrega até ser encerrado. Capture o cancelamento do escopo para continuar
  depois do escopo.
- O histórico registra a solicitação e sua entrega, então o replay lança o
  cancelamento na mesma chamada.
- Escopos podem ser aninhados. Cancelar um escopo alcança seus escopos internos
  não protegidos. Um escopo protegido não é alcançado nem pelo cancelamento do
  escopo pai nem pelo cancelamento da execução, então seus membros são
  executados até a conclusão.
- O cancelamento da execução ainda alcança todo escopo não protegido. Depois
  que o cancelamento de uma execução é solicitado, nenhum novo escopo é aberto.
  Escopos pertencem a uma única execução: uma execução continuada começa sem
  nenhum.
- No Native 3.67.0 e posteriores, uma atividade dentro de um escopo pode usar
  `Abandon` no Go 1.17.0, no PHP 3.62.0, no Python 2.54.0 e no Rust 6.6.0, quando o Server
  lista `abandon` em
  `cancellation_scopes.activity_cancellation_policies`. O cancelamento do escopo
  deixa a atividade em execução até que ela termine ou que seu timeout
  schedule-to-close expire, e seu resultado é registrado normalmente. Uma espera
  posterior por ela retorna esse resultado somente se o histórico o tiver
  registrado antes da entrega do cancelamento do escopo.
- No Native 3.63.0 e posteriores, esperas de sinal e de condição entram em um
  escopo com o Go 1.14.0, o PHP 3.60.0, o Python 2.51.0 e o Rust 6.4.0. O PHP e
  o Python não têm uma espera de sinal própria, então neles só as esperas de
  condição entram. Workflows PHP aguardam sinais por meio de condições sobre
  `signals()`. O Go 1.13.0 também executa atividades locais em um escopo, pelo
  caminho preparado do Native. Cada SDK documenta seu próprio suporte.
- Um handler de atualização pode cancelar o escopo em que o workflow está
  aguardando: em Go com `workflow.CurrentCancellationScope(ctx).Cancel`, em PHP
  3.59.0 e posteriores com `QueryContext::requestScopeCancellation()`, em
  Python 2.53.0 e posteriores com `ctx.request_scope_cancellation()`, e em
  Rust 6.3.0 e posteriores com `QueryContext::request_scope_cancellation`.

Contra um Server sem a capacidade, abrir um escopo falha com
`cancellation_scope_execution_not_supported` e nada é registrado. Go, Python e
Rust devolvem esse erro ao código do workflow. PHP, em vez disso, faz a tarefa
de workflow falhar, então a execução continua assim que o Server for
atualizado.

Cada SDK documenta seus próprios limites. Em Go, os membros de um escopo são
executados um de cada vez, e `Parallel`, `All` e `Select` são recusados dentro
de um escopo. Em PHP, o Server decide quais membros uma seleção pode combinar e
os lista em `selection_member_pairs`. O PHP 3.62.0 no Native 3.67.0 e
posteriores também combina um temporizador com um workflow filho, um grupo de
filhos ou uma espera de condição. Em Python, uma seleção dentro de um escopo
combina uma atividade
com um temporizador, ou um workflow filho com uma espera de condição. O Python
2.54.0 no Native 3.67.0 e posteriores também combina um temporizador com um
workflow filho, um grupo de filhos ou uma espera de condição. Antes do Native
3.63.0, uma espera de condição precisa ser feita antes de o escopo ser aberto, e
o handle de um membro da seleção não recebe o cancelamento. Em Rust, como em
PHP, o Server decide quais membros uma seleção pode combinar. O Rust 6.6.0 no
Native 3.67.0 e posteriores também combina um temporizador com um workflow filho,
um grupo de filhos ou uma espera de condição. Consulte o
[guia de Go](/docs/polyglot/go#cancellation-scopes), os sites dos SDKs
[PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) e
[Rust](https://rust.durable-workflow.com/) e o README de cada SDK.

## Inspecionar a cascata {#inspect-the-cascade}

Os diagnósticos da execução expõem `cancellation_cascade`, incluindo a
solicitação raiz, execuções participantes, tentativas de atividades, políticas,
recibos de parada, prazos e resultados da limpeza. A CLI e o Waterline
apresentam a mesma visualização.

O ciclo de vida distingue `requested`, `delivered`, `cleaning_up`, `cancelled`,
`deadline_expired` e `terminated`. Uma visualização incompleta identifica o que
não pode ser verificado, em vez de tratar um recibo ausente como prova de
sucesso.

Uma solicitação contra uma reserva ativa de worker incompatível retorna uma
recusa explícita de capacidade sem registrar um cancelamento parcial.
Atualizar um registro não atualiza uma reserva já emitida.

## Limite do release {#release-boundary}

Solicitações para a execução inteira, políticas de filhos e atividades,
limpeza protegida com prazo limitado, recuperação e inspeção da cascata compõem
o release suportado.

[Escopos de cancelamento](#cancellation-scopes) exigem o Native Server
3.58.0 ou posterior e um release do SDK que os inclua: Go v1.7.0, PHP 3.58.0,
Python 2.50.0 ou Rust 6.1.0 e posteriores.

Consulte a [especificação do protocolo de workers](/platform-protocol-specs/worker-protocol-api.openapi.yaml)
para os formatos exatos de solicitações, recibos e capacidades. Guias de autoria
específicos de cada linguagem estão no [guia de Go](/docs/polyglot/go) e nos
sites dos SDKs
[PHP](https://php.durable-workflow.com/),
[Python](https://python.durable-workflow.com/) e
[Rust](https://rust.durable-workflow.com/).
