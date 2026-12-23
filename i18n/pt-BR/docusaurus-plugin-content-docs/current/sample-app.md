---
sidebar_position: 8
tags:
  - sample-app
  - Laravel
  - message-streams
  - Waterline
keywords:
  - aplicativo de exemplo
  - consumidor Laravel
  - exemplo de workflow com IA
  - painel Waterline
---

# Aplicativo de exemplo {#sample-app}

https://github.com/durable-workflow/sample-app

O aplicativo de exemplo reúne aplicações padrão, uma para cada linguagem e
framework. Cada aplicação usa o SDK do Durable Workflow da sua linguagem contra
um Durable Workflow Server, e todas implementam o mesmo workflow de aprovação
de pedidos, para que você possa compará-las.

| Aplicação | Linguagem | Framework |
| --- | --- | --- |
| [`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) | Go | Laravel para Go |
| [`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) | Go | `net/http` |
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel para Rust |
| [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) | TypeScript | Fastify |

Cada workflow também desfaz o que já fez. Quando o pagamento falha ou o pedido é
cancelado, ele libera o estoque reservado. Consulte
[Sagas](/docs/features/sagas/).

Clone o repositório ou
[abra-o no GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
e execute uma aplicação com `scripts/dev`:

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # the Server, then the app and its worker
```

O Server também oferece o Waterline, a interface de workflows, em
`http://localhost:8080/waterline/`. Entre com o token `dev-token`.

O repositório também tem um [worker em bash, curl e
jq](https://github.com/durable-workflow/sample-app/tree/main/scaffold), criado
com [`dw scaffold`](/docs/polyglot/cli-reference/#scaffold), que mostra que
qualquer linguagem capaz de usar HTTP pode executar workflows. Ele executa o
mesmo workflow de pedidos, sem página web. Ele não libera o estoque depois de um
pagamento que falhou ou de um cancelamento, porque isso exige um SDK. Execute-o
com `scripts/dev scaffold`.

O README de cada aplicação lista os arquivos para ler primeiro. O
[README das aplicações](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md)
descreve o cenário compartilhado e o contrato que todas as aplicações
implementam. Para um primeiro workflow em um SDK, use o
[Quickstart](/docs/quickstart/).
