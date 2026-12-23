---
sidebar_position: 1
description: O que é o Durable Workflow, o que você executa e por onde começar.
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - motor de workflows em várias linguagens
  - motor de workflows para agentes de IA
  - orquestração durável
---

# Introdução {#introduction}

Há trabalho que tem várias etapas e demora mais do que uma requisição. Um
pagamento é aprovado e a chamada seguinte falha. Uma aprovação leva três dias.
Um agente para no turno 14. Um deploy acontece bem no meio.

O Durable Workflow lembra até onde esse trabalho chegou. Você escreve as etapas
como código comum em Go, PHP, Python, Rust ou TypeScript. Um Server que você
hospeda registra cada etapa concluída. Assim, depois de uma queda ou de um
reinício, o trabalho continua dali. Isso se chama *execução durável*.

É sua primeira vez aqui? Siga o guia [Primeiros passos](/docs/quickstart/) e
rode seu primeiro workflow.

## Comece pelo seu problema {#start-from-your-problem}

- **Sua fila de jobs está ficando complicada:** [Filas vs.
  workflows](./queues-vs-workflows.md) mostra quando uma fila basta e quando não
  basta.
- **Você tem um problema específico:** [Padrões de
  workflow](./workflow-patterns.md) traz código para aprovações, agentes de IA,
  colunas de status, reversões e timeouts em serverless.
- **Você está escolhendo uma ferramenta:** [Compare motores de
  workflow](./comparing-workflow-engines.md) fala de Temporal, Airflow, Camunda
  e outros, e de quando escolher um deles.
- **Você quer saber se a sua linguagem dá conta:** consulte [O que cada SDK
  suporta](./capabilities.md).

## O que você executa {#self-hosted-server}

- **[O Server](./polyglot/server.md).** Um programa com um banco de dados. Ele
  registra as etapas, cuida dos temporizadores e distribui o trabalho. Você pode
  ativar uma página web que mostra todos os workflows.
- **Seus workers.** Programas que você escreve com um SDK e executa onde quiser.
  Eles realizam as etapas e se conectam ao Server por HTTP.
- **Sua aplicação.** Ela inicia workflows e pede os resultados, com o mesmo SDK.

Não há nenhum outro serviço nem é preciso ter uma conta na nuvem. [Como
funciona](./how-it-works.md) mostra o que acontece entre essas partes.

## Escolha sua linguagem {#choose-an-sdk}

[Go](./polyglot/go.md), [PHP](./polyglot/php.md),
[Python](./polyglot/python.md), [Rust](./polyglot/rust.md) ou
[TypeScript](./polyglot/typescript.md). Você pode combiná-las: um workflow em
uma linguagem pode chamar atividades em outra.

## Quando você não precisa dele {#do-you-need-a-workflow}

Se a sua tarefa é “execute cinco jobs em ordem e pare na primeira falha”, uma
fila de jobs resolve com menos esforço. O Durable Workflow é para trabalho que
espera por pessoas ou outros sistemas, que dura mais do que um processo ou que
não pode perder o ponto em que estava depois de uma queda.
