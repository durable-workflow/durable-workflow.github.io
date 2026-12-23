---
title: Implantar workers e Servers sem interrupção
description: Substitua workers e Servers um após o outro enquanto há workflows abertos, mantenha execuções antigas no código de worker antigo com build IDs e volte atrás quando algo estiver errado.
tags:
  - deployment
  - upgrades
  - workers
  - operations
keywords:
  - atualização gradual
  - build id
  - rollback
  - drenar workers
---

# Implantar workers e Servers sem interrupção {#worker-build-id-rollout}

Workflows podem ficar abertos por dias, então sempre há algum que começou no
código antigo. Você não precisa esperar por ele. Workers e Servers são
substituídos separadamente. Se os workers novos usam uma versão nova do SDK,
[atualize primeiro o
Server](../compatibility.md#runtime-protocol-compatibility).

## Substitua os workers {#replace-workers}

Do que você precisa depende da mudança:

| O código novo | O que fazer |
| --- | --- |
| Consegue continuar execuções do código antigo | Substitua os workers um após o outro |
| Não consegue | [Dê a cada versão um build ID](#build-ids), para que as execuções antigas fiquem nos workers antigos |

**Como saber?** Faça o replay de execuções gravadas com o código novo antes de
implantá-lo. Consulte [Teste a mudança com uma execução
gravada](../features/versioning.md#test). Uma mudança com um [marcador de
versão](../features/versioning.md) consegue continuar execuções antigas, e então
você não precisa de build IDs.

No primeiro caso:

1. Inicie workers com o código novo ao lado dos antigos.
2. Pare os workers antigos um após o outro, com SIGTERM. O SDK não aceita novas
   tarefas e termina as que estão em andamento.
3. Verifique se uma execução antiga continua: se ela estiver bloqueada,
   `dw debug workflow <workflow-id>` mostra um replay com falha, e o Waterline
   também.

Outro worker assume o que um worker não termina a tempo. Uma atividade só roda
de novo se a [política de
retentativas](../defining-workflows/activities.md#options) dela permitir outra
tentativa.

## Mantenha execuções antigas em workers antigos {#build-ids}

Dê aos workers de cada versão um build ID, por exemplo o nome do release. Uma
execução fica então no build em que começou, incluindo suas retentativas e seus
workflows filhos.

| SDK | Configuração |
| --- | --- |
| Go | `BuildID` em `worker.Config` |
| PHP | `buildId` do `Worker` |
| Python | `build_id` do `Worker` |
| Rust | `.build_id()` no `Worker` |
| TypeScript | `buildId` do `Worker` |

Uma versão nova é então implantada assim:

1. **Inicie os workers novos** ao lado dos antigos, com um build ID novo.
   Verifique se os dois aparecem:

   ```bash
   dw task-queue:build-ids orders
   ```

2. **Envie as execuções novas para o build novo:**

   ```bash
   dw task-queue:promote orders --build-id orders-v2
   ```

3. **Deixe os workers antigos rodando** até as execuções antigas terminarem.
   Pergunte ao Server se algo ainda precisa deles. Ele também conta as execuções
   que só estão esperando:

   ```bash
   dw task-queue:retirement orders --build-id orders-v1
   ```

4. **Retire o build antigo** quando não restar nada e, só depois disso, pare os
   workers dele. Enquanto uma execução precisar do build, o Server recusa:

   ```bash
   dw task-queue:retire orders --build-id orders-v1
   ```

Não pule o passo 2. Quando vários builds estão ativos e nenhum foi escolhido,
uma execução nova não recebe build ID, e qualquer um dos workers pode pegá-la. O
Server não consegue enviar uma porcentagem das execuções a um build. Para
experimentar um build com poucas execuções, dê a ele uma fila de tarefas
própria.

### Workers sem build ID {#first-cutover-unversioned-to-versioned}

Uma execução que começou sem build ID não está presa a nenhum worker. Workers
novos também a pegam, e ela fica bloqueada se eles não conseguirem fazer o
replay. Por isso, dê primeiro um build ID ao código que você já está rodando:

1. Inicie workers com o mesmo código e o build ID `orders-v1`, envie as
   execuções novas para esse build e pare os workers sem build ID.
2. Espere as execuções anteriores terminarem, ou faça com que a próxima versão
   [consiga continuá-las](../features/versioning.md). Com `--unversioned` no
   lugar de `--build-id orders-v1`, você as vê:

   ```bash
   dw task-queue:retirement orders --unversioned
   ```

3. Daí em diante, use os passos acima.

### Workflows que nunca terminam {#move-a-chain-at-its-next-continuation}

Um workflow que segue com [continue-as-new](../features/continue-as-new.md)
também fica no build antigo. Para que ele passe nesse momento para o build
escolhido, indique isso na chamada de continue-as-new. O código novo precisa
entender os argumentos que o antigo passa.

## Volte para os workers antigos {#roll-back-a-bad-build}

1. Inicie de novo os workers antigos, se eles não estiverem mais rodando.
2. Envie as execuções novas para eles e pare o build com defeito:

   ```bash
   dw task-queue:promote orders --build-id orders-v1
   dw task-queue:drain orders --build-id orders-v2
   ```

3. As execuções que começaram no build com defeito ficam lá e esperam. Corrija o
   código, implante-o com o mesmo build ID e libere o build com
   `dw task-queue:resume orders --build-id orders-v2`. Ou cancele essas
   execuções.

`drain` é uma parada de emergência: os workers desse build deixam de receber
tarefas na mesma hora, e ninguém mais as assume. Não o use em uma implantação
normal.

Sem build IDs, inicie os workers antigos e pare os novos. Uma execução que já
deu um passo novo fica então
[bloqueada](../features/versioning.md#blocked-run) até o código certo estar de volta.
Depois ela continua sozinha.

## Substitua os Servers {#replace-servers}

Para isso você precisa de dois ou mais Servers atrás de um balanceador de carga,
com um único banco de dados MySQL ou PostgreSQL. **Leia primeiro as notas de
versão.** Se elas anunciam um esquema de banco de dados novo, todos os Servers
precisam ser parados para a atualização; consulte [Atualize o
Server](../deployment.md#upgrading). Caso contrário, faça isto com um Server
após o outro:

1. Tire-o do balanceador de carga.
2. Pare-o e inicie a versão nova com as mesmas configurações.
3. Espere até `GET /api/ready` responder 200. Isso também verifica se o esquema
   do banco de dados serve para essa versão.
4. Coloque-o de volta.

Os workers se conectam sozinhos a outro Server. O [chart do
Helm](../deployment.md#helm-chart-for-kubernetes) faz esses quatro passos por
você quando executa dois ou mais Servers.

Para voltar atrás, faça o mesmo com a versão antiga. Depois de uma atualização
com esquema novo, isso não é possível: você teria que restaurar o backup feito
antes dela.

## Quando algo espera {#pending-workflow-tasks-by-cohort}

`dw task-queue:build-ids <queue>` lista cada build com seus workers e suas
tarefas em espera:

| Você vê | Significado | O que fazer |
| --- | --- | --- |
| `no_compatible_worker` | Há tarefas esperando por um build que não tem worker | Inicie um worker com exatamente esse build ID |
| `draining` | Alguém parou esse build | `dw task-queue:resume`, se não foi intencional |
| `stale_only` | Os workers dele não dão mais sinal de vida | Examine os processos dos workers |
| Um Server responde `native_schema_upgrade_required` | Essa versão precisa de um esquema novo | Volte para a versão antiga e planeje uma atualização com todos os Servers parados |

Uma tarefa que nenhum worker pode pegar não se perde. Ela espera, mas os limites
de tempo do workflow dela continuam correndo.

As rotas por trás desses comandos estão na [referência da
API](./server-api-reference.md).
