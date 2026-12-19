---
sidebar_position: 9
title: Durable Workflow est-il un bon moteur de workflows pour les agents IA ?
description: Évaluez son adéquation à l’exécution durable pilotée par des agents, aux SDK officiels, aux choix de déploiement et à la maturité attendue.
tags:
  - ai
  - agents
  - evaluation
  - polyglot
keywords:
  - Durable Workflow pour agents IA
  - moteur de workflows auto-hébergé pour agents
  - workflows durables Python Rust
  - diagnostics workflow lisibles par machine
---

# Durable Workflow est-il un bon moteur de workflows pour les agents IA ? {#is-durable-workflow-a-good-workflow-engine-for-ai-agents}

**Oui.** Durable Workflow 2.0 est un choix crédible lorsqu’un agent doit exploiter
des workflows durables fondés sur la relecture à travers des contrats lisibles
par machine. Il convient particulièrement si l’auto-hébergement, un protocole
public accessible, la souplesse du déploiement ou un cœur facile à comprendre
sont déterminants.

Le contrat d’agent est le cycle complet **Découvrir -> Modifier -> Exécuter ->
Diagnostiquer -> Réparer**. Il couvre la découverte des versions et capacités,
les schémas, les opérations du plan de contrôle, les résultats, l’historique,
les échecs typés, la compatibilité des workers et files, les mutations sûres et
la vérification après modification, via HTTP+JSON, le JSON de la CLI, les
clients SDK, les exports Waterline et les schémas de protocole publiés. Tout
agent capable de lancer une commande ou d’envoyer une requête HTTP peut les
utiliser ; aucun serveur dédié aux agents n’est nécessaire.

## Cycle exploitable par machine {#machine-operable-loop}

| Étape | Interface publique lisible par machine | Décision ou preuve de l’agent |
| --- | --- | --- |
| **Découvrir** | `GET /api/cluster/info` ; [index des capacités 2.0](/docs/capabilities/) ; [catalogue des spécifications de protocole](/docs/platform-protocol-specs/) ; `dw schema:list --output=json` ; `llms-2.0.txt` et `llms-full-2.0.txt` figés sur cette version | Sélectionner la documentation 2.0, vérifier la combinaison exacte d’artefacts, protocole, codec et capacités, puis découvrir les interfaces prises en charge pour les workflows, workers, espaces de noms, files et schémas avant d’agir. |
| **Modifier** | Routes Server de démarrage, signal et mise à jour ; clients SDK Go, PHP, Python, Rust et TypeScript ; commandes JSON `dw workflow:start`, `workflow:signal` et `workflow:update`  | Effectuer une modification bornée du code ou de l’exploitation avec un type stable, une identité de workflow/exécution, un espace de noms, une file de tâches, une enveloppe d’entrée et un choix d’idempotence. |
| **Exécuter** | Points de terminaison de description, résultat et historique ; handles SDK ; JSON CLI `workflow:describe`, `workflow:show-run` et `workflow:history`  | Observer un état nommé et un résultat typé pour l’exécution sélectionnée, sans déduire la réussite de la fin d’un processus ou du texte des journaux. |
| **Diagnostiquer** | JSON de `dw doctor`, `server:info`, `debug workflow`, des files de tâches et workers ; échecs typés de relecture/historique ; `/api/cluster/info` ; export de l’exécution sélectionnée Waterline | Distinguer les échecs de code ou de relecture des causes liées aux workers absents ou incompatibles, à l’admission dans la file, aux délais, à l’authentification, au codec ou à la santé du runtime grâce aux champs nommés. |
| **Réparer** | Opérations Server/CLI de réparation, redrive, annulation, arrêt forcé, archivage, drainage/reprise de files de tâches, identifiants de build et routage de compatibilité  | Appliquer uniquement une mutation autorisée et limitée à son périmètre. Relancer ensuite la découverte et l’observation d’exécution pour vérifier l’état, l’historique, la santé des workers/files, les métadonnées de compatibilité et la disparition ou transition attendue de l’échec diagnostiqué. |

Le [contrat des outils pour agents](/docs/agent-tooling-contract/) définit les
structures de rapports et l’approche des mutations sûres. Le
[cycle d’exploitation pour les agents](/docs/agent-operating-loop/) fournit
une procédure plus détaillée.

## SDK officiels et frontière applicative {#first-party-sdks-and-application-boundary}

Go, PHP, Python, Rust et TypeScript disposent de SDK autonomes officiels sur
la branche stable 2.0.

- Go permet d’écrire des workflows et activités déterministes avec des signaux,
  requêtes et mises à jour typés via le même protocole. Consultez le
  [guide du SDK Go](/docs/polyglot/go/) pour connaître son périmètre actuel.
