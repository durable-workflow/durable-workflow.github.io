---
sidebar_position: 5
title: Variáveis de ambiente dos SDKs
description: Os nomes de variáveis de ambiente que os SDKs para Go, PHP, Python, Rust e TypeScript e suas integrações com frameworks leem para a URL do Server, as credenciais, o namespace e a fila de tarefas.
tags:
  - Go
  - PHP
  - Python
  - Rust
  - TypeScript
  - config
  - reference
keywords:
  - DURABLE_WORKFLOW_SERVER_URL
  - DURABLE_WORKFLOW_AUTH_TOKEN
  - DURABLE_WORKFLOW_NAMESPACE
  - DURABLE_WORKFLOW_TASK_QUEUE
  - variáveis de ambiente dos SDKs
---

# Variáveis de ambiente dos SDKs {#sdk-environment-variables}

Todos os SDKs de primeira parte e todas as integrações com frameworks usam os
mesmos nomes de variáveis de ambiente para se conectar ao Server. Defina esses
nomes uma vez e qualquer aplicação Durable Workflow poderá lê-los, seja qual for
a linguagem.

| Configuração | Variável | Padrão |
| --- | --- | --- |
| URL do Server | `DURABLE_WORKFLOW_SERVER_URL` | `http://localhost:8080` nas integrações com frameworks |
| Token compartilhado | `DURABLE_WORKFLOW_AUTH_TOKEN` | nenhum |
| Token do cliente | `DURABLE_WORKFLOW_CLIENT_TOKEN` (opcional) | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Token do worker | `DURABLE_WORKFLOW_WORKER_TOKEN` (opcional) | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Namespace | `DURABLE_WORKFLOW_NAMESPACE` | `default` |
| Fila de tarefas | `DURABLE_WORKFLOW_TASK_QUEUE` | o padrão do SDK ou da integração |

A URL do Server é a origem simples, como `https://workflow.example.com`. Os SDKs
acrescentam o caminho `/api` por conta própria.

## Como os valores são resolvidos {#resolution}

- A configuração passada no código sempre prevalece sobre o ambiente.
- Um valor vazio conta como não definido.
- `DURABLE_WORKFLOW_AUTH_TOKEN` é uma única credencial para os dois papéis.
  Quando cada papel tiver sua própria credencial, defina
  `DURABLE_WORKFLOW_CLIENT_TOKEN` para os processos que iniciam e inspecionam
  workflows e `DURABLE_WORKFLOW_WORKER_TOKEN` para os processos que consultam
  tarefas. Um token específico de papel substitui o token compartilhado apenas
  para esse papel.
- Cada processo precisa apenas da credencial do seu papel. Um processo web pode
  rodar sem o token do worker.

## Quais SDKs as leem {#sdk-support}

| SDK | Lê o ambiente | Primeira versão com esses nomes |
| --- | --- | --- |
| Go | A [integração com Laravel Go](./go.md#laravel-go). O SDK principal não lê o ambiente: passe os valores para `client.Config` e `worker.Config`. | Integração com Laravel Go v0.10.0 |
| PHP | A [ponte Laravel](./php.md#laravel-and-symfony-bridges), pelo `config/durable-workflow.php` publicado. Um `Client` independente de framework não lê o ambiente. | SDK PHP 3.51.0 |
| Python | [`Client.from_env()`](https://python.durable-workflow.com/guides/client/#settings-from-the-environment) e `EnvironmentConfig.from_env()`. Construir `Client(...)` diretamente não lê o ambiente. | SDK Python 2.44.0 |
| Rust | A [integração `durable-workflow-laravel`](./rust-coming-from-laravel-workflows.md). O SDK principal não lê o ambiente: passe os valores para `Client::builder`. | `durable-workflow-laravel` 0.7.0 |
| TypeScript | Nenhuma. Passe os valores para `Client` e `Worker`, lendo esses nomes de `process.env` ou do equivalente do seu runtime, se quiser. | Não se aplica |

Uma aplicação Laravel em PHP cujo `config/durable-workflow.php` foi publicado
por uma versão anterior do SDK continua lendo os nomes com que foi publicado.
Publique a configuração novamente ou copie as entradas `runtime_url` e
`namespace` da configuração do pacote.

## Aliases aceitos {#aliases}

Versões anteriores liam algumas configurações com outros nomes. Eles continuam
aceitos. Quando os dois estão definidos, prevalece o nome da tabela acima.

| Variável | Alias aceito |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | `DURABLE_WORKFLOW_RUNTIME_URL` |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | `DURABLE_WORKFLOW_TOKEN` |
| `DURABLE_WORKFLOW_NAMESPACE` | `DURABLE_WORKFLOW_RUNTIME_NAMESPACE` |

Esses são os nomes lidos por aplicações e workers. As configurações `DW_*` do
próprio Server estão na [Referência de configuração do Server](./server-config-reference.md),
e as configurações da CLI `dw`, no [guia da CLI](./cli.mdx#configure).
