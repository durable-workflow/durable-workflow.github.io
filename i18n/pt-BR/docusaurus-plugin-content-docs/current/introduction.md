---
sidebar_position: 1
description: Rode o Durable Workflow Server auto-hospedado e conclua seu primeiro workflow com um SDK oficial.
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - motor de workflows em várias linguagens
  - motor de workflows para agentes de IA
  - orquestração durável
  - conceitos de workflow v2
---

import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# Introdução {#introduction}

Há trabalho que tem várias etapas e demora mais do que uma requisição. Um pagamento é
aprovado e a chamada seguinte falha. Uma aprovação leva três dias. Um agente para no
turno 14. Um deploy acontece bem no meio.

O Durable Workflow lembra até onde esse trabalho chegou. Você escreve as etapas como
código comum em Go, PHP, Python, Rust ou TypeScript. Um Server que você hospeda registra
cada etapa concluída. Assim, depois de uma queda ou de um reinício, o trabalho continua
dali. Isso se chama *execução durável*.

É sua primeira vez aqui? Siga o guia [Primeiros passos](/docs/quickstart/) e rode seu
primeiro workflow.

## Comece pelo seu problema {#start-from-your-problem}

- **Sua fila de jobs está ficando complicada:**
  [Filas vs. workflows](./queues-vs-workflows.md) mostra quando uma fila basta e quando
  não basta.
- **Você tem um problema específico:** [Padrões de workflow](./workflow-patterns.md) traz
  código para aprovações, agentes de IA, colunas de status, reversões e timeouts em
  serverless.
- **Você está escolhendo uma ferramenta:**
  [Compare motores de workflow](./comparing-workflow-engines.md) fala de Temporal, Airflow,
  Camunda e outros, e de quando escolher um deles.
- **Você quer consultar algo:** vá ao [Índice de capacidades](/docs/capabilities/).

## Server auto-hospedado {#self-hosted-server}

As aplicações e os workers se conectam a um **[Server auto-hospedado](/docs/polyglot/server/)**
pelos SDKs oficiais. Sua equipe implanta, protege, escala, faz backup e atualiza o runtime. A
partir da versão 3.52.1, o Server inclui o Waterline, a interface de operação; ele fica
desativado até você ativá-lo.

O Server expõe um plano de controle HTTP+JSON versionado, um protocolo de workers, um modelo de
namespaces e um envelope de payload independente da linguagem.

## Escolha um SDK {#choose-an-sdk}

- **[SDK Go](/docs/polyglot/go/):** escreva workflows determinísticos e atividades em Go
  sobre o mesmo protocolo público de workers.
- **[SDK PHP](/docs/polyglot/php/):** instale `durable-workflow/sdk` em uma aplicação PHP
  independente de framework ou em um worker remoto.
- **[SDK Python](/docs/polyglot/python/):** escreva workflows determinísticos e atividades e
  use o cliente assíncrono do plano de controle. A
  <PythonPackageReleaseLink authority="qualified">versão estável do SDK
  Python</PythonPackageReleaseLink> consta no mesmo manifesto de versões estáveis, legível por
  máquina, que o Server do guia Primeiros passos.
- **[SDK Rust](/docs/polyglot/rust/):** escreva workflows determinísticos e atividades e
  execute serviços de workers nativos.
- **[SDK TypeScript](/docs/polyglot/typescript/):** escreva workflows como funções `async`
  que passam por replay e execute workers no Node.js, Bun ou Deno. O cliente também roda no
  Cloudflare Workers e em navegadores.

Todos os SDKs oficiais implementam a mesma interface pública de serviço. O guia
[Capacidades de clientes e workers](/docs/polyglot/cli-python-parity/) deixa claro o que cada
cliente e worker oferece e onde eles diferem de propósito.

## Seu primeiro workflow concluído {#your-first-completed-workflow}

O guia [Primeiros passos](/docs/quickstart/) apresenta logo no início o objetivo, os
pré-requisitos, o tempo estimado e o resultado esperado. Go, PHP, Python, Rust e TypeScript
estão igualmente disponíveis, e a página mostra o caminho executável de uma linguagem por vez.

## Como as partes do Durable Workflow se conectam {#how-durable-workflow-fits-together}

Uma implantação do Durable Workflow tem três partes:

- **O runtime** é responsável pelo estado durável, pelo registro de comandos e do histórico,
  pela atribuição de tarefas, pelos temporizadores, pelos agendamentos, pelos namespaces e
  pelos protocolos autenticados.
- **Os workers da aplicação** executam código de workflow e de atividade pelo SDK de
  [Go](/docs/polyglot/go/), PHP, Python, Rust ou TypeScript. Eles podem ser implantados junto
  com uma aplicação ou como serviços independentes e escalar separadamente do runtime.
- **Os clientes e as ferramentas de operação** iniciam, inspecionam e comandam o mesmo estado,
  mantido pelo runtime, por meio dos clientes dos SDKs, da CLI `dw`, das APIs HTTP, dos schemas
  legíveis por máquina, do Waterline e das interfaces para agentes.

## Um contrato público de execução durável {#one-public-durable-execution-contract}

Os SDKs oficiais compartilham nomes de tipos de workflow e de atividade registrados como strings
e um envelope público de payload. O envelope identifica seu codec e carrega valores portáveis, em
vez de serialização PHP, pickles do Python ou tipos internos do Rust.

Os workers de workflow reconstroem as decisões a partir dos registros duráveis de comandos e do
histórico. Entradas e resultados de atividades e de workflows filhos podem passar de uma
linguagem para outra quando os workers anunciam o mesmo codec público e registram os mesmos nomes
de tipos. Consulte o [Índice de capacidades](/docs/capabilities/) e a descoberta do runtime antes
de depender de uma interface específica de um SDK.

## Aprenda com os exemplos da sua linguagem {#learn-from-the-matching-examples}

Use o guia [Primeiros passos](/docs/quickstart/) e o guia do SDK de
[Go](/docs/polyglot/go/), [PHP](/docs/polyglot/php/), [Python](/docs/polyglot/python/),
[Rust](/docs/polyglot/rust/) ou [TypeScript](/docs/polyglot/typescript/) para rodar exemplos de
ponta a ponta.

## Operação por agentes com um contrato explícito {#agent-operable-by-contract}

Pessoas e agentes autônomos usam o mesmo contrato legível por máquina. O ciclo verificável é
**Descobrir -> Alterar -> Executar -> Diagnosticar -> Reparar**: manifestos de versões e
capacidades, comandos de workflow explícitos, resultados estruturados, histórico tipado e
diagnósticos de workers e filas, alterações seguras e verificação posterior. Consulte o
[Ciclo de operação de agentes](/docs/agent-operating-loop/) e a
[avaliação direta para agentes de IA](/docs/ai-agent-workflow-engine/).

## Você precisa de um workflow? {#do-you-need-a-workflow}

Você provavelmente precisa de um workflow se:

- O processo dura minutos, horas ou dias
- Você precisa esperar por uma aprovação humana
- Você precisa esperar por um webhook ou outro evento externo
- Você precisa pausar e continuar depois sem manter um processo em execução
- Você precisa poder recomeçar depois de uma queda sem causar bugs nem duplicar trabalho

Se a sua tarefa é "rodar cinco jobs da fila em ordem e parar na primeira falha", uma cadeia de
jobs costuma ser mais adequada. O Durable Workflow é para casos em que a próxima etapa depende
de um evento externo, de uma espera ou de uma decisão que não dá para conhecer de antemão.
