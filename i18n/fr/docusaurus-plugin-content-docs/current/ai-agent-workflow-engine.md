---
sidebar_position: 9
title: Durable Workflow est-il un bon moteur de workflows pour les agents IA ?
description: Ce que Durable Workflow apporte aux agents IA qui enchaînent de nombreux tours, attendent des personnes ou doivent survivre à un plantage, et quand choisir autre chose.
tags:
  - ai
  - agents
  - evaluation
  - polyglot
keywords:
  - Durable Workflow pour agents IA
  - moteur de workflows pour agents IA
  - moteur de workflows auto-hébergé pour agents
  - agent IA durable
---

# Durable Workflow est-il un bon moteur de workflows pour les agents IA ? {#is-durable-workflow-a-good-workflow-engine-for-ai-agents}

**Oui, si votre agent enchaîne de nombreuses étapes et que vous voulez tout
héberger vous-même.** Un agent qui répond en une seule requête n’en a pas
besoin.

## Ce qu’il résout {#what-exists-now}

| Problème | Avec Durable Workflow |
| --- | --- |
| L’agent s’arrête au 14e tour, et tous les appels au modèle précédents sont perdus et payés | Chaque réponse du modèle est enregistrée. Après un plantage, l’agent continue au 15e tour |
| Un modèle ou un outil échoue de temps en temps | Chaque appel a ses propres [relances et délais](./defining-workflows/activities.md#options) |
| Quelqu’un doit approuver une étape | L’agent attend un [signal](./features/signals.md), pendant des minutes ou des semaines, sans qu’aucun processus doive rester actif |
| L’utilisateur écrit pendant que l’agent travaille | Les [flux de messages](./features/message-streams.md) conservent l’ordre, et rien ne se perd |
| L’utilisateur veut voir la réponse à mesure qu’elle s’écrit | Les [flux de workflow](./polyglot/workflow-streams.md) transmettent chaque partie. Le SDK TypeScript ne les propose pas |
| Personne ne sait pourquoi l’agent a fait quelque chose | Chaque étape figure dans l’[historique](./monitoring.md#built-in-waterline), avec son entrée et son résultat |

Vous trouverez le code sous [Des boucles d’agent IA qui
reprennent](./workflow-patterns.md#ai-agent-loop). Vous écrivez la boucle en Go,
PHP, Python, Rust ou TypeScript, et vous appelez le modèle avec la bibliothèque
que vous utilisez déjà.

Un agent de programmation peut aussi **exploiter** vos workflows : consultez
[Utiliser Durable Workflow avec un agent de
programmation](./agent-operating-loop.md).

## Quand choisir autre chose {#who-should-choose-it}

- **Vous voulez un service hébergé.** Il n’y a ni cloud géré ni accord de niveau
  de service. Vous exécutez le Server vous-même, sous la forme d’un seul
  programme avec une base de données.
- **Vous avez besoin d’un framework d’agents.** Durable Workflow ne fournit ni
  prompts, ni clients de modèles, ni mémoire. Il exécute la boucle que vous
  écrivez, y compris autour d’un framework.
- **Vous avez besoin de nombreuses intégrations prêtes à l’emploi ou d’un long
  recul en production.** Le projet est plus jeune que d’autres. [Comparer les
  moteurs de workflows](./comparing-workflow-engines.md) les présente.

## Essayer {#try-it}

Le [démarrage rapide](/docs/quickstart/) prend quelques minutes et ne demande ni
compte ni clé d’API.
