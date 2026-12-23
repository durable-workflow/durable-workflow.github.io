---
sidebar_position: 9.1
title: Utiliser Durable Workflow avec un agent de programmation
description: Donnez à un agent de programmation la documentation, un Server local et la commande dw, pour qu’il puisse écrire, exécuter, déboguer et réparer des workflows par lui-même.
tags:
  - ai
  - agents
  - operations
keywords:
  - agent durable workflow
  - débogage de workflows par IA
  - llms.txt
  - sortie JSON dw
---

# Utiliser Durable Workflow avec un agent de programmation {#agent-operating-loop}

Un agent de programmation peut écrire, démarrer et réparer des workflows par
lui-même. Il lui faut trois choses : la documentation, un Server et la commande
`dw`. Il n’y a pas de plugin à installer.

## Mise en place {#prompt-shape}

1. [Installez `dw`](./polyglot/cli.mdx#install) sur la machine où travaille
   l’agent.
2. Ajoutez ceci aux instructions de l’agent, par exemple dans `AGENTS.md` ou
   `CLAUDE.md` :

   ```text
   This project uses Durable Workflow.
   Documentation: https://durable-workflow.com/llms.txt lists all pages,
   https://durable-workflow.com/llms-full.txt has them in one file.

   - Start a local Server with `dw server:start-dev`. Connect `dw` to it once:
     `dw env:set local --server=http://127.0.0.1:8080 --token=dev-token --make-default`
   - Use `dw` with --output=json. Don't parse its tables or the web page.
   - Workflow code must do the same on every replay. Network calls, files, random
     values and the time belong in activities.
   - Give every start a --workflow-id, so that a second try can't start a second run.
   - When a workflow is stuck, run `dw debug workflow <workflow-id> --output=json`
     before you change or repair anything.
   - After a change, run the workflow again with a new --workflow-id, and check its
     status and history.
   ```

Le Server de `dw server:start-dev` n’est accessible que depuis cette machine. Si
vous l’utilisez aussi sur celle-ci, donnez à l’agent le sien avec
`--data-dir=./agent-data --port=8081`, et indiquez ce port dans la ligne
`dw env:set`. Vos activités font ici la même chose que partout
ailleurs : laissez donc l’agent utiliser des comptes de test.

## Le laisser travailler sur un vrai Server {#2-discover-the-local-workflow-surface}

Donnez à l’agent son propre jeton, avec le plus petit rôle qui suffit :

| Rôle | L’agent peut |
| --- | --- |
| `viewer` | Consulter les workflows, l’historique et les files |
| `operator` | Et aussi démarrer, annuler et réparer des workflows, et leur envoyer des signaux |

`dw doctor --output=json` indique si l’adresse, le jeton et les versions
conviennent. Les arguments, les résultats et les messages d’erreur peuvent
contenir des données personnelles, et l’agent peut les lire.

## Ce qu’il utilise {#4-run-through-structured-handles}

| Tâche | Commande |
| --- | --- |
| Démarrer un workflow | `dw workflow:start --type=order --task-queue=orders --workflow-id=order-1042 --output=json` |
| Voir son statut et son résultat | `dw workflow:describe order-1042 --output=json` |
| Répondre à un workflow en attente | `dw workflow:signal order-1042 approve --output=json` |
| Trouver pourquoi il est bloqué | `dw debug workflow order-1042 --output=json` |
| Voir chaque étape | `dw workflow:history order-1042 --output=json` |
| Voir si des workers sont présents | `dw task-queue:describe orders --output=json` |
| Réessayer une étape bloquée, une fois le code corrigé | `dw workflow:repair order-1042 --output=json` |

Toutes les commandes ont des [codes de sortie](./polyglot/cli.mdx#exit-codes)
fixes. L’[API HTTP](./polyglot/server-api-reference.md) permet de faire la même
chose.

## Quand l’agent signale un problème {#6-report-with-contracts}

Demandez des faits que vous pouvez vérifier : l’identifiant du workflow et celui
de l’exécution, le statut, la dernière erreur, si un worker écoute la file, les
versions du Server et du SDK, et ce que l’agent a modifié. Avec les
identifiants, vous retrouvez la même exécution dans
[Waterline](./monitoring.md#built-in-waterline).

## Créer vos propres outils pour agents {#mcp-tool-design}

Si vous intégrez Durable Workflow à des outils pour un agent, par exemple dans
un serveur MCP :

- Séparez consultation et modification, avec des outils et des jetons distincts.
- Renvoyez les identifiants et les statuts tels que le Server les nomme.
- Limitez la quantité d’historique qu’un outil renvoie.
- Ne mettez jamais de jeton dans une description ni dans un résultat.

Pour exécuter un agent **en tant que** workflow, afin qu’il survive à un
plantage entre deux tours, consultez les [modèles de
workflows](./workflow-patterns.md).
