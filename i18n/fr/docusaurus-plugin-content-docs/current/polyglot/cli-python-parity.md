---
title: Capacités des clients et des workers
description: Comparer les capacités des clients et workers de la CLI et des SDK Go, PHP, Python, Rust et TypeScript.
---

# Capacités des clients et des workers {#client-and-worker-capabilities}

Choisissez une interface selon ce que le processus doit accomplir. La CLI `dw`
et les SDK officiels Go, PHP, Python, Rust et TypeScript partagent les contrats v2 du plan de
contrôle et des workers, mais leurs rôles d'opérateur, de client et de worker
ne sont pas identiques.

Ce guide consacré à tous les clients conserve sa route d'origine
`/docs/polyglot/cli-python-parity/` pour préserver les liens existants.

## Comparaison des capacités {#capability-comparison}

| Capacité | CLI `dw` | SDK Go | SDK PHP | SDK Python | SDK Rust | SDK TypeScript |
| --- | --- | --- | --- | --- | --- | --- |
| Cycle de vie des workflows | **Prise en charge :** commandes opérateur de démarrage, listage, inspection, attente, annulation, terminaison et archivage. [Commandes](./cli-reference.md#workflow-commands) | **Prise en charge partielle :** démarrer (de façon typée ou par nom), sélectionner une exécution par identifiant de workflow, décrire, attendre les résultats, annuler et terminer via `client` et `Handle`. Il liste les workflows et les exécutions avec des itérateurs de pages. Il n'archive pas les exécutions. [Client](./go.md#client) | **Prise en charge :** démarrer, décrire, lister, attendre les résultats, annuler, terminer et archiver via `Client` et `WorkflowHandle`. [Éléments de preuve du cycle de vie](./php.md#lifecycle-updates-schedules-and-visibility) | **Prise en charge :** démarrer, lister/décrire, attendre les résultats, annuler, terminer et archiver via le client asynchrone. [Opérations sur les workflows](./python.md#workflow-operations) | **Prise en charge partielle :** démarrer, décrire, attendre les résultats, annuler et terminer via `Client` et `WorkflowHandle`. Il n'archive pas les exécutions. [Opérations terminales](./rust.md#cancel-terminate-and-handle-terminal-outcomes) | **Prise en charge partielle :** démarrer, sélectionner une exécution par identifiant de workflow, décrire, attendre les résultats, annuler, demander l'annulation, terminer et lire l'historique via `Client` et `WorkflowHandle`, et lister les workflows. Il n'archive pas les exécutions. [Client](./typescript.md#client) |
| Signaux | **Prise en charge :** envoyer par identifiant de workflow ou à une exécution sélectionnée. [Commandes](./cli-reference.md#workflow-commands) | **Prise en charge :** envois typés par le client, clés de requête avec nouvelles tentatives préparées et enregistrées, signal-with-start, attentes et gestionnaires de signaux dans les workflows, et signaux envoyés à d'autres workflows depuis le code de workflow. [Signaux](./go.md#signals) | **Prise en charge :** méthodes d'envoi du client et du handle, signal-with-start, historique des signaux du worker et signaux vers d'autres workflows depuis le code du workflow. [API PHP](./php.md#lifecycle-updates-schedules-and-visibility) | **Prise en charge :** envoi par le client asynchrone, signal-with-start, gestionnaires de signaux dans le workflow et signaux vers d'autres workflows depuis le code du workflow. [Messages](./python.md#signals-queries-and-updates) | **Prise en charge :** envoi par le client et le handle, signal-with-start, traitement des signaux par les workers et signaux vers d'autres workflows depuis le code du workflow. [API Rust](https://rust.durable-workflow.com/) | **Prise en charge :** envois par le handle avec clés de requête, signal-with-start, attentes et gestionnaires de signaux dans les workflows, et signaux envoyés à d'autres workflows depuis le code de workflow. [Signaux](./typescript.md#signals) |
| Requêtes de lecture | **Prise en charge :** exécuter une requête de lecture nommée avec une sortie structurée. [Commandes](./cli-reference.md#workflow-commands) | **Prise en charge :** requêtes typées du client et gestionnaires de requêtes du worker exécutés par relecture sur Native Server 3.30.0 ou ultérieur. [Requêtes de lecture](./go.md#queries) | **Prise en charge :** requêtes du client et du handle, et gestionnaires de requêtes enregistrés sur le worker. [API PHP](./php.md#lifecycle-updates-schedules-and-visibility) | **Prise en charge :** requêtes du client asynchrone et gestionnaires de requêtes du worker exécutés par relecture. [Messages](./python.md#signals-queries-and-updates) | **Prise en charge :** requêtes du client et gestionnaires de requêtes du worker exécutés par relecture quand la découverte du runtime annonce la prise en charge des tâches de requête. [API Rust](https://rust.durable-workflow.com/) | **Prise en charge :** requêtes par le handle et gestionnaires de requête rejoués côté worker. [Requêtes](./typescript.md#queries) |
| Mises à jour | **Prise en charge :** soumettre et attendre l'acceptation ou la fin. [Commandes](./cli-reference.md#workflow-commands) | **Prise en charge :** `client.StartUpdate`, mises à jour préparées, `worker.RegisterUpdate` et validateurs en lecture seule via `worker.RegisterUpdateValidator`. [Mises à jour](./go.md#updates) | **Prise en charge :** `updateWorkflow`, `registerUpdate` et, à partir de 3.32.0, validateurs via `#[UpdateValidator]` ou `Worker::registerUpdateValidator()`. [Validateurs de mises à jour](./php.md#update-validators) | **Prise en charge :** clients, gestionnaires de workflow et validateurs synchrones déclarés lorsque la découverte annonce le contrat préalable à l'acceptation. Les workers déclarant des validateurs refusent les runtimes incompatibles. [Messages](./python.md#signals-queries-and-updates) | **Prise en charge :** interfaces de mise à jour du client, du handle, des charges utiles Avro et des gestionnaires enregistrés sur le worker et, à partir de 4.25.0, validateurs via `Worker::register_update_validator`. [Mises à jour](./rust.md#workflow-updates) | **Prise en charge :** mises à jour par le handle avec clés de requête, gestionnaires de mise à jour côté worker qui aboutissent sans attendre d'appel durable, et validateurs déclarés quand la découverte annonce la validation synchrone des mises à jour. [Mises à jour](./typescript.md#updates) |
| Planifications | **Prise en charge :** cycle de vie complet, rattrapage et historique d'audit des planifications. [Commandes](./cli-reference.md#schedule-commands) | **Prise en charge :** cycle de vie complet des planifications, backfill et historique d’audit via `Client` et `ScheduleHandle` depuis 1.10.0. [Planifications](./go.md#schedules) | **Prise en charge :** cycle de vie complet et listage des planifications via `Client`. [API PHP](./php.md#lifecycle-updates-schedules-and-visibility) | **Prise en charge :** cycle de vie asynchrone complet des planifications et pagination de l'historique d'audit. [Planifications](./python.md#schedules) | **Prise en charge :** cycle de vie complet des planifications, rattrapage et historique d'audit via `Client::create_schedule` et `ScheduleHandle` depuis 6.8.0. [SDK Rust](./rust.md) | **Prise en charge partielle :** créer, lister, décrire, mettre à jour, suspendre, reprendre, déclencher, rattraper et supprimer via `Client` et `ScheduleHandle` ; ne lit pas l'historique d'audit des planifications. [Client](./typescript.md#client) |
| Visibilité | **Prise en charge :** recherche de workflows/exécutions, workers, files de tâches, historique et JSON de diagnostic. [Commandes](./cli-reference.md#workflow-commands) | **Prise en charge partielle :** le client Go liste les workflows et les exécutions d'un workflow avec des itérateurs de pages et décrit une exécution sélectionnée. À partir de 1.21.0, il lit aussi l'historique des exécutions et la découverte du Server, et administre les espaces de noms. Il ne lit ni les workers ni les files de tâches ; pour ces éléments, utilisez la CLI ou un autre SDK. [Lister les workflows](./go.md#list-workflows), [historique d'exécution](./go.md#run-history), [espaces de noms](./go.md#namespaces) | **Prise en charge :** listes de workflows filtrées et itérateurs paresseux de listes et de l’historique d’une exécution exacte, namespaces, workers et files de tâches. [Pagination](./php.md#workflow-list-and-history-pages) | **Prise en charge :** interfaces client pour les workflows, planifications, espaces de noms, workers, files, historiques et attributs de recherche, dont les itérateurs paresseux de listes de workflows et d’historique d’une exécution explicite. [Pagination](./python.md#workflow-list-and-history-pages) | **Prise en charge partielle :** listes de workflows filtrées, itérateurs paresseux de listes et de l’historique d’une exécution exacte et, à partir de 6.9.0, administration des namespaces. Il ne lit ni les workers ni les files de tâches. [Espaces de noms](./rust.md#namespaces), [API Rust](https://rust.durable-workflow.com/durable_workflow/struct.Client.html#method.iter_workflow_history) | **Prise en charge partielle :** liste les workflows avec une requête de visibilité, décrit une exécution et lit son historique, lit les sessions de worker et, à partir de 0.4.0, administre les espaces de noms, mais ne lit ni les workers ni les files de tâches. [Lister les workflows](./typescript.md#list-workflows) |
| Exécution des workers | **Périmètre volontairement différent :** les commandes de bas niveau du protocole worker servent au diagnostic et à la conformité ; `dw` n'est pas un runtime de worker applicatif. [Commandes worker](./cli-reference.md#worker-protocol-commands) | **Prise en charge :** gestionnaires déterministes de workflows, activités, activités locales, requêtes de lecture, mises à jour et validation des mises à jour via `worker`. [Worker Go](./go.md#worker) | **Prise en charge :** gestionnaires distants de workflows, activités, activités locales, requêtes de lecture, mises à jour et validation des mises à jour via `durable-workflow/sdk`. [Worker PHP](./php.md#run-a-remote-php-worker) | **Prise en charge :** gestionnaires déterministes de workflows, activités, activités locales, requêtes de lecture, mises à jour et validation des mises à jour. [Worker Python](./python.md#worker) | **Prise en charge :** gestionnaires natifs de workflows, activités, activités locales, requêtes de lecture, mises à jour et validation des mises à jour. [API worker Rust](https://rust.durable-workflow.com/) | **Prise en charge :** gestionnaires de workflow rejoués, d'activité, d'activité locale, de requête, de mise à jour et de validation de mise à jour sur Node.js, Bun ou Deno. [Worker TypeScript](./typescript.md#worker) |

**Prise en charge** signifie que l'interface de la version actuelle nommée
expose la capacité. **Prise en charge partielle** signifie qu'elle en expose
une partie et nomme ce qui manque. **Périmètre volontairement différent** indique une frontière de rôle
intentionnelle. **Non prise en charge** est une lacune actuelle explicite,
pas une promesse cachée. La découverte du protocole du runtime reste la
référence lorsqu'une capacité dépend d'un protocole worker négocié.

## Éléments de preuve par interface produit {#evidence-by-product-surface}

### CLI {#cli}

La [présentation de la CLI](./cli.mdx) définit l'installation, les profils,
la sortie structurée et le comportement de sortie. La
[référence des commandes](./cli-reference.md) couvre toute l'interface
opérateur : cycle de vie, messages, planifications, visibilité et commandes
de bas niveau du protocole worker, qui ne constituent volontairement pas une
boucle de worker de SDK.

### SDK Go {#go-sdk}

Le paquet `client` du SDK Go démarre des workflows typés ou nommés, sélectionne
une exécution par identifiant de workflow, liste les workflows et les
exécutions d'un workflow, décrit une exécution, attend son résultat et envoie
signaux, signal-with-start, requêtes de lecture, mises à jour, annulation et
terminaison. Les signaux et mises à jour préparés peuvent être enregistrés puis
retentés depuis un autre processus. Le paquet `worker` exécute les gestionnaires
de workflows, activités, requêtes de lecture, mises à jour et validation des
mises à jour. Le client gère les planifications et, à partir de 1.21.0, lit
l'historique des exécutions et la découverte du Server, et administre les
espaces de noms. Consultez le [guide du SDK Go](./go.md) et la
[référence de l'API Go](https://pkg.go.dev/go.durable-workflow.com/sdk).

### SDK PHP {#php-sdk}

Le SDK PHP épinglé expose des API client et worker distant indépendantes du
framework. Son interface publique actuelle comprend le cycle de vie des
workflows et les handles de résultats, les signaux, requêtes de lecture, mises
à jour, planifications, filtrage/historique des workflows et visibilité des
espaces de noms, workers et files de tâches, ainsi que les gestionnaires
enregistrés de workflows, activités, requêtes de lecture, mises à jour
et validation des mises à jour.
Consultez le [guide du SDK PHP](./php.md) et la
[référence de l'API PHP](https://php.durable-workflow.com/api/) générée.

### SDK Python {#python-sdk}

Le SDK Python associe un client asynchrone du plan de contrôle à des workers
déterministes de workflows et d'activités. Son guide présente les
[opérations client](./python.md#client-api-reference), les
[gestionnaires de messages](./python.md#signals-queries-and-updates),
l'[exécution des workers](./python.md#worker) et la
[gestion des planifications](./python.md#schedules). La
[référence de l'API Python](https://python.durable-workflow.com/) générée
fournit les signatures et types de résultats exacts.

### SDK Rust {#rust-sdk}

Le SDK Rust publié expose le plan de contrôle et le cycle de vie des exécutions sélectionnées, les signaux, les requêtes rejouées, les mises à jour et les workers natifs de workflows et d’activités. `Client::iter_workflows` et `Client::iter_workflow_history` lisent paresseusement les listes et l’historique d’une exécution exacte. Les API de mise à jour comprennent `Client::update_workflow`, `WorkflowHandle::update`, `Worker::register_update` et leurs variantes de valeurs Avro ; `Worker::register_update_validator` déclare des validateurs. À partir de 6.8.0, `Client::create_schedule` et `ScheduleHandle` gèrent les planifications. À partir de 6.9.0, `Client::create_namespace` et ses méthodes associées administrent les espaces de noms. Consultez le [guide du SDK Rust](./rust.md) et la [référence de l’API Rust](https://rust.durable-workflow.com/) générée.

### SDK TypeScript {#typescript-sdk}

Le `Client` du SDK TypeScript démarre des workflows, les liste, leur envoie des signaux avec ou sans signal-with-start, ajoute des messages à leurs flux de messages, les interroge et les met à jour, décrit une exécution, lit son résultat et son historique, annule ou demande l'annulation, termine, fait des redrives et répare des exécutions, et gère les planifications et les espaces de noms. Son `Worker` exécute les workflows sous forme de fonctions `async` rejouées, avec activités, activités locales, sessions de worker, requêtes, mises à jour et validateurs de mise à jour. Le client fonctionne aussi sur Cloudflare Workers et dans les navigateurs. L'historique d'audit des planifications n'en fait pas partie. Consultez le [guide du SDK TypeScript](./typescript.md) et la [référence de l'API TypeScript](https://typescript.durable-workflow.com/) générée.

## Éléments de preuve du contrat commun {#shared-contract-evidence}

Les six produits ciblent le même plan de contrôle HTTP+JSON versionné et
la même enveloppe publique de charge utile. Les éléments de preuve se
répartissent selon ce qu'ils démontrent :

- l'[index des capacités](/docs/capabilities/) consigne les versions minimales
  exactes des artefacts et l'étendue actuelle de la prise en charge ;
- la [suite de conformité de la plateforme](/docs/platform-conformance/)
  consigne les scénarios d'exécution entre clients et entre workers ;
- les dépôts CLI et Python conservent des jeux de requêtes communs pour les
  opérations dont les corps de requête sémantiques sont actuellement comparés
  octet pour octet ;
- les références publiques des API Go, PHP, Rust et TypeScript et leurs tests de publication
  établissent les méthodes supplémentaires prises en charge ci-dessus.

La présence d'un jeu de données commun à deux dépôts ne signifie pas que les
autres SDK ne disposent pas de l'opération. Inversement, un point de terminaison
commun ne signifie pas que chaque produit expose le même rôle d'opérateur ou
de worker.

## Ajouter ou étendre une interface client {#adding-or-extending-a-client-surface}

Lors de l'ajout d'une opération à la CLI ou à un SDK :

1. Gardez les chemins, méthodes, champs sémantiques, enveloppes de charges
   utiles et résultats d'erreur indépendants du langage.
2. Ajoutez des éléments de preuve des requêtes et du runtime pour chaque
   client ou worker participant.
3. Documentez les différences délibérées de syntaxe ou de rôle.
4. Indiquez explicitement les produits non pris en charge.
5. Considérez comme des défauts du contrat public les sérialisations, chemins
   de fichiers, noms de classes ou formes d'erreurs propres à un langage.
