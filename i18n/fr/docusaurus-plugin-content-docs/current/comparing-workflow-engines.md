---
sidebar_position: 2.4
title: Comparer les moteurs de workflows
description: En quoi l’exécution durable diffère d’Airflow, de Camunda, de n8n et d’AWS Step Functions, et comment Durable Workflow se compare à Temporal, Restate, DBOS et Inngest, y compris quand les choisir à sa place.
tags:
  - concepts
  - evaluation
  - workflows
keywords:
  - comparaison de moteurs de workflows
  - moteurs d’exécution durable
  - alternative à Temporal auto-hébergée
  - Airflow ou exécution durable
  - Camunda ou workflow sous forme de code
  - comparaison Restate DBOS Inngest
---

# Comparer les moteurs de workflows {#compare-workflow-engines}

« Moteur de workflows » désigne plusieurs sortes d’outils qui résolvent des problèmes différents.
Cette page fait le tri, puis compare Durable Workflow à ses plus proches voisins.

Nous développons Durable Workflow : lisez donc cette page comme le point de vue d’une des parties.
Chaque affirmation sur un autre produit renvoie à la documentation de ce produit, vérifiée le
21 décembre 2026. Les produits évoluent ; suivez les liens avant de décider.

## Lequel vous faut-il ? {#choose}

