---
sidebar_position: 1
description: Ce qu’est Durable Workflow, ce que vous exécutez et par où commencer.
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - moteur de workflows multilangage
  - moteur de workflows pour agents IA
  - orchestration durable
---

# Introduction {#introduction}

Certains traitements comptent plusieurs étapes et durent plus longtemps qu’une
requête. Un paiement passe, puis l’appel suivant échoue. Une approbation prend
trois jours. Un agent s’arrête au 14e tour. Un déploiement tombe en plein
milieu.

Durable Workflow retient où en est ce travail. Vous écrivez les étapes comme du
code ordinaire, en Go, PHP, Python, Rust ou TypeScript. Un Server que vous
hébergez enregistre chaque étape terminée : après un plantage ou un redémarrage,
le travail reprend à partir de là. C’est ce qu’on appelle l’*exécution durable*.

Première visite ? Suivez le [démarrage rapide](/docs/quickstart/) et exécutez
votre premier workflow.

## Partir de votre problème {#start-from-your-problem}

- **Votre file de jobs se complique :** [File de jobs ou
  workflow ?](./queues-vs-workflows.md) montre quand une file suffit et quand elle
  ne suffit plus.
- **Vous avez un problème précis :** les [modèles de
  workflows](./workflow-patterns.md) donnent du code pour les approbations, les
  agents IA, les colonnes de statut, les retours en arrière et les limites de
  temps du serverless.
- **Vous choisissez un outil :** [Comparer les moteurs de
  workflows](./comparing-workflow-engines.md) passe en revue Temporal, Airflow,
  Camunda et d’autres, et indique quand les préférer.
- **Vous voulez savoir si votre langage le permet :** consultez [Ce que prend en
  charge chaque SDK](./capabilities.md).

## Ce que vous exécutez {#self-hosted-server}

- **[Le Server](./polyglot/server.md).** Un programme avec une base de données.
  Il enregistre les étapes, gère les temporisateurs et distribue le travail.
  Vous pouvez activer une page web qui affiche tous les workflows.
- **Vos workers.** Des programmes que vous écrivez avec un SDK et que vous
  exécutez où vous voulez. Ils réalisent les étapes et se connectent au Server
  en HTTP.
- **Votre application.** Elle démarre des workflows et demande leurs résultats,
  avec le même SDK.

Il n’y a pas d’autre service, et aucun compte cloud n’est nécessaire. La page
[Fonctionnement](./how-it-works.md) montre ce qui se passe entre ces éléments.

## Choisir votre langage {#choose-an-sdk}

[Go](./polyglot/go.md), [PHP](./polyglot/php.md),
[Python](./polyglot/python.md), [Rust](./polyglot/rust.md) ou
[TypeScript](./polyglot/typescript.md). Vous pouvez les combiner : un workflow
dans un langage peut appeler des activités dans un autre.

## Quand vous n’en avez pas besoin {#do-you-need-a-workflow}

Pour « exécuter cinq jobs dans l’ordre et s’arrêter au premier échec », une file
de jobs suffit, à moindres frais. Durable Workflow sert au travail qui attend
des personnes ou d’autres systèmes, qui dure plus longtemps qu’un processus ou
qui ne doit pas perdre sa progression après un plantage.
