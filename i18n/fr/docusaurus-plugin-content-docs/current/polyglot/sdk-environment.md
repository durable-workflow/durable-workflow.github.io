---
sidebar_position: 5
title: Variables d’environnement des SDK
description: Les noms de variables d’environnement que les SDK Go, PHP, Python, Rust et TypeScript et leurs intégrations de framework lisent pour l’URL du Server, les identifiants, l’espace de noms et la file de tâches.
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
  - variables d’environnement des SDK
---

# Variables d’environnement des SDK {#sdk-environment-variables}

Tous les SDK officiels et leurs intégrations de framework utilisent les mêmes
noms de variables d’environnement pour se connecter au Server. Définissez ces
noms une seule fois : toute application Durable Workflow peut les lire, quel
que soit son langage.

| Réglage | Variable | Valeur par défaut |
| --- | --- | --- |
| URL du Server | `DURABLE_WORKFLOW_SERVER_URL` | `http://localhost:8080` dans les intégrations de framework |
| Jeton partagé | `DURABLE_WORKFLOW_AUTH_TOKEN` | aucune |
| Jeton client | `DURABLE_WORKFLOW_CLIENT_TOKEN` (facultatif) | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Jeton worker | `DURABLE_WORKFLOW_WORKER_TOKEN` (facultatif) | `DURABLE_WORKFLOW_AUTH_TOKEN` |
| Espace de noms | `DURABLE_WORKFLOW_NAMESPACE` | `default` |
| File de tâches | `DURABLE_WORKFLOW_TASK_QUEUE` | la valeur par défaut du SDK ou de l’intégration |

L’URL du Server est l’origine seule, par exemple `https://workflow.example.com`.
Les SDK ajoutent eux-mêmes le chemin `/api`.

## Résolution des valeurs {#resolution}

- La configuration passée dans le code l’emporte toujours sur l’environnement.
- Une valeur vide est traitée comme non définie.
- `DURABLE_WORKFLOW_AUTH_TOKEN` est un identifiant unique pour les deux rôles.
  Lorsque chaque rôle a son propre identifiant, définissez
  `DURABLE_WORKFLOW_CLIENT_TOKEN` pour les processus qui démarrent et inspectent
  des workflows, et `DURABLE_WORKFLOW_WORKER_TOKEN` pour les processus qui
  interrogent les tâches. Un jeton propre à un rôle remplace le jeton partagé
  pour ce rôle uniquement.
- Chaque processus n’a besoin que de l’identifiant de son rôle. Un processus web
  peut fonctionner sans le jeton worker.

## SDK qui les lisent {#sdk-support}

| SDK | Lecture de l’environnement |
| --- | --- |
| Go | L’[intégration Laravel Go](./go.md#laravel-go). Le SDK de base ne lit aucune variable d’environnement : transmettez les valeurs à `client.Config` et `worker.Config`. |
| PHP | Le [pont Laravel](./php.md#laravel-and-symfony-bridges), via le fichier publié `config/durable-workflow.php`. Un `Client` indépendant du framework ne lit aucune variable d’environnement. |
| Python | [`Client.from_env()`](https://python.durable-workflow.com/guides/client/#settings-from-the-environment) et `EnvironmentConfig.from_env()`. Construire `Client(...)` directement ne lit aucune variable d’environnement. |
| Rust | L’[intégration `durable-workflow-laravel`](./rust-coming-from-laravel-workflows.md). Le SDK de base ne lit aucune variable d’environnement : transmettez les valeurs à `Client::builder`. |
| TypeScript | Aucune. Transmettez les valeurs à `Client` et `Worker`, en lisant ces noms depuis `process.env` ou l’équivalent de votre runtime si vous le souhaitez. |

## Alias acceptés {#aliases}

Les versions antérieures lisaient certains réglages sous d’autres noms. Ils
restent acceptés. Lorsque les deux sont définis, le nom du tableau ci-dessus
l’emporte.

| Variable | Alias accepté |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | `DURABLE_WORKFLOW_RUNTIME_URL` |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | `DURABLE_WORKFLOW_TOKEN` |
| `DURABLE_WORKFLOW_NAMESPACE` | `DURABLE_WORKFLOW_RUNTIME_NAMESPACE` |

Ces noms sont ceux que lisent les applications et les workers. Les réglages
`DW_*` propres au Server figurent dans la [référence de configuration du Server](./server-config-reference.md),
et ceux de la CLI `dw` dans le [guide de la CLI](./cli.mdx#configure).
