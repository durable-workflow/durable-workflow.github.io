---
sidebar_position: 3
description: Por que o código de atividade precisa ser seguro para repetir, com quais identificadores deduplicar efeitos externos e o que não presumir sobre as tentativas de atividade.
---

# Restrições de atividade {#activity-constraints}

As atividades são onde um workflow atravessa a fronteira durável rumo a IO e
efeitos colaterais. Elas não passam por replay como o código de workflow, mas a
mesma atividade lógica **pode rodar mais de uma vez**. Quando uma tentativa
falha, atinge o timeout ou perde seu worker, o Server inicia outra se a
[política de retentativa](../polyglot/activity-options.md#default-attempts)
permitir. Até uma tentativa única pode fazer seu trabalho e se perder antes de
reportar o resultado.

Esse é o comportamento normal, não um caminho de erro. Se uma atividade cria
uma cobrança, envia um e-mail, grava em outro sistema ou altera um recurso
externo, a operação precisa ser segura para repetir.

## O que isso significa na prática {#what-this-means-in-practice}

- Cada atividade lógica tem um `activity_execution_id`, o mesmo em todas as
  suas retentativas.
- Cada tentativa também recebe seu próprio `activity_attempt_id` e um número
  de tentativa.
- Um worker pode concluir o trabalho externo, perder seu lease e reportar
  com atraso. O Server recusa o relato atrasado porque essa tentativa já
  está encerrada, mas o efeito remoto pode ter acontecido mesmo assim.
- O código de atividade pode usar IO, o relógio, aleatoriedade e estado
  mutável do processo. O código de workflow, não. Mantenha essa fronteira
  clara.

## Padrões de idempotência preferidos {#preferred-idempotency-patterns}

Muitas APIs externas aceitam um `Idempotency-Key`. Passe a identidade
durável da atividade quando o serviço remoto oferecer suporte a isso:

- Use o ID de execução da atividade quando o sistema remoto deve tratar as
  retentativas como a mesma requisição lógica.
- Use o ID da tentativa apenas quando o sistema remoto precisar distinguir
  tentativas separadas do mesmo trabalho lógico.

Todo SDK entrega esses valores ao código de atividade; consulte
[Identidade da atividade em cada SDK](./execution-guarantees.md#service-activity-identity).

Outros bons padrões:

- Grave em um recurso externo nomeado pelo workflow ou por uma chave
  natural.
- Use upserts ou tabelas de deduplicação com chave em um identificador
  durável.
- Torne a operação naturalmente idempotente, para que a segunda chamada não
  mude nada.

Muitas operações são naturalmente idempotentes. Codificar um vídeo duas
vezes ainda produz o mesmo vídeo. Excluir o mesmo arquivo duas vezes não faz
nada na segunda vez.

Algumas operações não são idempotentes, mas uma duplicata ainda pode ser a
falha mais segura. Se você não consegue saber se um e-mail saiu do provedor,
um e-mail duplicado pode ser melhor do que descartar a notificação em
silêncio. Faça essa escolha de forma deliberada.

## O que não presumir {#what-not-to-assume}

- Não presuma que uma atividade só roda em um único worker.
- Não presuma que uma retentativa significa que o efeito externo anterior
  falhou.
- Não presuma que uma conclusão atrasada recusada significa que a atividade
  nunca rodou.
- Não mova efeitos colaterais para o código de workflow para evitar
  retentativas; isso só transforma um problema de idempotência em um bug de
  determinismo.

Limite cada tentativa com um timeout start-to-close e envie heartbeats em
tentativas longas para que o Server perceba mais cedo um worker perdido;
consulte [Opções de atividade entre SDKs](../polyglot/activity-options.md) e
[Heartbeats](../features/heartbeats.md).

Consulte [Garantias de execução e idempotência](./execution-guarantees.md)
para o contrato completo e [Falhas e recuperação](../failures-and-recovery.md)
para saber como o Server faz retentativas e se recupera.
