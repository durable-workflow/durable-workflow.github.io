---
sidebar_position: 9.3
title: Contrat d’outillage pour agents
description: L’API HTTP du Server, le JSON de la CLI dw, les diagnostics du Server, les exports Waterline et les fixtures SDK forment un seul contrat Durable Workflow exploitable par machine.
tags:
  - ai
  - agents
  - operations
keywords:
  - outillage d’agents durable workflow
  - contrat d’outillage IA
  - diagnostic de workflows pour agents
  - opérations de workflow lisibles par machine
---

# Contrat d’outillage pour agents {#agent-tooling-contract}

Durable Workflow rend l’exploitation assistée par IA prévisible en exposant les faits du Server via des contrats stables. Un outil ne doit pas déduire l’état d’un workflow à partir de HTML, traiter les journaux comme source de vérité ni deviner quel comportement SDK correspond à une commande CLI. Il doit lire la version de la documentation, découvrir le Server, appeler des opérations documentées et rapporter des faits nommés.

Cette page définit la forme de contrat que les agents, scripts, SDK et tout outil bâti sur eux doivent préserver.

## Couches du contrat {#contract-layers}

| Couche | Point d’accès stable | Attente du contrat |
| --- | --- | --- |
| Consultation de la documentation | Les `llms.txt` et `llms-full.txt` canoniques suivent la documentation stable 2.0. `llms-2.0.txt` et `llms-full-2.0.txt` sont des alias épinglés de la même ligne. | Utiliser les URL canoniques pour le travail produit 2.0. Épingler `-1.x.txt` quand une URL doit nommer la ligne 1.x archivée, ou `-2.0.txt` quand un consommateur exige une URL de version majeure explicite. |
| Découverte du Server | `GET /api/cluster/info`, `dw server:info --output=json`, `dw doctor --output=json` | Version, manifestes de protocole et de capacités, authentification et compatibilité client sont des champs nommés. |
| Opérations de workflow | Routes du plan de contrôle du Server ; commandes JSON `dw` ; clients SDK Go, PHP, Python, Rust et TypeScript | Chaque client rapporte l’identifiant de workflow, l’identifiant d’exécution, l’espace de noms, la file de tâches, l’état de la commande et des champs d’échec nommés sans extraire une interface. |
| Diagnostic | `dw debug workflow --output=json`, `dw workflow:history --output=json`, `dw task-queue:describe --output=json` | Les faits sur les exécutions bloquées, l’historique, les files de tâches, les workers et la compatibilité sont lisibles par machine et bornés. |
| Preuves durables | Détail et export d’historique de l’exécution sélectionnée dans Waterline | Relecture, attentes, temporisateurs, filiation, source de projection, contrôles d’intégrité, échecs durables et actions possibles de l’opérateur proviennent d’un état typé. |
| Parité entre langages | Fixtures de requêtes partagées et tests SDK | Les opérations partagées du plan de contrôle gardent la même forme de requête dans la CLI et les SDK. |

Chaque couche doit être utilisable seule. Ensemble, elles donnent à un agent assez de contexte pour faire une petite modification, la prouver et expliquer le résultat.

## Conception des outils {#mcp-tool-design}

Un outil pour agents bâti sur le Server, comme un script d’encapsulation ou l’intégration d’agents propre à une application, doit exposer directement les concepts de Durable Workflow :

- Utiliser les noms du produit comme workflow, exécution, file de tâches, planification, historique, échec, worker, espace de noms et compatibilité.
- Renvoyer des identifiants stables et des champs d’état nommés plutôt que des résumés en prose.
- Inclure des tableaux et aperçus bornés pour l’historique, les échecs et les charges utiles, afin qu’un client les inspecte sans télécharger une trace illimitée.
- Séparer la découverte de la mutation. Un client doit pouvoir demander ce qui existe et ce qu’il peut faire avant de démarrer ou piloter un workflow.
- Faire passer les mutations par les opérations documentées du Server, comme `workflow:repair`, pour que leurs refus restent structurés.
- Utiliser le rôle Server le plus restreint possible : `viewer` pour inspecter, `operator` pour les commandes.
- Ne jamais inclure de valeurs secrètes, de noms d’hôte propres à un client ni d’identifiants propres à un compte dans les descriptions d’outils ou les métadonnées de résultat.

