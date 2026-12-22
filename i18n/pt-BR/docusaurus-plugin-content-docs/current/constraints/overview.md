---
sidebar_position: 1
description: Por que o código de workflow precisa ser determinístico e o código de atividade precisa ser idempotente, e o que o Durable Workflow Server garante de cada lado dessa fronteira.
---

# Visão geral {#overview}

Workflows e atividades ficam em lados opostos da fronteira durável e têm
restrições diferentes. O código de workflow passa por **replay**; o código
de atividade passa por **retentativa**. São operações diferentes, e as
regras decorrem dessa divisão. Elas são as mesmas em todos os SDKs, porque
vêm do protocolo do Server, não de uma linguagem específica.

Comece por [Workflows idempotentes vs. determinísticos](/docs/constraints/idempotent-vs-deterministic/)
para uma comparação direta e exemplos que mostram por que nenhuma das duas
propriedades implica a outra.

- **O código de workflow precisa ser determinístico.** Cada tarefa de
  workflow entrega a um worker o histórico da execução, e o SDK executa a
  função de workflow de novo desde o início contra esse histórico. Isso
  acontece em outro worker, após uma reinicialização, após um deploy e ao
  longo de todo um workflow de longa duração. O replay chama a função de
  workflow, não as atividades, então ela precisa fazer as mesmas chamadas
  duráveis na mesma ordem toda vez que vê o mesmo histórico. Não leia o
  relógio, números aleatórios, caches ativos ou a rede no código de
  workflow. Use, em vez disso, os helpers seguros para replay do SDK,
  [efeitos colaterais](../features/side-effects.md) e atividades; consulte
  [Restrições de workflow](./workflow-constraints.md).

- **O código de atividade precisa ser idempotente.** A mesma
  atividade lógica pode rodar mais de uma vez. Uma falha, um timeout ou a
  perda de um worker consome uma tentativa, e o Server inicia outra se a
  [política de retentativa](../polyglot/activity-options.md#default-attempts)
  permitir. Esse é o comportamento normal, não um erro. O Server registra no
  máximo um resultado para cada atividade, mas o corpo de uma atividade pode
  começar mais de uma vez antes que o Server veja o relato vencedor. Use o
  ID de execução da atividade como chave de idempotência, grave em um
  destino nomeado pelo workflow ou use uma operação segura para repetir;
  consulte [Restrições de atividade](./activity-constraints.md).

- **O histórico registra resultados; o replay não executa efeitos
  colaterais de novo.** O Server grava cada etapa durável, como uma
  atividade concluída, um temporizador disparado, um sinal recebido ou um
  efeito colateral registrado, como um evento tipado do histórico. O replay
  lê esse histórico e devolve os resultados registrados à função de
  workflow; ele não agenda atividades, temporizadores ou sinais de novo. Os
  eventos de histórico são registrados exatamente uma vez, mesmo quando o
  transporte por trás deles entregou trabalho mais de uma vez.

Juntos, determinismo e idempotência permitem que um workflow continue ao
longo de deploys, reinicializações de workers e retentativas sem perder seu
lugar e sem duplicar seus efeitos externos.

[Garantias de execução e idempotência](./execution-guarantees.md) define o
contrato exato para replay, reentrega, expiração de lease e histórico
exactly-once. [Limites estruturais](./structural-limits.md) lista os limites
de tamanho e de quantidade que o Server impõe a cada execução.
