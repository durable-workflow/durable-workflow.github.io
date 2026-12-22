---
sidebar_position: 2.4
title: Compare motores de workflow
description: Em que a execução durável difere de Airflow, Camunda, n8n e AWS Step Functions, e como o Durable Workflow se compara a Temporal, Restate, DBOS e Inngest, incluindo quando escolher um deles.
tags:
  - concepts
  - evaluation
  - workflows
keywords:
  - comparação de motores de workflow
  - motores de execução durável
  - alternativa auto-hospedada ao Temporal
  - Airflow vs execução durável
  - Camunda vs workflow como código
  - comparação Restate DBOS Inngest
---

# Compare motores de workflow {#compare-workflow-engines}

"Motor de workflow" é um nome dado a vários tipos de ferramenta que resolvem problemas
diferentes. Esta página separa uns dos outros e depois compara o Durable Workflow com os
vizinhos mais próximos.

Nós fazemos o Durable Workflow, então leia isto como a visão de um dos lados. Cada
afirmação sobre outro produto traz um link para a documentação do próprio produto,
verificada em 21 de dezembro de 2026. Os produtos mudam; siga os links antes de decidir.

## De qual você precisa? {#choose}

| Sua situação | Veja |
| --- | --- |
| Pipelines em lote agendados, que movem e transformam dados | [Airflow](#data-orchestrators) |
| Analistas de negócio e desenvolvedores trabalham no mesmo diagrama de processo | [Camunda](#bpmn-engines) |
| Conectar aplicações SaaS em uma tela visual | [n8n](#visual-automation) |
| Tudo roda na AWS e você não quer operar nada | [Step Functions ou Lambda durable functions](#cloud-state-machines) |
| Código de longa duração, com nuvem gerenciada, SLA ou uso comprovado em escala muito grande | [Temporal](#temporal) |
| Código de longa duração como biblioteca, usando o Postgres que você já tem | [DBOS](#dbos) |
| Etapas duráveis em funções que um motor chama por HTTP | [Restate](#restate) ou [Inngest](#inngest) |
| Código de longa duração em Go, PHP, Python, Rust ou TypeScript, em um único servidor que você hospeda, por HTTP simples | Durable Workflow |
| Jobs isolados em segundo plano | [Sua fila de jobs](./queues-vs-workflows.md#when-a-queue-is-enough) |

## Ferramentas diferentes com o mesmo nome {#categories}

### Orquestradores de dados: Airflow {#data-orchestrators}

O [Airflow](https://airflow.apache.org/docs/apache-airflow/stable/index.html) se descreve
como uma plataforma para orquestrar workflows em lote. Você os define em código Python, e
ele traz uma grande variedade de operadores prontos, um agendador e backfills. A
documentação diz que ele é uma ótima opção para workflows com começo e fim claros que
rodam em horários programados.

Um motor de execução durável trabalha em outra escala: uma execução por pedido, por cliente
ou por agente. As execuções começam quando algo acontece e esperam por pessoas e por outros
sistemas.

**Escolha o Airflow** para cargas noturnas, relatórios e pipelines de treinamento. **Escolha
a execução durável** quando cada ação de um usuário inicia um processo próprio.

### Motores BPMN: Camunda {#bpmn-engines}

O [Camunda 8](https://docs.camunda.io/docs/components/concepts/processes/) executa processos
modelados em BPMN, uma notação padrão de diagramas. O que roda é o próprio diagrama, e
[job workers](https://docs.camunda.io/docs/components/concepts/job-workers/) realizam as
tarefas dele. As [user tasks](https://docs.camunda.io/docs/components/modeler/bpmn/user-tasks/)
trazem atribuições e formulários para o trabalho feito por pessoas.

No Durable Workflow, o processo é código. Não há diagrama para editar nem caixa de tarefas
embutida: você cria a tela de aprovação e envia um [sinal](./features/signals.md).

**Escolha o Camunda** quando pessoas que não programam precisam ler e alterar o processo, ou
quando você precisa de formulários e listas de tarefas. Para operá-lo por conta própria em
produção, é necessária uma
[licença Enterprise paga](https://docs.camunda.io/docs/reference/licenses/).

### Automação visual: n8n {#visual-automation}

O [n8n](https://docs.n8n.io/) é uma ferramenta de automação de workflows: você conecta nós em
uma tela, [na nuvem deles ou no seu próprio servidor](https://docs.n8n.io/choose-how-to-use-n8n).
A licença é ["fair-code"](https://docs.n8n.io/n8n-community-license).

**Escolha o n8n** para conectar serviços existentes rapidamente, com pouco código. **Escolha a
execução durável** quando o processo faz parte do seu produto e o lugar dele é no seu
repositório, com testes e revisão de código.

### Máquinas de estado na nuvem: AWS {#cloud-state-machines}

O [AWS Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/welcome.html) é um
serviço gerenciado. Você descreve uma máquina de estados em JSON ou em um editor visual, e ele
chama outros serviços da AWS diretamente. Os
[workflows Standard](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html)
podem rodar por até um ano.

As [Lambda durable functions](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html)
levam checkpoints e replay ao código Lambda comum, com esperas de até um ano.

**Escolha um deles** se você já se decidiu pela AWS e não quer operar nada. **Escolha um motor
auto-hospedado** se você roda em vários lugares ou quer poder mudar sem reescrever seus workflows.

## Motores de execução durável {#durable-engines}

Estes são os vizinhos mais próximos. Todos registram o progresso de código comum e o retomam
depois de uma falha.

| | Onde roda | Como seu código se conecta | Linguagens com SDK oficial | Serviço gerenciado | Licença |
| --- | --- | --- | --- | --- | --- |
| **Durable Workflow** | Um único processo do [Server](./polyglot/server.md), com SQLite, MySQL, MariaDB ou PostgreSQL | Os workers fazem polling por [HTTP e JSON](./polyglot/worker-protocol.md) | Go, PHP, Python, Rust, TypeScript | Não | [MIT](https://github.com/durable-workflow/server/blob/main/LICENSE) |
| **Temporal** | [Quatro serviços](https://docs.temporal.io/temporal-service/temporal-server), que podem dividir [um só processo](https://docs.temporal.io/self-hosted-guide/small-deployment), com [Cassandra, PostgreSQL ou MySQL](https://docs.temporal.io/temporal-service/persistence) | Os workers fazem polling por [gRPC](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference) | [Go, Java, .NET, PHP, Python, Ruby, Rust, TypeScript](https://docs.temporal.io/encyclopedia/architecture/temporal-sdks) | [Sim](https://docs.temporal.io/evaluate/cloud) | [MIT](https://github.com/temporalio/temporal/blob/main/LICENSE) |
| **Restate** | [Um binário](https://docs.restate.dev/foundations/key-concepts), sozinho ou em cluster, com armazenamento próprio | O servidor [abre um stream](https://docs.restate.dev/references/architecture) até o seu serviço | [Go, Java, Kotlin, Python, Ruby, Rust, TypeScript](https://docs.restate.dev/foundations/key-concepts) | [Sim](https://docs.restate.dev/cloud/getting-started) | [BSL 1.1](https://github.com/restatedev/restate/blob/main/LICENSE) |
| **DBOS** | [Uma biblioteca na sua aplicação](https://docs.dbos.dev/architecture), com Postgres | Sua aplicação fala com o Postgres | [Go, Java, Python, Rust, TypeScript](https://docs.dbos.dev/) | [Conductor](https://docs.dbos.dev/production/conductor), um plano de controle | [MIT](https://github.com/dbos-inc/dbos-transact-py/blob/main/LICENSE) (biblioteca Python) |
| **Inngest** | Na nuvem deles ou em [um binário auto-hospedado](https://www.inngest.com/docs/self-hosting), com SQLite ou Postgres | O Inngest [chama seu endpoint HTTP](https://www.inngest.com/docs/durable-execution/deploying-functions), ou sua aplicação abre um WebSocket | [Go, Python, TypeScript](https://www.inngest.com/docs) | [Sim](https://www.inngest.com/docs) | [SSPL, depois Apache 2.0](https://github.com/inngest/inngest/blob/main/LICENSE.md) |

Rodar em um único processo não é o que diferencia o Durable Workflow: Temporal, Restate e
Inngest também conseguem. As diferenças estão em como os workers se conectam, em quais linguagens
são atendidas e em quem pode operar o serviço para você.

### Durable Workflow e Temporal {#temporal}

O modelo de programação é parecido. Os dois têm workflows, atividades,
[sinais, consultas, atualizações](https://docs.temporal.io/encyclopedia/workflow-message-passing),
[temporizadores](https://docs.temporal.io/workflow-execution/timers-delays) e
[workflows filhos](https://docs.temporal.io/child-workflows). Os dois fazem o replay de
[código de workflow determinístico](https://docs.temporal.io/workflow-definition) e pedem que você
torne as [atividades idempotentes](https://docs.temporal.io/activities). Quem conhece um consegue
ler o outro.

| | Durable Workflow | Temporal |
| --- | --- | --- |
| **Protocolo de workers** | Requisições HTTP e JSON documentadas | gRPC, definido em [arquivos protobuf](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference) |
| **Adicionar uma linguagem** | Escreva um cliente HTTP e passe nas [verificações de conformidade](./platform-conformance.md) | Gere stubs gRPC ou use como base o [Core SDK](https://github.com/temporalio/sdk-rust) compartilhado |
| **Por dentro dos SDKs** | Cada SDK é escrito na própria linguagem | Os SDKs de .NET, Python, Ruby e TypeScript [compartilham um núcleo escrito em Rust](https://github.com/temporalio/sdk-rust) |
| **Menor instalação de produção** | Um contêiner e o banco de dados dele. O Server cria as próprias tabelas | [Um contêiner do servidor, PostgreSQL ou MySQL, uma ferramenta de schema e um contêiner da interface](https://docs.temporal.io/self-hosted-guide/small-deployment) |
| **SQLite** | Suportado com um único Server | [Só para desenvolvimento e testes](https://docs.temporal.io/self-hosted-guide/small-deployment) |
| **Como escalar** | [Dois ou três Servers](./deployment.md#small-clustered-deployments) compartilhando MySQL ou PostgreSQL, para ganhar capacidade. [O failover não é um recurso para usar por conta própria](#our-limits) | Cada serviço escala separadamente, com [até 128K shards](https://docs.temporal.io/temporal-service/temporal-server#history-shard) |
| **Serviço gerenciado** | Nenhum | [Temporal Cloud](https://docs.temporal.io/evaluate/cloud), com SLA em contrato |

**Escolha o Temporal** quando você quer um serviço gerenciado com SLA, precisa de uso comprovado em
escala muito grande, programa em Java, .NET ou Ruby ou quer o ecossistema maior.

**Escolha o Durable Workflow** quando você quer um único servidor que possa rodar ao lado da sua
aplicação, um protocolo de workers que dá para ler e depurar com ferramentas HTTP comuns ou um worker
em uma linguagem que ainda não tem SDK.

O "HTTP simples" tem um porém. Por padrão, os payloads viajam dentro do JSON em
[Avro](./polyglot/avro-value-protocol.md). Os cinco SDKs cuidam disso para você. Um worker em outra
linguagem precisa de uma biblioteca Avro, ou você pode ativar no Server a
[opção Avro JSON](./polyglot/avro-json-workers.md).

### Restate {#restate}

O [Restate](https://docs.restate.dev/foundations/key-concepts) fica na frente dos seus serviços,
repassa as requisições a eles e registra cada etapa em um journal. Ele também oferece
[virtual objects](https://docs.restate.dev/foundations/services), que mantêm estado por chave e
executam um escritor por vez.

**Escolha o Restate** para tratar requisições entre serviços de forma durável ou para ter estado por
chave. Ele também consegue suspender uma
[função no AWS Lambda](https://docs.restate.dev/foundations/key-concepts) enquanto ela espera. O
Durable Workflow não consegue rodar um worker dentro de uma função de curta duração: são os workers
que chamam o Server, e eles fazem polling o tempo todo.

### DBOS {#dbos}

O [DBOS](https://docs.dbos.dev/architecture) é uma biblioteca. Ele salva o progresso das suas funções
no Postgres, e não há um servidor de orquestração separado.

**Escolha o DBOS** quando uma aplicação, ou algumas poucas, já usam Postgres e você prefere não operar
mais um serviço. **Escolha o Durable Workflow** quando vários serviços em várias linguagens participam
do mesmo processo, ou quando você precisa de PHP.

### Inngest {#inngest}

O [Inngest](https://www.inngest.com/docs) executa funções em resposta a eventos e salva o resultado de
cada etapa. Ele pode chamar funções que você publica em uma plataforma serverless.

**Escolha o Inngest** para etapas orientadas a eventos em uma aplicação serverless, com um serviço
hospedado por trás. **Escolha o Durable Workflow** quando você quer os workers dentro da sua própria
rede, um servidor com licença MIT ou PHP e Rust.

## O que saber antes sobre o Durable Workflow {#our-limits}

- **Quem opera é você.** Não há nuvem gerenciada nem SLA. O projeto é de código aberto e
  [mantido com o apoio de patrocinadores](https://github.com/sponsors/durable-workflow).
- **Ele é mais novo que o Temporal,** com um ecossistema menor: menos integrações, menos cursos e
  menos perguntas já respondidas.
- **As atividades podem rodar mais de uma vez.** Elas precisam ser
  [idempotentes](./constraints/execution-guarantees.md). Por padrão, uma atividade tem
  [uma única tentativa](./polyglot/activity-options.md#default-attempts), então defina uma política
  de retentativa se ela precisar sobreviver à perda do worker.
- **O código de workflow precisa ser determinístico.** Consulte
  [Restrições de workflow](./constraints/workflow-constraints.md).
- **Payloads grandes precisam de um disco compartilhado.** O Server guarda os
  [payloads externos](./features/external-payload-storage.md) em um diretório. Se houver vários
  Servers, todos precisam compartilhar o mesmo volume.
- **O failover não é um recurso para usar por conta própria, nem em uma única região.** Nenhuma versão
  publicada do Server passou no teste completo de failover, então a
  [alta disponibilidade em região única](./deployment.md#single-region-high-availability-and-failover)
  é conduzida junto com o nosso suporte. Configurar e executar a troca para um banco de dados reserva
  fica por sua conta.
- **Uma região só.** Não há suporte para operar com várias regiões ativas ao mesmo tempo. Consulte
  [Implantações sob sua administração](./deployment.md).

## Teste o que acontece quando dá errado {#evaluate}

Quando tudo dá certo, qualquer motor parece bom. Pegue um processo real, implemente-o nos dois motores
de que você mais gostou e então:

1. Mate o worker no meio de uma etapa. O que rodou duas vezes?
2. Reinicie o servidor durante uma espera longa. A espera sobreviveu?
3. Faça o deploy de código de workflow alterado com uma execução aberta. O que acontece com ela?
4. Encontre uma execução travada. Quanto tempo leva para descobrir o motivo?
5. Restaure o banco de dados a partir de um backup. O que você perdeu?

Para começar com o Durable Workflow, siga o guia [Primeiros passos](./quickstart.md) e um dos
[padrões de workflow](./workflow-patterns.md).

*Os nomes de produtos pertencem aos seus donos. O Durable Workflow não é afiliado a nenhum dos produtos
desta página nem endossado por eles.*
