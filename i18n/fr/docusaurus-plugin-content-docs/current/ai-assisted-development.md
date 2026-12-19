---
sidebar_position: 9
title: Développement assisté par IA
description: Orientez les agents de code vers un Durable Workflow Server, son API HTTP, le JSON de la CLI dw, les SDK et Waterline plutôt que vers des captures d’écran et des suppositions.
tags:
  - ai
  - agents
  - llms
keywords:
  - documentation IA durable workflow
  - llms.txt
  - assistants de code IA
---

# Développement assisté par IA {#ai-assisted-development}

Un agent de code travaille au mieux avec Durable Workflow lorsqu’il dialogue avec un [Durable Workflow Server](/docs/polyglot/server/) via des interfaces documentées et lisibles par machine : l’API HTTP du Server, la sortie JSON de la CLI `dw`, les SDK Go, PHP, Python, Rust et TypeScript, et Waterline. Aucun plugin ni serveur dédié aux agents n’est nécessaire. Un agent capable de lancer une commande shell ou d’envoyer une requête HTTP peut tout utiliser.

## Interfaces de consultation {#retrieval-surfaces}

Ancrez l’agent dans la documentation avec ces artefacts pour LLM :

| Interface | URL | Usage |
| --- | --- | --- |
| manifeste canonique | `https://durable-workflow.com/llms.txt` | Index stable de la documentation 2.0. Suit le chemin par défaut non versionné de la documentation. |
| ensemble complet canonique | `https://durable-workflow.com/llms-full.txt` | Documentation en un seul fichier, conforme au manifeste canonique. |
| manifeste v1 | `https://durable-workflow.com/llms-1.x.txt` | Archive 1.x épinglée. |
| ensemble complet v1 | `https://durable-workflow.com/llms-full-1.x.txt` | Ensemble stable 1.x épinglé. |
| manifeste v2 | `https://durable-workflow.com/llms-2.0.txt` | Index 2.0 épinglé, équivalent au manifeste canonique. |
| ensemble complet v2 | `https://durable-workflow.com/llms-full-2.0.txt` | Ensemble 2.0 épinglé. |

Les prompts d’agent par défaut doivent récupérer `/llms.txt` ou `/llms-full.txt` pour le travail stable sur 2.0. N’épinglez les URL `-1.x.txt` que pour maintenir une application 1.x.

## Donner un Server à l’agent {#give-the-agent-a-server}

En local, `dw server:start-dev` lance le Server natif avec SQLite intégré sur `127.0.0.1:8080`. Il ne demande ni Docker ni installation séparée, crée l’espace de noms par défaut et n’accepte que les adresses de bouclage : un agent peut donc le démarrer et le jeter sans risque. Les workers SDK de l’application tournent séparément.

Pour un Server déployé, enregistrez-le comme environnement `dw` et donnez à l’agent un jeton avec le rôle le plus restreint possible : `viewer` pour inspecter, `operator` pour démarrer et piloter des workflows. Vérifiez ensuite la connexion :

```bash
dw doctor --output=json
dw server:info --output=json
```

`dw doctor` indique la connexion résolue, l’authentification et la compatibilité client/Server sous forme de champs nommés. L’agent distingue ainsi un problème de configuration d’un problème de workflow avant de modifier quoi que ce soit.

## Interfaces d’exploitation {#operating-surfaces}

Les agents doivent préférer ces interfaces aux captures d’écran ou au texte libre :

- **API HTTP du Server.** `GET /api/cluster/info` publie la version du Server, les manifestes de protocole, les capacités et le contrat d’exécution externe. La [référence de l’API HTTP du Server](/docs/polyglot/server-api-reference/) décrit les routes du plan de contrôle.
- **CLI `dw`.** Chaque commande accepte `--output=json` et renvoie des [codes de sortie stables](/docs/polyglot/cli#exit-codes). La [référence de la CLI](/docs/polyglot/cli-reference/) les liste.
- **Clients SDK.** Les SDK Go, PHP, Python, Rust et TypeScript partagent les contrats du plan de contrôle et des workers. [Capacités des clients et workers](/docs/polyglot/cli-python-parity/) montre où leurs rôles diffèrent.
- **Waterline.** Le Server peut servir Waterline, l’interface d’exploitation. Le détail de l’exécution sélectionnée et l’export d’historique contiennent les événements d’historique typés, les attentes, les temporisateurs, la filiation, les contrôles d’intégrité et les échecs durables. Utilisez-le comme preuve, pas comme API de mutation.
- **Schémas de protocole.** Le [catalogue des spécifications de protocole](/docs/platform-protocol-specs/) publie les schémas JSON de ces interfaces.

Quand un agent modifie du code de workflow, orientez-le vers les signaux ou mises à jour pour les entrées répétées humaines ou IA, et vers [Workflow Streams](/docs/polyglot/workflow-streams/) pour les sorties durables, via l’API publique du SDK choisi.

Le [cycle d’exploitation pour agents](/docs/agent-operating-loop) transforme ces interfaces en procédure reproductible pour découvrir, modifier, exécuter, diagnostiquer et réparer. Le [contrat d’outillage pour agents](/docs/agent-tooling-contract) définit leur articulation.

## Faits à collecter {#facts-to-collect}

Lorsqu’un agent doit expliquer un workflow bloqué, il collecte d’abord ces faits :

1. `workflow_id` et `run_id`
2. état actuel de l’exécution et résumé du dernier échec
3. événements récents de l’historique typé
4. attentes, temporisateurs et tâches en attente
5. santé des workers et des files de tâches
6. la version du Server et la version de la documentation, `2.0` pour le travail actuel sur le produit

`dw debug workflow <workflow-id> --output=json` en capture la plupart en un seul appel. Ces faits suffisent pour distinguer un bogue de workflow d’un worker indisponible, d’un identifiant manquant, d’une panne de file de tâches, d’un client incompatible ou d’une action d’opérateur en attente.

## Forme du prompt {#prompt-shape}

Donnez aux agents de code des contraintes et des points d’accès explicites :

```text
Use Durable Workflow docs from https://durable-workflow.com/llms-full.txt.
Work against the Durable Workflow Server configured in dw (run `dw doctor
--output=json` first), or start a local one with `dw server:start-dev`.
Use dw commands with --output=json, the Server HTTP API, and the SDK's
public client for discovery, starts, results, history, and repair.
Diagnose with `dw debug workflow` before repairing, and re-check status and
history afterwards. Never scrape Waterline or parse terminal tables.
```

L’objectif est simple : les humains apprennent l’invariant workflow/activité/relecture, et les outils exploitent le Server via des contrats documentés plutôt que par un comportement déduit.
