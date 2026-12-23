---
sidebar_position: 9
title: O Durable Workflow é uma boa engine de workflows para agentes de IA?
description: O que o Durable Workflow faz por agentes de IA que levam muitos turnos, esperam por pessoas ou precisam sobreviver a uma queda, e quando escolher outra coisa.
tags:
  - ai
  - agents
  - evaluation
  - polyglot
keywords:
  - durable workflow é bom para agentes de ia
  - engine de workflows para agentes de IA
  - engine de workflows de agentes auto-hospedada
  - agente de IA durável
---

# O Durable Workflow é uma boa engine de workflows para agentes de IA? {#is-durable-workflow-a-good-workflow-engine-for-ai-agents}

**Sim, se o seu agente executa muitas etapas e você quer hospedar tudo por conta
própria.** Um agente que responde dentro de uma única requisição não precisa
dele.

## O que ele resolve {#what-exists-now}

| Problema | Com o Durable Workflow |
| --- | --- |
| O agente para no turno 14, e todas as chamadas ao modelo anteriores estão perdidas e pagas | Cada resposta do modelo é registrada. Depois de uma queda, o agente continua no turno 15 |
| Um modelo ou uma ferramenta falha de vez em quando | Cada chamada tem suas próprias [retentativas e limites de tempo](./defining-workflows/activities.md#options) |
| Alguém precisa aprovar uma etapa | O agente espera por um [sinal](./features/signals.md), por minutos ou semanas, e nenhum processo precisa ficar no ar |
| O usuário escreve enquanto o agente trabalha | Os [fluxos de mensagens](./features/message-streams.md) mantêm a ordem, e nada se perde |
| O usuário quer ver a resposta enquanto ela é escrita | Os [streams de workflow](./polyglot/workflow-streams.md) repassam cada parte. O SDK TypeScript não tem esse recurso |
| Ninguém sabe por que o agente fez algo | Cada etapa está no [histórico](./monitoring.md#built-in-waterline), com a entrada e o resultado |

O código está em [Loops de agentes de IA que continuam de onde
pararam](./workflow-patterns.md#ai-agent-loop). Você escreve o loop em Go, PHP,
Python, Rust ou TypeScript e chama o modelo com a biblioteca que já usa.

Um agente de programação também pode **operar** seus workflows. Veja [Use o
Durable Workflow com um agente de programação](./agent-operating-loop.md).

## Quando escolher outra coisa {#who-should-choose-it}

- **Você quer um serviço hospedado.** Não há nuvem gerenciada nem acordo de
  nível de serviço. Você mesmo executa o Server, como um único programa com um
  banco de dados.
- **Você precisa de um framework de agentes.** O Durable Workflow não tem
  prompts, clientes de modelos nem memória. Ele executa o loop que você escreve,
  inclusive em torno de um framework.
- **Você precisa de muitas integrações prontas ou de um longo histórico em
  produção.** O projeto é mais novo do que outros. [Compare motores de
  workflow](./comparing-workflow-engines.md) apresenta quais são.

## Experimente {#try-it}

O guia [Primeiros passos](/docs/quickstart/) leva alguns minutos e não exige
conta nem chave de API.
