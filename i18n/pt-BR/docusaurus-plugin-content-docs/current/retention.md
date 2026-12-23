---
title: Retenção e arquivamento
description: Como o Durable Workflow Server remove o histórico de execuções fechadas sob a retenção do namespace, como proteger execuções arquivando-as e como exportar históricos completos antes que sejam removidos.
tags:
  - retention
  - history
  - operations
keywords:
  - retenção de histórico
  - remoção de workflows
  - arquivar execuções de workflow
  - exportação de histórico
  - passagem de retenção
---

# Retenção e arquivamento {#retention-and-archive}

O Server mantém o histórico de cada execução no seu banco de dados até que a
política de retenção do namespace o remova. Três ferramentas decidem por
quanto tempo o histórico vive:

1. A **retenção** remove os detalhes das execuções fechadas mais antigas que
   o período de retenção do namespace.
2. O **arquivamento** marca execuções fechadas que a retenção nunca pode
   remover.
3. A **exportação** copia o histórico de uma execução para fora do Server,
   para um registro que sobreviva ao banco de dados.

## O que o Server remove {#what-the-server-prunes}

Cada namespace tem um modo de retenção:

| Modo | Efeito |
| --- | --- |
| `bounded`, com `retention_days` de 1 a 365 | As execuções fechadas mais antigas que o corte podem ser removidas. Novos namespaces usam `DW_HISTORY_RETENTION_DAYS`, 30 por padrão. |
| `forever` | A retenção não remove nada no namespace. |

A passagem de manutenção do Server remove as execuções elegíveis a cada
minuto, das mais antigas para as mais recentes, até 1.000 execuções por
namespace por minuto. Uma execução fechada exatamente no corte ainda não é
elegível. A passagem fica em pausa enquanto o Server recusa trabalho novo
sob pressão de armazenamento.

