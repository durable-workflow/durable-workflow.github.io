---
sidebar_position: 9.1
title: Cycle d’exploitation pour agents
description: Une procédure permettant aux agents IA de découvrir, modifier, exécuter, diagnostiquer et réparer des workflows sur un Durable Workflow Server.
tags:
  - ai
  - agents
  - operations
keywords:
  - cycle d’agent durable workflow
  - débogage de workflows par IA
  - export d’historique waterline
  - sortie JSON dw
---

# Cycle d’exploitation pour agents {#agent-operating-loop}

Les agents exploitent Durable Workflow plus facilement lorsque chaque étape dispose d’un point d’accès stable sur le Server. Le cycle ci-dessous part du même invariant qu’apprend un humain, puis s’appuie sur des contrats lisibles par machine pour la découverte, l’exécution, le diagnostic et la réparation.

## 1. Utiliser la bonne ligne de documentation {#1-use-the-right-docs-line}

Pour le travail stable sur 2.0, utilisez l’ensemble canonique. Il suit le même chemin par défaut non versionné que les lecteurs atteignent depuis le site public :

```text
https://durable-workflow.com/llms-full.txt
```

Utilisez l’ensemble propre à 2.0 lorsque l’URL elle-même doit nommer la version majeure actuelle :

```text
https://durable-workflow.com/llms-full-2.0.txt
```

N’utilisez l’épinglage 1.x explicite que pour maintenir une application 1.x :

```text
https://durable-workflow.com/llms-full-1.x.txt
```

## 2. Découvrir le Server {#2-discover-the-local-workflow-surface}

Connectez-vous d’abord à un Server. En local, `dw server:start-dev` en lance un sur `127.0.0.1:8080` sans autre configuration. Lisez ensuite ce qu’il propose :

```bash
dw doctor --output=json
dw server:info --output=json
dw workflow:list --output=json
dw task-queue:list --output=json
```

Ces commandes renvoient la version du Server, les manifestes de protocole et de capacités, le contexte d’espace de noms, la visibilité des workflows et la santé des files de tâches. `GET /api/cluster/info` renvoie les mêmes faits de découverte en HTTP. Consultez l’[index des capacités](./capabilities.md) pour le SDK utilisé avant de vous appuyer sur une fonctionnalité.

## 3. Faire la plus petite modification {#3-make-the-smallest-change}

Lorsque vous modifiez du code de workflow, préservez la frontière durable :

- gardez les décisions d’orchestration dans le code du workflow
- placez les E/S, l’aléatoire, les appels réseau et les identifiants externes dans des activités
- utilisez signaux, mises à jour, requêtes de lecture, temporisateurs et flux de messages plutôt que des tables improvisées ou des jobs de file
- gardez les entrées répétées humaines ou IA sur les signaux ou mises à jour, et les sorties durables sur [Workflow Streams](./polyglot/workflow-streams.md)

Cette frontière compte plus que le langage. Les SDK Go, PHP, Python, Rust et TypeScript, `dw` et les workers externes décrivent tous les mêmes opérations du plan de contrôle.

Quand aucune modification de code n’est nécessaire, l’étape « modifier » peut être un choix d’exploitation explicite : choisir le type de workflow et la file de tâches, donner au démarrage un `--workflow-id` stable pour qu’une nouvelle tentative ne lance pas une seconde exécution, ou envoyer avec un `--request-id` l’entrée de signal ou de mise à jour attendue par le workflow.

## 4. Exécuter via des points d’accès structurés {#4-run-through-structured-handles}

Utilisez le point d’accès le plus précis disponible :

| Tâche | Point d’accès préféré |
| --- | --- |
| Démarrer ou piloter un workflow | `dw workflow:start`, `dw workflow:signal`, `dw workflow:update` ou le client SDK |
| Attendre un résultat | `dw workflow:describe <id> --output=json`, `dw workflow:update --wait=completed` ou le handle SDK |
| Vérifier la compatibilité | `dw server:info --output=json` et `/api/cluster/info` |
| Inspecter la santé d’une file | `dw task-queue:describe <queue> --output=json` |
| Comparer les interfaces client et worker | [Capacités des clients et workers](./polyglot/cli-python-parity.md) |
| Implémenter un worker dans un autre langage | [Protocole des workers](./polyglot/worker-protocol.md) |
| Implémenter un handler externe | [Interface d’exécution externe](./polyglot/external-execution.md) |

Préférez les sorties JSON ou JSONL dans les cycles d’agent. Les tableaux de terminal sont pour les humains.

## 5. Diagnostiquer avant de réparer {#5-diagnose-before-repairing}

Collectez les faits avant de modifier du code ou de rejouer des commandes :

```bash
dw doctor --output=json
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw task-queue:describe <queue> --output=json
```

`dw debug workflow` capture en un appel l’état d’exécution, les tâches de workflow et d’activité en attente, l’arriéré et les pollers de la file de tâches, les échecs récents et les métadonnées de compatibilité. Si Waterline est activé sur le Server, l’export d’historique de l’exécution sélectionnée ajoute les attentes, temporisateurs, la filiation, les métadonnées de source de projection et les contrôles d’intégrité.

Ces faits permettent à un agent de distinguer un bogue de workflow d’un worker indisponible, d’un identifiant manquant, d’une panne de file de tâches, d’un client incompatible ou d’une action d’opérateur en attente. Ne réparez que lorsque les faits désignent un état de tâches bloqué, et non le code ou une entrée manquante :

```bash
dw workflow:repair <workflow-id> --output=json
```

## 6. Rendre compte avec des contrats {#6-report-with-contracts}

Les rapports d’agent doivent citer des faits stables, pas des captures d’écran :

- version de la documentation et ensemble LLM utilisé
- version du Server selon `server:info` ou `/api/cluster/info`
- identifiant de workflow, identifiant d’exécution, espace de noms et file de tâches
- commande ou méthode SDK appelée
- état JSON, code de sortie ou motif d’échec nommé
- si une réparation a été demandée, et son résultat
- événements récents de l’historique typé et dernier échec durable

Cette forme de rapport est la même pour un Server de développement local et pour un déploiement de production, quel que soit le SDK des workers.

## 7. Vérifier la modification {#7-published-proof}

Après une modification ou une réparation, relancez la découverte et les points d’accès d’exécution. Confirmez que l’état et l’historique de l’exécution ont évolué comme prévu, que les workers et files de tâches sont sains, et que l’échec diagnostiqué a disparu ou changé comme annoncé. Rendez compte de ce qui a été vérifié, pas seulement de ce qui a été tenté.

## Pages liées {#related-pages}

- [Développement assisté par IA](./ai-assisted-development.md)
- [Contrat d’outillage pour agents](./agent-tooling-contract.md)
- [Server autonome](./polyglot/server.md)
- [Référence des commandes CLI](./polyglot/cli-reference.md)
- [Protocole des workers](./polyglot/worker-protocol.md)
- [Interface d’exécution externe](./polyglot/external-execution.md)