| Votre situation | À regarder |
| --- | --- |
| Des pipelines batch planifiés qui déplacent et transforment des données | [Airflow](#data-orchestrators) |
| Analystes métier et développeurs partagent un diagramme de processus | [Camunda](#bpmn-engines) |
| Relier des applications SaaS sur un canevas visuel | [n8n](#visual-automation) |
| Tout tourne sur AWS, et vous ne voulez rien exploiter | [Step Functions ou les fonctions durables Lambda](#cloud-state-machines) |
| Du code de longue durée, avec un cloud géré, un SLA ou des preuves à très grande échelle | [Temporal](#temporal) |
| Du code de longue durée sous forme de bibliothèque, avec le Postgres que vous exploitez déjà | [DBOS](#dbos) |
| Des étapes durables dans des fonctions qu’un moteur appelle en HTTP | [Restate](#restate) ou [Inngest](#inngest) |
| Du code de longue durée en Go, PHP, Python, Rust ou TypeScript, sur un seul serveur que vous hébergez, en simple HTTP | Durable Workflow |
| Des jobs isolés en arrière-plan | [Votre file de jobs](./queues-vs-workflows.md#when-a-queue-is-enough) |

## Des outils différents sous un même nom {#categories}

### Orchestrateurs de données : Airflow {#data-orchestrators}

[Airflow](https://airflow.apache.org/docs/apache-airflow/stable/index.html) se présente comme une
plateforme d’orchestration de workflows batch. Vous les définissez en code Python, et l’outil apporte
un large choix d’opérateurs intégrés, un planificateur et des backfills. Sa documentation le dit très
bien adapté aux workflows qui ont un début et une fin clairs et s’exécutent selon un calendrier.

Un moteur d’exécution durable travaille à une autre échelle : une exécution par commande, par client ou
par agent. Les exécutions démarrent quand quelque chose se produit, et attendent des personnes et
d’autres systèmes.

**Choisissez Airflow** pour les chargements nocturnes, les rapports et les pipelines d’entraînement.
**Choisissez l’exécution durable** quand chaque action d’un utilisateur démarre son propre processus.

### Moteurs BPMN : Camunda {#bpmn-engines}

[Camunda 8](https://docs.camunda.io/docs/components/concepts/processes/) exécute des processus modélisés
en BPMN, une notation graphique standard. C’est le diagramme lui-même qui s’exécute, et des
[job workers](https://docs.camunda.io/docs/components/concepts/job-workers/) réalisent ses tâches. Les
[tâches utilisateur](https://docs.camunda.io/docs/components/modeler/bpmn/user-tasks/) apportent
l’affectation et les formulaires pour le travail confié à des personnes.

Dans Durable Workflow, le processus est du code. Il n’y a ni diagramme à modifier ni boîte de tâches
intégrée : vous construisez l’écran d’approbation et vous envoyez un [signal](./features/signals.md).

**Choisissez Camunda** quand des personnes qui n’écrivent pas de code doivent lire et modifier le
processus, ou quand il vous faut des formulaires et des listes de tâches. L’exploiter vous-même en
production demande une [licence Enterprise payante](https://docs.camunda.io/docs/reference/licenses/).

### Automatisation visuelle : n8n {#visual-automation}

[n8n](https://docs.n8n.io/) est un outil d’automatisation de workflows : vous reliez des nœuds sur un
canevas, [dans son cloud ou sur votre propre serveur](https://docs.n8n.io/choose-how-to-use-n8n). Sa
licence est dite [« fair-code »](https://docs.n8n.io/n8n-community-license).

**Choisissez n8n** pour relier rapidement des services existants, avec peu de code. **Choisissez
l’exécution durable** quand le processus fait partie de votre produit et a sa place dans votre dépôt,
avec ses tests et ses revues de code.

### Machines à états dans le cloud : AWS {#cloud-state-machines}

[AWS Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/welcome.html) est un service
géré. Vous décrivez une machine à états en JSON ou dans un éditeur visuel, et elle appelle directement
d’autres services AWS. Ses
[workflows Standard](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html)
peuvent durer jusqu’à un an.

Les [fonctions durables Lambda](https://docs.aws.amazon.com/lambda/latest/dg/durable-functions.html)
apportent les points de contrôle et la relecture au code Lambda ordinaire, avec des attentes qui peuvent
aller jusqu’à un an.

**Choisissez ces services** si AWS est un choix arrêté et que vous ne voulez rien exploiter. **Choisissez un
moteur auto-hébergé** si vous tournez à plusieurs endroits, ou si vous voulez pouvoir déménager sans
réécrire vos workflows.

## Moteurs d’exécution durable {#durable-engines}

Ce sont les plus proches voisins. Tous enregistrent la progression d’un code ordinaire et la reprennent
après une défaillance.

| | Où il s’exécute | Comment votre code se connecte | Langages officiels | Service géré | Licence |
| --- | --- | --- | --- | --- | --- |
| **Durable Workflow** | Un seul processus [Server](./polyglot/server.md) avec SQLite, MySQL, MariaDB ou PostgreSQL | Les workers interrogent le Server en [HTTP et JSON](./polyglot/worker-protocol.md) | Go, PHP, Python, Rust, TypeScript | Non | [MIT](https://github.com/durable-workflow/server/blob/main/LICENSE) |
| **Temporal** | [Quatre services](https://docs.temporal.io/temporal-service/temporal-server), qui peuvent partager [un seul processus](https://docs.temporal.io/self-hosted-guide/small-deployment), avec [Cassandra, PostgreSQL ou MySQL](https://docs.temporal.io/temporal-service/persistence) | Les workers interrogent le serveur en [gRPC](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference) | [Go, Java, .NET, PHP, Python, Ruby, Rust, TypeScript](https://docs.temporal.io/encyclopedia/architecture/temporal-sdks) | [Oui](https://docs.temporal.io/evaluate/cloud) | [MIT](https://github.com/temporalio/temporal/blob/main/LICENSE) |
| **Restate** | [Un seul binaire](https://docs.restate.dev/foundations/key-concepts), isolé ou en cluster, avec son propre stockage | Le serveur [ouvre un flux](https://docs.restate.dev/references/architecture) vers votre service | [Go, Java, Kotlin, Python, Ruby, Rust, TypeScript](https://docs.restate.dev/foundations/key-concepts) | [Oui](https://docs.restate.dev/cloud/getting-started) | [BSL 1.1](https://github.com/restatedev/restate/blob/main/LICENSE) |
| **DBOS** | [Une bibliothèque dans votre application](https://docs.dbos.dev/architecture), avec Postgres | Votre application parle à Postgres | [Go, Java, Python, Rust, TypeScript](https://docs.dbos.dev/) | [Conductor](https://docs.dbos.dev/production/conductor), un plan de contrôle | [MIT](https://github.com/dbos-inc/dbos-transact-py/blob/main/LICENSE) (bibliothèque Python) |
| **Inngest** | Son cloud, ou [un seul binaire auto-hébergé](https://www.inngest.com/docs/self-hosting) avec SQLite ou Postgres | Inngest [appelle votre point de terminaison HTTP](https://www.inngest.com/docs/durable-execution/deploying-functions), ou votre application ouvre un WebSocket | [Go, Python, TypeScript](https://www.inngest.com/docs) | [Oui](https://www.inngest.com/docs) | [SSPL, puis Apache 2.0](https://github.com/inngest/inngest/blob/main/LICENSE.md) |

Tourner dans un seul processus n’est pas ce qui distingue Durable Workflow : Temporal, Restate et Inngest
le peuvent aussi. Les différences tiennent à la façon dont les workers se connectent, aux langages couverts
et à qui peut exploiter le moteur à votre place.

### Durable Workflow et Temporal {#temporal}

Le modèle de programmation est proche. Les deux ont des workflows, des activités, des
[signaux, requêtes et mises à jour](https://docs.temporal.io/encyclopedia/workflow-message-passing), des
[temporisateurs](https://docs.temporal.io/workflow-execution/timers-delays) et des
[workflows enfants](https://docs.temporal.io/child-workflows). Les deux rejouent un
[code de workflow déterministe](https://docs.temporal.io/workflow-definition), et les deux vous demandent de
rendre vos [activités idempotentes](https://docs.temporal.io/activities). Si vous connaissez l’un, vous savez
lire l’autre.

| | Durable Workflow | Temporal |
| --- | --- | --- |
| **Protocole worker** | Requêtes HTTP et JSON documentées | gRPC, défini dans des [fichiers protobuf](https://docs.temporal.io/self-hosted-guide/server-frontend-api-reference) |
| **Ajouter un langage** | Écrire un client HTTP et passer les [contrôles de conformité](https://github.com/durable-workflow/.github/tree/main/conformance) | Générer des stubs gRPC, ou s’appuyer sur le [Core SDK](https://github.com/temporalio/sdk-rust) partagé |
| **Construction des SDK** | Chaque SDK est écrit dans son propre langage | Les SDK .NET, Python, Ruby et TypeScript [partagent un cœur écrit en Rust](https://github.com/temporalio/sdk-rust) |
| **Plus petite installation de production** | Un conteneur et sa base de données. Le Server crée ses tables lui-même | [Un conteneur serveur, PostgreSQL ou MySQL, un outil de schéma et un conteneur d’interface](https://docs.temporal.io/self-hosted-guide/small-deployment) |
| **SQLite** | Pris en charge pour un Server unique | [Développement et tests uniquement](https://docs.temporal.io/self-hosted-guide/small-deployment) |
| **Montée en charge** | [Deux ou trois Servers](./deployment.md#small-clustered-deployments) partageant MySQL ou PostgreSQL, pour ajouter de la capacité. [Le basculement ne se fait pas en autonomie](#our-limits) | Chaque service se dimensionne séparément, avec [jusqu’à 128K shards](https://docs.temporal.io/temporal-service/temporal-server#history-shard) |
| **Service géré** | Aucun | [Temporal Cloud](https://docs.temporal.io/evaluate/cloud), avec un SLA contractuel |

**Choisissez Temporal** si vous voulez un service géré avec un SLA, s’il vous faut des preuves à très grande
échelle, si vous écrivez en Java, .NET ou Ruby, ou si vous préférez l’écosystème le plus large.

**Choisissez Durable Workflow** si vous voulez un seul serveur à exécuter à côté de votre application, un
protocole worker que vous pouvez lire et déboguer avec des outils HTTP ordinaires, ou un worker dans un langage
qui n’a pas encore de SDK.

« En simple HTTP » cache une subtilité. Par défaut, les charges utiles voyagent dans le JSON au format
[Avro](./polyglot/avro-value-protocol.md). Les cinq SDK s’en chargent pour vous. Un worker écrit dans un autre
langage a besoin d’une bibliothèque Avro, ou vous pouvez activer
l’[option JSON](./polyglot/worker-without-sdk.md) sur le Server.

### Restate {#restate}

[Restate](https://docs.restate.dev/foundations/key-concepts) se place devant vos services, leur transmet les
requêtes et journalise chaque étape. Il propose aussi des
[objets virtuels](https://docs.restate.dev/foundations/services), qui conservent un état par clé et n’exécutent
qu’un seul écrivain à la fois.

**Choisissez Restate** pour le traitement durable de requêtes entre services, ou pour un état par clé. Il peut
aussi suspendre une [fonction sur AWS Lambda](https://docs.restate.dev/foundations/key-concepts) pendant qu’elle
attend. Durable Workflow ne peut pas exécuter un worker dans une fonction de courte durée : les workers appellent
le Server et l’interrogent en continu.

### DBOS {#dbos}

[DBOS](https://docs.dbos.dev/architecture) est une bibliothèque. Elle enregistre la progression de vos fonctions
dans Postgres, et il n’y a pas de serveur d’orchestration séparé.

**Choisissez DBOS** quand une application, ou quelques-unes, utilisent déjà Postgres et que vous préférez ne pas
exploiter un service de plus. **Choisissez Durable Workflow** quand plusieurs services écrits dans plusieurs langages
partagent un processus, ou quand il vous faut PHP.

### Inngest {#inngest}

[Inngest](https://www.inngest.com/docs) exécute des fonctions en réponse à des événements, et enregistre le résultat
de chaque étape. Il peut appeler des fonctions que vous déployez sur une plateforme serverless.

**Choisissez Inngest** pour des étapes déclenchées par des événements dans une application serverless, avec un service
hébergé derrière. **Choisissez Durable Workflow** si vous voulez des workers à l’intérieur de votre propre réseau, un
serveur sous licence MIT, ou PHP et Rust.

## Ce qu’il faut savoir avant de choisir Durable Workflow {#our-limits}

- **C’est vous qui l’exploitez.** Il n’y a ni cloud géré ni SLA. Le projet est open source et
  [soutenu par des sponsors](https://github.com/sponsors/durable-workflow).
- **Il est plus jeune que Temporal,** avec un écosystème plus petit : moins d’intégrations, de formations et de
  questions déjà résolues.
- **Les activités peuvent s’exécuter plusieurs fois.** Elles doivent être
  [idempotentes](./constraints/execution-guarantees.md). Par défaut, une activité n’a droit qu’à
  [une tentative](./defining-workflows/activities.md#options) : définissez une politique de relance si elle
  doit survivre à la perte de son worker.
- **Le code de workflow doit être déterministe.** Consultez
  [Contraintes des workflows](./constraints/workflow-constraints.md).
- **Les grandes charges utiles demandent un disque partagé.** Le Server stocke les
  [charges utiles externes](./features/external-payload-storage.md) dans un répertoire. Plusieurs Servers ont besoin
  d’un même volume, partagé entre tous.
- **Le basculement ne se fait pas en autonomie, même dans une seule région.** Aucune version publiée du Server
  n’a réussi le test de basculement complet. Vous pouvez exécuter [plusieurs
  Servers](./deployment.md#small-clustered-deployments), mais répétez d’abord un basculement. Le passage à une
  base de données de secours reste à votre charge, de la mise en place à l’exploitation.
- **Une seule région.** Le fonctionnement actif dans plusieurs régions n’est pas pris en charge. Consultez
  [Déploiements auto-hébergés](./deployment.md).

## Testez les pannes, pas la démo {#evaluate}

Tous les moteurs font bonne figure quand tout se passe bien. Prenez un vrai processus, construisez-le dans les deux
moteurs qui vous plaisent le plus, puis :

1. Tuez le worker au milieu d’une étape. Qu’est-ce qui s’est exécuté deux fois ?
2. Redémarrez le serveur pendant une longue attente. L’attente a-t-elle survécu ?
3. Déployez un code de workflow modifié pendant qu’une exécution est ouverte. Que devient cette exécution ?
4. Trouvez une exécution bloquée. Combien de temps faut-il pour comprendre pourquoi ?
5. Restaurez la base de données depuis une sauvegarde. Qu’avez-vous perdu ?

Pour débuter avec Durable Workflow, suivez le [démarrage rapide](./quickstart.md) et l’un des
[modèles de workflows](./workflow-patterns.md).

*Les noms de produits appartiennent à leurs propriétaires. Durable Workflow n’est ni affilié aux produits cités sur
cette page, ni approuvé par eux.*