Les résultats doivent citer des faits durables de workflow qu’un humain peut reproduire avec `dw`, Waterline ou un SDK.

## Parité des commandes et des SDK {#command-and-sdk-parity}

L’automatisation doit pouvoir passer d’un client à l’autre sans dérive sémantique :

| Famille d’opérations | Signal de parité requis |
| --- | --- |
| start, signal, update, query, repair, cancel, terminate, archive | Les corps de requête CLI et SDK correspondent à la forme documentée du plan de contrôle. |
| history, describe, list, result | Les réponses préservent identifiants stables, noms d’état, horodatages et champs d’échec. |
| files de tâches et workers | Capacité, leases, slots, compatibilité et identifiants de worker restent des faits structurés. |
| exécution externe | Les enveloppes d’entrée et de résultat restent neutres vis-à-vis du langage et portent des résultats de bridge nommés. |

Lorsque vous ajoutez une commande CLI ou une méthode SDK pour une action du plan de contrôle, privilégiez une fixture partagée ou un exemple JSON documenté qu’un autre client peut vérifier. Des tableaux lisibles par les humains peuvent exister, mais JSON ou JSONL est le contrat d’automatisation.

## Forme d’un rapport de diagnostic {#diagnosis-report-shape}

Lorsqu’un outil explique une exécution en échec ou bloquée, le rapport doit inclure :

- version de la documentation et page source utilisée
- version du Server
- commande ou méthode SDK appelée
- identifiant de workflow, identifiant d’exécution, espace de noms et file de tâches
- état actuel et résumé du dernier échec durable
- noms des événements récents de l’historique typé
- attentes, temporisateurs, tâches ou leases d’activités externes en cours
- faits de compatibilité des workers et files de tâches si disponibles
- code de sortie, statut HTTP, erreur de validation ou motif de blocage nommé
- si une réparation a été demandée, et si elle a été lancée, refusée ou jugée inutile

Cette forme garde les rapports portables entre déploiements du Server et entre tous les SDK.

## Diagnostiquer et réparer {#root-cause-and-remediation}

Utilisez le contrat JSON de la CLI `dw` et les routes du plan de contrôle du Server pour inspecter et réparer une exécution :

```bash
dw debug workflow <workflow-id> --output=json
dw workflow:history <workflow-id> <run-id> --output=json
dw workflow:repair <workflow-id> --output=json
dw system:repair-status --output=json
dw system:repair-pass --output=json
```

Ces commandes forment le contrat pris en charge pour l’inspection, la mutation sûre, le diagnostic et l’automatisation des réparations. Diagnostiquez avant de réparer et, après une réparation, relisez l’état et l’historique de l’exécution pour confirmer la transition attendue.

## Garde-fous pour les agents {#guardrails-for-agents}

Autorisez les agents à automatiser la routine, pas à contourner le modèle durable :

- Garder l’orchestration des workflows déterministe.
- Placer E/S, aléatoire, appels d’API externes et identifiants dans des activités ou des handlers externes.
- Utiliser signaux, mises à jour, requêtes de lecture, planifications, temporisateurs et flux de messages plutôt que des tables d’état improvisées pour piloter les workflows.
- Traiter l’export d’historique Waterline comme une preuve, pas comme une API de mutation.
- Traiter les tables de base de données et routes internes du Server comme des détails d’implémentation, sauf si la documentation publique les nomme explicitement.

L’invariant reste lisible par un humain : les workflows enregistrent des décisions durables, les activités effectuent le travail faillible, et la relecture doit pouvoir expliquer ce qui s’est passé. Le contrat d’outillage donne aux agents des points d’accès stables pour le reste.

## Pages liées {#related-pages}

- [Développement assisté par IA](./ai-assisted-development.md)
- [Cycle d’exploitation pour agents](./agent-operating-loop.md)
- [Capacités des clients et workers](./polyglot/cli-python-parity.md)
- [Référence de l’API HTTP du Server](./polyglot/server-api-reference.md)
- [Surveillance](./monitoring.md)
