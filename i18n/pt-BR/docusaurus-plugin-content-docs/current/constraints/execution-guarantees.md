---
sidebar_position: 4
title: Garantias de execução
description: O que o Server registra exatamente uma vez, qual trabalho pode rodar duas vezes, o que acontece quando um worker se perde e qual ID usar como chave de idempotência.
tags:
  - idempotency
  - retries
  - leases
keywords:
  - exatamente uma vez
  - pelo menos uma vez
  - chave de idempotência
  - expiração do lease
---

# Garantias de execução {#execution-guarantees-and-idempotency}

- **O histórico é exato.** Cada resultado é registrado uma única vez. Um segundo
  relato da mesma etapa é recusado.
- **Uma atividade pode rodar mais de uma vez.** Um worker pode terminar o
  trabalho e se perder antes de informar o resultado. A tentativa seguinte então
  refaz o trabalho.

Portanto, suas atividades precisam suportar repetição. O Server cuida do resto.

## Quando um worker se perde {#lease-expiry-and-redelivery}

Um worker mantém uma tarefa só por um tempo limitado, que ele renova enquanto
trabalha. Quando ele deixa de fazer isso, o Server age:

| O worker perdido tinha | O que acontece |
| --- | --- |
| Uma tarefa de workflow | Outro worker a assume e reconstrói o workflow a partir do histórico. Isso não gasta retentativas. |
| Uma atividade com tentativas restantes | Uma nova tentativa começa depois do intervalo de retentativa. |
| Uma atividade sem tentativas restantes | A atividade falha com `lease_expired`. O workflow recebe o erro e falha se não o tratar. |

Sem uma política de retentativa, uma atividade tem [uma única
tentativa](../defining-workflows/activities.md#options), então a perda do worker
a faz falhar. Um worker que cancela o próprio registro enquanto mantém uma
atividade tem o mesmo efeito, com `worker_deregistered`.

Dê a cada worker em execução seu próprio `worker_id`. Se um segundo
processo registrar o mesmo ID, o primeiro perde suas tarefas de workflow, e o
worker de um SDK para com um erro.

## Torne uma atividade segura para repetir {#activity-execution-is-at-least-once}

- Passe ao outro sistema uma chave de idempotência.
- Grave em um lugar com nome fixo, como um arquivo com o nome do pedido.
- Use um upsert, ou uma tabela que lembre quais IDs já foram processados.
- Prefira “definir como 5” a “somar 1”.

Algumas coisas não podem ser repetidas com segurança, como um e-mail. Nesse
caso, decida o que é pior: enviá-lo duas vezes ou não enviá-lo. Para nunca
enviar duas vezes, permita uma única tentativa e trate a falha no workflow.

**Uma falha não significa que nada aconteceu.** Um worker pode cobrar um cartão
e cair antes de informar o resultado. O workflow vê uma atividade com falha, e o
cartão já foi cobrado.

## Qual ID usar {#default-idempotency-surfaces}

| ID | O que identifica | Quando usar |
| --- | --- | --- |
| ID de execução da atividade | Uma atividade, o mesmo em todas as tentativas | A chave de idempotência usual para outro sistema |
| ID da tentativa da atividade | Uma tentativa | Só quando o outro sistema precisa distinguir as tentativas |
| Sua própria chave, como o ID de um pedido | Uma coisa do seu negócio | Quando o trabalho não pode ser repetido nem mesmo se você fizer o [redrive](../failures-and-recovery.md#redrive) de uma execução com falha, porque isso dá à atividade um novo ID de execução |
| ID do workflow | Um workflow | [Não iniciar o mesmo workflow duas vezes](../defining-workflows/starting-workflows.md) |
| ID de requisição de um sinal ou atualização | Uma mensagem | [Enviá-la de novo](../polyglot/server-api-reference.md#command-keys) depois de uma resposta incerta |

[Atividades](../defining-workflows/activities.md#idempotency-and-durable-identity)
mostra como ler os IDs em cada SDK.

[Atividades locais](../features/local-activities.md) podem rodar de novo, não
importa o que diga a política de retentativa, quando o worker se perde antes de
o Server registrá-las.
