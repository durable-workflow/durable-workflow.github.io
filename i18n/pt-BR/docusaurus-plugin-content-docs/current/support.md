---
sidebar_position: 15
description: Onde tirar dúvidas sobre o Durable Workflow, o que você pode operar por conta própria, o suporte comercial e como patrocinar o projeto.
---

# Suporte {#support}

O Durable Workflow é open source sob a licença MIT. Você não precisa de contrato
para desenvolver com ele nem para executá-lo em produção.

## Pergunte à comunidade {#community-support}

- **[GitHub
  Discussions](https://github.com/durable-workflow/workflow/discussions)** para
  perguntas e ideias. Quem tiver a mesma dúvida depois encontra a resposta ali.
- **[Discord](https://discord.gg/xu5aDDpqVy)** para perguntas rápidas.
- **Uma issue** no [repositório](https://github.com/durable-workflow) do Server,
  da CLI ou do seu SDK para um bug. Informe as versões que você usa e inclua a
  saída de `dw debug workflow <workflow-id>` se um workflow não fizer o que você
  espera.

Quem responde são voluntários, então não há prazo garantido.

## O que você pode operar sem nós {#deployment-support-boundary}

A documentação cobre por completo estes casos:

- **[Um Server](./deployment.md#single-node-production)** na sua máquina ou em
  produção, com Docker Compose
- **[Dois ou três Servers](./deployment.md#small-clustered-deployments)** com um
  único banco de dados
- **[Kubernetes](./deployment.md#helm-chart-for-kubernetes)** com o chart do
  Helm

Fale conosco antes se você precisar de várias regiões, de failover automático do
banco de dados ou de um acordo de nível de serviço próprio. Isso depende do seu
ambiente, e não temos uma receita que sirva para todos.

## Suporte comercial {#commercial-support-optional}

A pessoa que mantém o projeto oferece ajuda paga. Assuntos típicos:

- **Antes de começar:** revisão dos seus workflows e da implantação, incluindo a
  segurança
- **Crescimento:** dimensionamento, backups, atualizações e instalações maiores
- **Problemas:** workflows travados, erros de replay e outros comportamentos
  difíceis de explicar
- **Mudanças para você:** correções para a versão que você usa e integrações com
  seus sistemas

Escreva para **support@durable-workflow.com** e descreva o que você está
construindo. Podemos começar com uma conversa rápida.

## Patrocinadores {#sponsors}

Patrocinadores e voluntários mantêm o projeto vivo. Obrigado:

- <a href="https://freispace.com" target="_blank" rel="noopener sponsored">Freispace Resource Scheduling</a>
- <a href="https://translateabook.com" target="_blank" rel="noopener sponsored">Translate a Book</a>

Você pode se juntar a eles pelo [GitHub
Sponsors](https://github.com/sponsors/durable-workflow).
