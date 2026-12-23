---
sidebar_position: 8
tags:
  - sample-app
  - Laravel
  - message-streams
  - Waterline
keywords:
  - application exemple
  - consommateur Laravel
  - exemple de workflow IA
  - tableau de bord Waterline
---

# Application exemple {#sample-app}

https://github.com/durable-workflow/sample-app

L'application exemple regroupe des applications standard, une par langage et
par framework. Chacune utilise le SDK Durable Workflow de son langage avec un
Durable Workflow Server, et toutes implémentent le même workflow d'approbation
de commande, ce qui permet de les comparer.

| Application | Langage | Framework |
| --- | --- | --- |
| [`go-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-laravel) | Go | Laravel for Go |
| [`go-nethttp`](https://github.com/durable-workflow/sample-app/tree/main/apps/go-nethttp) | Go | `net/http` |
| [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) | PHP | Laravel |
| [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) | Python | Django |
| [`rust-axum`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-axum) | Rust | axum |
| [`rust-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/rust-laravel) | Rust | Laravel for Rust |
| [`typescript-fastify`](https://github.com/durable-workflow/sample-app/tree/main/apps/typescript-fastify) | TypeScript | Fastify |

Chaque workflow défait aussi ce qu'il a déjà fait. Lorsque le paiement échoue ou
que la commande est annulée, il libère le stock réservé. Voir
[Sagas](/docs/features/sagas/).

Clonez le dépôt ou
[ouvrez-le dans GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main),
puis lancez une application avec `scripts/dev` :

```bash
scripts/dev list           # the apps and their ports
scripts/dev python-django  # the Server, then the app and its worker
```

Le Server fournit aussi Waterline, l'interface des workflows, sur
`http://localhost:8080/waterline/`. Connectez-vous avec le jeton `dev-token`.

Le dépôt contient également un [worker en bash, curl et
jq](https://github.com/durable-workflow/sample-app/tree/main/scaffold), créé
avec [`dw scaffold`](/docs/polyglot/cli-reference/#scaffold). Il montre que tout
langage capable d'utiliser HTTP peut exécuter des workflows. Il exécute le même
workflow de commande, sans page web. Il ne libère pas le stock après un paiement
échoué ou une annulation, car il faut un SDK pour cela. Lancez-le avec
`scripts/dev scaffold`.

Le README de chaque application indique les fichiers à lire en premier. Le
[README des applications](https://github.com/durable-workflow/sample-app/blob/main/apps/README.md)
décrit le scénario commun et le contrat que chaque application implémente. Pour
un premier workflow avec un SDK, utilisez le
[démarrage rapide](/docs/quickstart/).