A remoção apaga os detalhes de uma execução em uma única transação: seus
eventos de histórico, tarefas, execuções e tentativas de atividades,
comandos, atualizações, sinais, mensagens, temporizadores, memos, atributos
de busca, vínculos, falhas e o resumo da execução. Ela mantém as linhas da
execução e da instância, marcadas com `details_pruned_at`, com o status
terminal da execução e sua entrada e saída raiz. Depois que o resumo é
removido, a execução deixa de aparecer nas listas de workflows. O Server
também libera as referências de
[payloads externos](./features/external-payload-storage.md#replay-retention-and-cleanup)
da execução e exclui um objeto assim que nada mais o mantém.

Uma passagem pula uma execução e informa o motivo:

| Motivo | Significado |
| --- | --- |
| `namespace_retention_forever` | O namespace mantém o histórico para sempre. |
| `run_not_terminal` | A execução ainda está aberta. |
| `run_archived` | A execução está arquivada. |
| `detached_activity_still_open` | Uma atividade abandonada da execução ainda está rodando. |
| `external_payload_cleanup_unavailable`, `external_payload_storage_binding_unavailable` | O Server não consegue resolver uma das referências de payloads externos da execução. |
| `run_not_found` | Não existe essa execução no namespace. |

## Altere a retenção {#change-retention}

```bash
dw namespace:update orders-prod --retention=90
```

A mudança vale imediatamente, **também para execuções que já foram fechadas**.
Se você encurtar o prazo, execuções mais antigas podem sumir um minuto depois.
Se você o estender, as execuções excluídas não voltam.

Para manter tudo, use `--retention-mode=forever` no lugar de `--retention=7` no plano abaixo.

### Veja o efeito antes {#preview-and-apply-a-retention-change}

Peça um plano antes de encurtar o prazo. Ele não altera nada:

```bash
dw namespace:retention-plan orders-prod --retention=7 --json > plan.json
```

| Na resposta | Significado |
| --- | --- |
| `retroactive` | `true` quando o prazo novo é mais curto, de modo que execuções já fechadas podem ser excluídas |
| `changes.newly_eligible` | Quantas são, com até cinco exemplos |
| `exclusions` | O que fica de qualquer forma, por exemplo execuções arquivadas e abertas |
| `policy_revision`, `plan_revision` | Você precisa deles no próximo passo |

Uma contagem com `complete: false` é um mínimo, porque o Server parou de contar.

Depois aplique exatamente esse plano. O arquivo contém as duas revisões:

```bash
dw namespace:retention-apply orders-prod --plan-file=plan.json --confirm-retroactive-pruning
```

| Recusado com | O que fazer |
| --- | --- |
| `retention_policy_revision_stale` | Alguém alterou o namespace. Peça um plano novo |
| `retention_plan_revision_mismatch` | Você enviou valores diferentes dos que planejou |
| `retention_pruning_confirmation_required` | Veja quais execuções seriam excluídas e depois adicione `--confirm-retroactive-pruning` |

O plano não é uma lista fixa. Execuções que forem fechadas ou ficarem antigas o
bastante mais tarde também são excluídas.

## Execute uma passagem de retenção {#run-a-retention-pass}

`GET /api/system/retention`, ou `dw system:retention-status`, mostra a
política, o corte e as execuções elegíveis. `POST /api/system/retention/pass`,
ou `dw system:retention-pass`, executa uma passagem imediatamente, para até
100 execuções, e informa o resultado de cada execução como `pruned`,
`skipped` com um motivo, ou `error`. As duas rotas exigem uma credencial de
admin.

:::warning IDs de execução explícitos ignoram a verificação de idade

Uma passagem que recebe `run_ids` remove cada uma dessas execuções fechadas
mesmo quando ela é mais recente que o período de retenção. Revise cada alvo
como uma operação destrutiva, e omita `run_ids` na limpeza comum baseada em
idade.

:::

## Arquive execuções fechadas {#archive-closed-runs}

O arquivamento marca uma execução fechada como retida. As passagens de
retenção a pulam, tanto a passagem automática quanto uma explícita, e o
arquivamento não exclui nada.

Envie `POST /api/workflows/{workflowId}/archive` para a execução atual, ou
`POST /api/workflows/{workflowId}/runs/{runId}/archive` para uma execução
selecionada, com um `reason` opcional. A forma na CLI é
`dw workflow:archive <workflow-id> --reason=<text>`. O Server:

- arquiva uma execução concluída, com falha, cancelada ou terminada e define
  seu `archived_at`;
- recusa uma execução aberta com `rejected_run_not_closed`;
- responde `archive_not_needed` para uma execução que já está arquivada.

Não existe desarquivamento. Uma execução arquivada fica no banco de dados
para sempre, então não use o arquivamento como uma retenção temporária
enquanto exporta; para isso, defina o namespace como `forever`.

## Manter o histórico além da retenção do banco de dados {#keeping-history-beyond-database-retention}

Escolha onde o histórico de que você precisa vai ficar antes de depender da
retenção:

| Requisito | Opção | Consequência para o armazenamento e a limpeza |
| --- | --- | --- |
| Manter o histórico recente no Server | Retenção limitada, de 1 a 365 dias | As execuções fechadas podem ser removidas após o corte. Exporte antes se precisar de um registro mais longo. |
| Manter todo o histórico de um namespace | Modo de retenção `forever` | O histórico fica no banco de dados até que você volte o namespace para a retenção limitada. |
| Manter execuções fechadas selecionadas | Arquive-as | A retenção nunca as remove. Não existe desarquivamento. |
| Manter um registro independente mais longo | Exporte cada execução fechada com os bytes dos seus payloads externos | Sua aplicação é responsável pelo agendamento, pela verificação, pelo controle de acesso e pela eventual exclusão da cópia. Não existe um exportador contínuo embutido. |

`forever` e o arquivamento mantêm as linhas no banco de dados principal, em
vez de movê-las para um armazenamento mais barato. Planeje o histórico
acumulado, os bytes de payloads, os índices, os backups e o tempo de
restauração. Uma exportação de histórico serve para replay e investigação;
ela não é um backup do banco de dados, e uma execução não pode ser retomada
apenas a partir do arquivo.

### Exporte antes da remoção {#export-before-pruning}

1. **Estabeleça uma janela segura.** Exporte bem dentro do período de
   retenção, com tempo para retentativas, indisponibilidades e um acúmulo de
   verificações. Para uma primeira exportação ou antes de encurtar a
   retenção, defina o namespace como `forever` e restaure a política
   anterior somente depois que as cópias forem verificadas.
2. **Faça o inventário das execuções fechadas.** Fixe um limite superior em
   UTC e selecione as execuções que foram fechadas antes dele. Inclua as
   execuções com falha, canceladas, terminadas e que continuaram como novas,
   já que uma instância pode ter várias execuções. Registre o namespace, o ID
   do workflow, o ID da execução e o momento de fechamento de cada uma, e
   percorra todas as páginas de resultados. Consulte
   [Selecionar e exportar execuções do Server](#selecting-and-exporting-server-runs).
3. **Exporte cada execução selecionada** com a rota ou o comando com escopo
   de execução, e não a execução que estiver como atual quando o job rodar.
4. **Verifique a cópia armazenada.** Leia-a de volta a partir do destino.
   Verifique a identidade da execução, a versão do schema, a última sequência
   do histórico, o checksum de integridade e qualquer assinatura. Exija
   `history_complete: true` e `workflow.details_state: retained`; consulte
   [Reconhecer a exportação de uma execução removida](#recognizing-an-export-of-a-pruned-run).
5. **Guarde os bytes externos.** Uma exportação mantém as referências de
   payloads externos, não os objetos.
   `dw workflow:history-archive <workflow-id> <run-id> <directory>` grava em
   vez disso um [arquivo verificado e autocontido](./polyglot/cli-reference.md#workflow-history-archive):
   ele copia cada objeto referenciado sob a retenção de backup do Server e
   verifica os bytes, e continua legível depois que a execução é removida.
6. **Reconcilie antes da limpeza.** Compare o inventário com as cópias
   verificadas, e gere alertas para execuções ausentes, verificações que
   falharam e um acúmulo próximo do corte. Avance o checkpoint de exportação
   somente quando todas as execuções estiverem contabilizadas, e nunca
   substitua uma cópia completa verificada por uma exportação incompleta
   posterior.

:::warning A remoção não pode ser desfeita

Uma exportação feita após a remoção não consegue reconstruir os eventos
apagados, e uma execução sai das listas de workflows quando seu resumo é
removido. Guarde o inventário feito antes da limpeza, e investigue as
lacunas a partir de uma cópia de recuperação.

:::

### Reconhecer a exportação de uma execução removida {#recognizing-an-export-of-a-pruned-run}

Uma exportação informa se os detalhes da execução foram retidos:

| Campo | Execução retida | Execução removida |
| --- | --- | --- |
| `workflow.details_state` | `retained` | `pruned` |
| `workflow.details_pruned_at` | `null` | O momento em que a remoção foi confirmada, em UTC |
| `history_complete` | `true` para uma execução fechada | `false` |
| `dedupe_key` | A chave da exportação | A mesma chave seguida de `:details-pruned:{details_pruned_at}` |

Uma execução removida mantém seu status terminal. Seu `dedupe_key` nunca
corresponde ao da exportação feita antes da remoção, então um arquivo que
elimina duplicatas pela chave não substitui a cópia completa pela vazia.
Trate `history_complete: false` ou `details_state: pruned` como uma
exportação que falhou, e guarde a cópia anterior.

### Selecionar e exportar execuções do Server {#selecting-and-exporting-server-runs}

A lista de workflows aceita comparações de `CloseTime` no seu parâmetro
`query`. Este exemplo seleciona um intervalo fixo semiaberto em UTC:

```bash
curl --fail-with-body --get "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --data-urlencode "query=CloseTime >= '2026-10-01T00:00:00Z' AND CloseTime < '2026-10-02T00:00:00Z'" \
  --data-urlencode "page_size=200"
```

Leia o `workflow_id`, o `run_id` e o `closed_at` de cada entrada em
`workflows`. Repita a requisição com `next_page_token` até que a resposta
devolva `next_page_token: null`. Não filtre apenas por `status=completed`,
que deixa de fora as execuções com falha e outras execuções fechadas, e
mantenha a janela inalterada enquanto percorre as páginas.

Exporte e armazene cada execução selecionada:

```bash
curl --fail-with-body "$DURABLE_WORKFLOW_SERVER_URL/api/workflows/$WORKFLOW_ID/runs/$RUN_ID/history/export" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --output "$RUN_ID.candidate.json"
```

`dw workflow:history-export <workflow-id> <run-id> --output-file=<path>`
faz o mesmo. Uma execução que contém uma cadeia de causas de falha de
atividade só é exportada no
[envelope de histórico portátil](./failures-and-recovery.md#cause-chain-export).
Quando todas as cópias estiverem verificadas, restaure a política de retenção
pretendida.

## Veja também {#see-also}

- [Armazenamento externo de payloads](./features/external-payload-storage.md)
- [Testes: replay antes do deploy](./testing.md#replay-before-deployment)
