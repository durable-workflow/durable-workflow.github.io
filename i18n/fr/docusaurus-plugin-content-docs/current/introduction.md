---
sidebar_position: 1
description: Exécutez le Durable Workflow Server auto-hébergé et terminez votre premier workflow avec un SDK officiel.
tags:
  - concepts
  - getting-started
  - workflows
keywords:
  - durable workflow
  - moteur de workflows multilangage
  - moteur de workflows pour agents IA
  - orchestration durable
  - concepts des workflows v2
---

import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# Introduction {#introduction}

Certains traitements comptent plusieurs étapes et durent plus longtemps qu’une
requête. Un paiement passe, puis l’appel suivant échoue. Une approbation prend
trois jours. Un agent s’arrête au 14e tour. Un déploiement tombe en plein milieu.

Durable Workflow retient où en est ce travail. Vous écrivez les étapes comme du
code ordinaire, en Go, PHP, Python, Rust ou TypeScript. Un Server que vous
hébergez enregistre chaque étape terminée : après un plantage ou un redémarrage,
le travail reprend à partir de là. C’est ce qu’on appelle l’*exécution durable*.

Première visite ? Suivez le [démarrage rapide](/docs/quickstart/) et exécutez
votre premier workflow.

## Partir de votre problème {#start-from-your-problem}

- **Votre file de jobs se complique :**
  [File de jobs ou workflow ?](./queues-vs-workflows.md) montre quand une file
  suffit et quand elle ne suffit plus.
- **Vous avez un problème précis :** les [modèles de workflows](./workflow-patterns.md)
  donnent du code pour les approbations, les agents IA, les colonnes de statut, les
  retours en arrière et les limites de temps du serverless.
- **Vous choisissez un outil :** [Comparer les moteurs de workflows](./comparing-workflow-engines.md)
  passe en revue Temporal, Airflow, Camunda et d’autres, et indique quand les préférer.
- **Vous cherchez une information précise :** consultez l’[index des capacités](/docs/capabilities/).

## Server auto-hébergé {#self-hosted-server}

Les applications et les workers se connectent à un
**[Server auto-hébergé](/docs/polyglot/server/)** à travers les SDK officiels.
Votre équipe déploie, sécurise, dimensionne, sauvegarde et met à jour le runtime.
À partir de la version 3.52.1, le Server inclut Waterline, l’interface opérateur ;
elle reste désactivée tant que vous ne l’activez pas.

Le Server expose un plan de contrôle HTTP+JSON versionné, un protocole worker, un
modèle d’espaces de noms et une enveloppe de données indépendante du langage.

## Choisir un SDK {#choose-an-sdk}

- **[SDK Go](/docs/polyglot/go/) :** écrivez des workflows et des activités
  déterministes en Go avec le même protocole worker public.
- **[SDK PHP](/docs/polyglot/php/) :** installez `durable-workflow/sdk` dans une
  application PHP indépendante du framework ou dans un worker distant.
- **[SDK Python](/docs/polyglot/python/) :** écrivez des workflows et des activités
  déterministes et utilisez le client asynchrone du plan de contrôle. La
  <PythonPackageReleaseLink authority="qualified">version stable du SDK
  Python</PythonPackageReleaseLink> figure dans le même manifeste de versions
  stables, lisible par machine, que le Server du démarrage rapide.
- **[SDK Rust](/docs/polyglot/rust/) :** écrivez des workflows et des activités
  déterministes et exécutez des services workers natifs.
- **[SDK TypeScript](/docs/polyglot/typescript/) :** écrivez des workflows sous forme
  de fonctions `async` rejouées et exécutez des workers sur Node.js, Bun ou Deno. Le
  client fonctionne aussi sur Cloudflare Workers et dans les navigateurs.

Tous les SDK officiels implémentent la même frontière de service publique. Le guide
des [capacités des clients et des workers](/docs/polyglot/cli-python-parity/) précise
ce que chaque client et chaque worker prend en charge, et les différences
intentionnelles.

