---
sidebar_position: 2
title: "Idempotência vs. determinismo"
sidebar_label: Idempotente vs. determinístico
description: No Durable Workflow, o determinismo mantém a orquestração segura para replay, enquanto a idempotência torna seguros os efeitos de atividades com retentativa.
slug: /constraints/idempotent-vs-deterministic
canonical_path: /pt-BR/docs/constraints/idempotent-vs-deterministic/
image: /img/idempotent-vs-deterministic.png
tags:
  - constraints
  - determinism
  - idempotency
  - replay
keywords:
  - idempotente vs determinístico
  - idempotência vs determinismo
  - determinístico vs idempotente
  - workflow determinístico
  - atividade idempotente
---

# Workflows idempotentes vs. determinísticos: qual é a diferença? {#idempotent-vs-deterministic-workflows-whats-the-difference}

**Um comportamento determinístico toma as mesmas decisões quando recebe as mesmas entradas e o mesmo histórico. Um comportamento idempotente tem o mesmo efeito pretendido, seja a operação executada uma vez ou várias.** O determinismo torna uma execução previsível; a idempotência torna seguras as execuções repetidas. Nenhuma das duas propriedades implica a outra.

| Pergunta | Determinístico | Idempotente |
| --- | --- | --- |
| O que permanece igual? | As decisões tomadas a partir das mesmas entradas e do mesmo histórico | O efeito externo pretendido após uma ou várias chamadas |
| Por que o Durable Workflow precisa disso? | O replay precisa reconstruir o mesmo caminho do workflow | Tentativas repetidas não podem duplicar efeitos colaterais |
| Onde isso se aplica? | Código de workflow e de orquestração | Atividades e os sistemas que elas chamam |
| Isso proíbe IO ou aleatoriedade? | Sim, dentro do código de workflow que passa por replay, a menos que o resultado seja registrado | Não; uma atividade pode usar IO, tempo ou aleatoriedade e ainda assim tornar seu efeito seguro para repetir |

## As propriedades são independentes {#the-properties-are-independent}

### Determinístico, mas não idempotente {#deterministic-but-not-idempotent}

Considere uma operação que incrementa um contador:

```text
increment(counter):
    counter.value = counter.value + 1
```

Dado o mesmo valor inicial do contador, essa operação sempre faz o mesmo cálculo, então ela é determinística. Ela não é idempotente: chamá-la duas vezes incrementa o contador duas vezes, enquanto chamá-la uma vez o incrementa uma vez.

### Idempotente, mas não determinístico {#idempotent-but-not-deterministic}

Agora considere uma atividade que coloca um pedido em um estado conhecido, mas usa backoff aleatório ao contatar o serviço:

```text
archive(order_id):
    wait(random_backoff())
    PUT /orders/{order_id}/status {"status": "archived"}
```

O tempo e o número de tentativas internas podem variar, então essa implementação não é determinística. A operação ainda pode ser idempotente: após uma chamada bem-sucedida ou várias, o pedido fica arquivado. A resposta, a latência e o caminho interno não precisam ser idênticos; o efeito externo pretendido, sim.

## Por que o código de workflow precisa ser determinístico {#why-workflow-code-must-be-deterministic}

Cada tarefa de workflow entrega a um worker o histórico confirmado da execução, e o SDK reconstrói o estado da orquestração fazendo o replay desse histórico. Com a mesma entrada de workflow e o mesmo histórico, o código de workflow precisa agendar as mesmas atividades, temporizadores e esperas na mesma ordem. Uma leitura do relógio, um valor aleatório, uma consulta ao banco de dados ativo ou uma resposta de rede dentro do corpo do workflow pode escolher um ramo diferente durante o replay e fazer com que as novas decisões discordem do histórico.

Mova essas operações para atividades ou use um helper de workflow que registre o valor no histórico. O replay então devolve o resultado registrado da atividade ou do efeito colateral em vez de executar a operação externa de novo. O determinismo não exige que toda invocação de atividade produza uma resposta universal e atemporal; ele exige que a orquestração em replay tome decisões que concordem com seu histórico registrado.

Consulte [Restrições de workflow](./workflow-constraints.md) para as regras de autoria e [Como funciona](../how-it-works.md) para o modelo de replay.

Para as regras específicas de Rust sobre `HashMap`, relógio, aleatoriedade e ordem de futures, consulte os [substitutos duráveis](../polyglot/rust.md#rust-determinism-rules). O SDK de Rust 4.5.0 adiciona [testes de atividades e workflows sem Server e replay de histórico registrado](../polyglot/rust.md#offline-testing-and-replay); mantenha testes de integração para os limites de execução documentados.

## Por que atividades e efeitos colaterais precisam ser idempotentes {#why-activities-and-side-effects-must-be-idempotent}

As atividades atravessam a fronteira durável rumo a bancos de dados, APIs de pagamento, provedores de e-mail, object storage e outros sistemas. O Server pode executá-las de novo após uma falha, um timeout ou a perda de um worker, até onde a [política de retentativa](../polyglot/activity-options.md#default-attempts) delas permitir. Um worker pode até concluir a mudança externa e então falhar antes que o Server receba seu relato.

Projete o efeito pretendido da atividade para que outra tentativa seja segura:

- envie uma chave de idempotência estável para a API remota
- faça upsert por um identificador de negócio durável ou pelo ID de execução da atividade
- grave em um objeto ou recurso com nome determinístico
- use uma operação naturalmente idempotente, como definir um valor ou excluir um recurso conhecido

Uma chave de idempotência não torna o código de atividade determinístico e não impede que outra tentativa comece. Ela permite que o sistema externo reconheça que as tentativas repetidas representam a mesma operação lógica.

Consulte [Restrições de atividade](./activity-constraints.md), [Modelo de execução de atividades](../features/activity-execution-model.md) e [Garantias de execução e idempotência](./execution-guarantees.md) para os contratos de retentativa, reentrega e histórico durável.

## Uma fronteira, em todos os SDKs {#one-boundary-across-every-sdk}

O mesmo desenho se aplica seja o worker escrito em Go, PHP, Python, Rust ou TypeScript:

1. Mantenha a orquestração segura para replay: dada a mesma entrada e o mesmo histórico, emita os mesmos comandos duráveis.
2. Coloque chamadas de rede, relógios, aleatoriedade e estado externo mutável atrás de uma fronteira de atividade.
3. Dê a cada atividade com efeitos colaterais uma identidade estável que o sistema de destino possa deduplicar.

A sintaxe da linguagem muda. A fronteira entre determinismo e idempotência, não.