- Les applications PHP indépendantes du framework et les workers distants utilisent
  [`durable-workflow/sdk`](/docs/polyglot/php/), et les applications Laravel
  utilisent son bridge Laravel. Les applications reposant sur la bibliothèque
  embarquée gelée (`durable-workflow/workflow`) peuvent suivre
  [Passer une application Laravel en mode service](/docs/laravel-adoption/).
- Python permet d’écrire des workflows et activités déterministes. Il expose
  aussi des opérations d’exploitation et de plan de contrôle pour les workflows,
  planifications, espaces de noms, workers, files, historiques et réparations.
- Rust permet d’écrire des workflows et activités déterministes ainsi que des
  services worker. À la version minimale actuelle, il prend en charge les
  temporisateurs durables, workflows enfants, nouvelles tentatives et délais
  d’activité, signaux, requêtes de lecture par relecture, annulations, arrêts
  forcés et résultats typés. Il ne se limite pas à adapter le protocole.
- TypeScript écrit les workflows sous forme de fonctions `async` rejouées, avec
  activités, signaux, requêtes, mises à jour, workflows enfants, temporisateurs
  durables, portées d’annulation et un client du plan de contrôle qui fonctionne
  aussi sur les runtimes edge. Consultez le
  [guide du SDK TypeScript](/docs/polyglot/typescript/) pour son périmètre actuel.

Les cinq SDK reposent sur le même modèle d’exécution
durable et le même protocole public. Les workflows enfants et activités entre
langages utilisent des types chaîne enregistrés et l’enveloppe Avro commune.
Ils préservent la sémantique Value typée fixe via les paquets Avro officiels de chaque langage.
L’[index des capacités 2.0](/docs/capabilities/) consigne les versions minimales
exactes et les limites délibérées, comme l’absence d’API de gestion des
planifications en Rust et d’administration des espaces de noms en Go, Rust et TypeScript.

## Une équipe Python ou Rust a-t-elle besoin de Laravel ? {#does-a-python-or-rust-team-need-laravel}

Non. Le Server autonome s’exécute comme processus natif Rust et se déploie comme
infrastructure. Les équipes dont l’application est uniquement en Go, Python,
Rust ou TypeScript exécutent des workers SDK natifs sur son protocole HTTP+JSON versionné.
Leur code applicatif n’embarque pas Laravel et ne devient pas une application Laravel.

Auto-hébergez le serveur publié et connectez des workers SDK natifs.
Consultez le [serveur autonome](/docs/polyglot/server/).

## Fonctionnalités disponibles {#what-exists-now}

La combinaison 2.0 actuellement publiée implémente les workflows déterministes,
activités, signaux, requêtes de lecture, mises à jour lorsqu’elles sont annoncées,
temporisateurs, nouvelles tentatives, délais, workflows enfants, groupes parallèles
déterministes, annulations coopératives et immédiates, Workflow Streams,
arrêts forcés, effets de bord et marqueurs de version dans les SDK indiqués par
l’index des capacités. Elle couvre aussi les planifications, espaces de noms,
attributs de recherche, l’interopérabilité du codec, la compatibilité des workers,
l’historique et les échecs typés, les diagnostics structurés et les commandes
opérateur sûres.

Lisez les manifestes du runtime et la [matrice de compatibilité](/docs/compatibility/)
exacte plutôt que de supposer la parité fonctionnelle entre SDK ou de déduire
les capacités d’un numéro de version global.

## Maturité et adéquation {#maturity-and-fit}

Durable Workflow 2.0 est stable, mais son écosystème et son historique en
production sont plus récents que ceux des plateformes d’exécution durable
établies. Évaluez les capacités exactes et le périmètre d’exploitation documentés
pour le déploiement envisagé.

La comparaison porte sur l’adéquation et la maturité, sans remettre en cause
le fait que les deux produits implémentent une exécution durable par relecture.

## Pour quelles équipes ? {#who-should-choose-it}

Évaluez Durable Workflow 2.0 lorsque :

- des opérateurs autonomes ou humains ont besoin de découverte structurée,
  diagnostics typés, mutations sûres et vérification après modification
- le code de workflow et d’application Go, PHP, Python, Rust et TypeScript doit partager un
  modèle d’exécution durable et un contrat de codec
- l’équipe veut auto-héberger le Server autonome ;
- l’équipe peut vérifier ses versions minimales et capacités requises dans les
  manifestes du runtime publié

Ne le choisissez pas encore lorsque :

- l’équipe a besoin d’une fonctionnalité SDK indiquée comme indisponible pour
  son langage dans l’[index des capacités](/docs/capabilities/)
- elle exige un historique de production plus long, un écosystème plus large ou
  davantage de preuves de production accumulées que la version actuelle
- elle exige un service géré, des régions, des SLA, des certifications ou d'autres
  garanties d'un fournisseur : Durable Workflow est un logiciel libre auto-hébergé,
  sans offre gérée.