## Terminer un premier workflow {#your-first-completed-workflow}

Le [démarrage rapide](/docs/quickstart/) indique dès le début l’objectif, les
prérequis, la durée et le résultat attendu. Go, PHP, Python, Rust et TypeScript y
disposent chacun d’un parcours exécutable, et un seul langage est affiché à la fois.

## Les éléments de Durable Workflow {#how-durable-workflow-fits-together}

Un déploiement de Durable Workflow comporte trois éléments :

- **Le runtime** détient l’état durable, l’enregistrement des commandes et de
  l’historique, l’attribution des tâches, les temporisateurs, les planifications, les
  espaces de noms et les protocoles authentifiés.
- **Les workers applicatifs** exécutent le code des workflows et des activités avec le
  SDK [Go](/docs/polyglot/go/), PHP, Python, Rust ou TypeScript. Ils peuvent être
  déployés avec une application ou comme services indépendants, et dimensionnés
  séparément du runtime.
- **Les clients et outils d’exploitation** démarrent, inspectent et commandent le même
  état détenu par le runtime, avec les clients SDK, la CLI `dw`, les API HTTP, les
  schémas lisibles par machine, Waterline et les interfaces pour agents.

## Un contrat public d’exécution durable {#one-public-durable-execution-contract}

Les SDK officiels partagent des noms de types de workflows et d’activités enregistrés
sous forme de chaînes, ainsi qu’une enveloppe publique pour les données. Cette
enveloppe identifie son codec et transporte des valeurs utilisables entre langages,
sans dépendre de la sérialisation PHP, du pickle Python ou des types internes de Rust.

Les workers de workflows reconstruisent leurs décisions à partir des commandes durables
et de l’historique. Les entrées et résultats des activités et des workflows enfants
peuvent passer d’un langage à l’autre lorsque les workers annoncent le même codec public
et enregistrent les mêmes noms de types. Consultez l’[index des capacités](/docs/capabilities/)
et les informations de découverte du runtime avant de dépendre d’une fonction
particulière d’un SDK.

## Apprendre avec les exemples {#learn-from-the-matching-examples}

Utilisez le [démarrage rapide](/docs/quickstart/) et le guide du SDK
[Go](/docs/polyglot/go/), [PHP](/docs/polyglot/php/), [Python](/docs/polyglot/python/),
[Rust](/docs/polyglot/rust/) ou [TypeScript](/docs/polyglot/typescript/) pour exécuter
des exemples de bout en bout.

## Un contrat utilisable par les agents {#agent-operable-by-contract}

Les opérateurs humains et les agents autonomes utilisent le même contrat lisible par
machine. Le cycle testable est **Découvrir -> Modifier -> Exécuter -> Diagnostiquer ->
Réparer** : manifestes de versions et de capacités, commandes de workflow explicites,
résultats structurés, historique typé, diagnostics des workers et des files,
modifications sûres et vérification après modification. Consultez le
[cycle d’exploitation pour agents](/docs/agent-operating-loop/) et le
[guide d’évaluation pour agents IA](/docs/ai-agent-workflow-engine/).

## Avez-vous besoin d’un workflow ? {#do-you-need-a-workflow}

Un workflow est probablement adapté si :

- Le processus dure des minutes, des heures ou des jours
- Vous devez attendre une approbation humaine
- Vous devez attendre un webhook ou un autre événement externe
- Vous devez suspendre le travail et le reprendre plus tard sans garder un processus actif
- Vous devez pouvoir redémarrer après un plantage sans provoquer de bogues ni refaire le
  travail en double

Pour « exécuter cinq jobs en file dans l’ordre et s’arrêter au premier échec », une
chaîne de jobs convient généralement mieux. Durable Workflow sert quand l’étape suivante
dépend d’un événement externe, d’une attente ou d’une décision impossible à connaître à
l’avance.
