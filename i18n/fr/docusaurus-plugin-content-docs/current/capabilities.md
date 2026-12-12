---
sidebar_position: 2
title: Index des capacités 2.0
description: Canaux en mode service, versions minimales des SDK, contrats de protocole et index des capacités de Durable Workflow 2.0 pour Go, PHP, Python et Rust.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - capacités Durable Workflow 2.0
  - SDK Go PHP Python Rust
  - préversion du SDK Go
  - matrice des fonctionnalités du moteur de workflows
  - versions minimales exactes des fonctionnalités
---

# Index des capacités de Durable Workflow 2.0 {#durable-workflow-20-capability-index}

Cet index couvre les capacités de la branche stable Durable Workflow 2.0.
Durable Workflow fonctionne en mode service : un Server auto-hébergé détient
l'état durable, et des workers écrits dans n'importe quel langage pris en
charge s'y connectent en HTTP.

## Canaux installables pris en charge {#supported-installable-channels}

Les identités exactes des artefacts relèvent des registres de paquets et des
métadonnées de publication, pas de ce résumé des capacités.

| Interface | Canal pris en charge | Rôle dans cet index |
| --- | --- | --- |
| Server | 2.0 stable | Runtime natif auto-hébergé pour les protocoles v2 du plan de contrôle et des workers. |
| CLI | 2.0 stable | Client opérateur et de diagnostic lisible par machine. |
| SDK Go | Préversion `v0.34.0` | Client `go.durable-workflow.com/sdk` en mode service et worker de workflows et d'activités pour un Server natif auto-hébergé. Non destiné à la production. Nécessite Go 1.26 ou 1.27. |
| SDK PHP | 2.0 stable | Client et worker en mode service, indépendants des frameworks, avec des passerelles Laravel et Symfony. |
| SDK Python | 2.0 stable | Client et worker en mode service. |
| SDK Rust | 2.0 stable | Client et worker en mode service. |
| Waterline | 2.0 stable | Interface opérateur intégrée au Server à partir de 3.52.1, désactivée par défaut. L'image de service `durableworkflow/waterline` est obsolète et reçoit des correctifs de sécurité jusqu'au 2027-06-30 ; consultez le [guide de migration](/docs/waterline-migration/). |

PHP, Python et Rust sont les trois langages des SDK officiels stables en mode
service. Ils partagent des noms de type stables sous forme de chaînes, un même
modèle durable de commandes et d'historique, la version `2` du plan de contrôle,
la version majeure `1` du protocole worker et l'enveloppe publique des charges
utiles. Rust est un SDK de workflows : il exécute du code de workflow
déterministe, des activités et des services workers, au-delà des appels bruts
au protocole. Python associe l'écriture de workflows à des clients d'exploitation
des espaces de noms, planifications, workers, files, historiques, réparations et autres opérations.

Le SDK Go `v0.34.0` est une préversion destinée au développement et à
l'évaluation. Il utilise les mêmes protocoles et le même format de charges
utiles : un worker Go échange donc entrées et résultats avec des workers PHP,
Python et Rust. Le [guide du SDK Go](/docs/polyglot/go/) décrit ce qu'il prend
en charge aujourd'hui et ce qu'il ne fournit pas encore ; les lignes
ci-dessous ne le couvrent pas.
[Qualification de la préversion](https://github.com/durable-workflow/sdk-go/issues/1#issuecomment-7388055739).

Les preuves de capacités ci-dessous
ne s'appliquent que si le runtime choisi annonce le contrat requis.

Les SDK PHP 2.3.2, Python 2.5.7 et Rust 3.5.0 utilisent par défaut le protocole
worker `1.20`. Les workers par défaut nécessitent un Server annonçant `1.20` ou
une version mineure ultérieure de la majeure `1`. Chaque SDK permet aussi de
choisir explicitement `1.19` pour un Server compatible plus ancien. L'annulation
coopérative exige `1.20` et son activation explicite. La découverte du runtime
et les métadonnées publiées du SDK sélectionné déterminent la compatibilité.
Consultez [Compatibilité des versions](/docs/compatibility/) et le
[protocole worker](/docs/polyglot/worker-protocol/).

## Déploiements embarqués ou v1 existants {#existing-embedded-or-v1-deployments}

La bibliothèque Laravel embarquée (`durable-workflow/workflow`) et Workflow v1
ne sont pas des canaux en mode service, et cet index ne les couvre pas. La
bibliothèque est figée : elle reçoit les correctifs de sécurité, mais plus
aucune nouvelle fonctionnalité, et rien n'est retiré pour les utilisateurs
existants. Pour faire passer une application existante en mode service,
suivez [Passer une application Laravel en mode service](/docs/laravel-adoption/).
Le [runbook de migration de l'embarqué vers Server](/docs/polyglot/embedded-to-server/)
couvre les étapes côté Server, y compris l'import des exécutions embarquées
éligibles.

## Capacités et versions minimales des SDK {#capability-and-sdk-floors}

Chaque ligne décrit le mode service : un Server auto-hébergé détient le
runtime, et les workers des SDK officiels exécutent le code des workflows et
des activités. La colonne SDK consigne volontairement les différences. Un SDK
absent ou limité n'est pas présumé offrir la parité.

| Capacité | Contrat 2.0 actuel et version minimale officielle | Preuves 2.0 explicites |
| --- | --- | --- |
| Workflows | Les workers distants PHP, Python et Rust exécutent des workflows déterministes. | [SDK PHP](/docs/polyglot/php/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Activités et services | Les trois SDK en mode service permettent d'écrire des activités. Les workflows et activités Rust s'exécutent dans des services workers officiels. Python et PHP exposent aussi des clients officiels de contrôle et de service. | [Options d'activité selon les SDK](/docs/polyglot/activity-options/), [SDK PHP](/docs/polyglot/php/), [Exécution externe](/docs/polyglot/external-execution/) |
| Appels de service entre espaces de noms | Les SDK PHP et Python créent des opérations de service durables enregistrées, avec attente de fin ou seulement d'admission et résultats enregistrés. L'espace de noms cible en PHP mode service utilise actuellement l'option de tableau `namespace`. La création d'appels Rust reste indisponible jusqu'à [sdk-rust #86](https://github.com/durable-workflow/sdk-rust/issues/86). | [Catalogue partagé et prise en charge des SDK](/docs/polyglot/service-operations/) |
| Signaux | Les interfaces de workflow PHP, Python et Rust offrent une mutation durable asynchrone à leurs versions minimales actuelles. | [Signaux de workflow](/docs/polyglot/workflow-signals/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Requêtes de lecture | Les requêtes de relecture en lecture seule sont prises en charge. PHP, Python et Rust exposent des gestionnaires et clients de requête. Les tâches de requête relues en Rust exigent le protocole worker `1.8` ou ultérieur. | [SDK PHP](/docs/polyglot/php/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Mises à jour | PHP, Python et Rust exposent des clients et gestionnaires workers de mise à jour. Les validateurs déclarés en Python valident synchroniquement avant acceptation quand la découverte Server annonce ce contrat exact : l'acceptation suit l'approbation, tandis que rejet, perte de worker, dépassement de délai et achèvement bloqué par clôture de bail échouent explicitement. PHP et Rust ne permettent pas d'écrire des validateurs et n'en déclarent aucun. | [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/#workflow-updates) |
| Temporisateurs | Les temporisateurs durables du runtime de service sont relus en PHP, Python et Rust. | [Durées du SDK PHP](/docs/polyglot/php/#durations), [SDK Rust](/docs/polyglot/rust/) |
| Nouvelles tentatives | La politique durable de nouvelles tentatives d'activité est enregistrée avec la commande. PHP, Python et Rust exposent ces options à leurs versions minimales actuelles. | [Options d'activité selon les SDK](/docs/polyglot/activity-options/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Délais | Les runtimes en mode service du Server auto-hébergé appliquent les familles de délais des activités et des workflows. Rust inclut les options d'activité et les échéances d'exécution et de démarrage d'exécution des workflows. | [Options d'activité selon les SDK](/docs/polyglot/activity-options/), [SDK Rust](/docs/polyglot/rust/) |
| Workflows enfants | PHP, Python et Rust lancent et attendent des enfants durables. Leur identité de type interlangage est une chaîne stable et leurs charges utiles utilisent l'enveloppe partagée. | [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Composition parallèle déterministe | PHP `all()`/`parallel()`, les listes imbriquées avec yield de Python et Rust `WorkflowContext::parallel()`/`join()` planifient des groupes d'activités, d'enfants, de temporisateurs, mixtes et imbriqués via des commandes ordinaires. Les trois publient les métadonnées partagées d'identité et de chemin de groupe et restaurent les résultats dans l'ordre des entrées imbriquées. | [SDK Python](/docs/polyglot/python/#fan-out), [SDK Rust](/docs/polyglot/rust/#deterministic-parallel-groups) |
| <span id="durable-first-completion-selection-capability">Sélection durable du premier achèvement</span> | Les SDK de service PHP, Python et Rust lancent des membres indépendants : activité, workflow enfant, temporisateur, attente d'entrée externe et groupe imbriqué. Un gagnant est persisté avec une identité de membre stable. Les autres continuent et conservent leurs moyens d'attente et d'annulation. | [SDK PHP](/docs/polyglot/php/#first-completion-selection), [SDK Python](/docs/polyglot/python/#first-completion-selection), [SDK Rust](/docs/polyglot/rust/#durable-first-completion-selection) |
| Compensation saga | Les assistants Saga de PHP, Python `WorkflowContext.saga()` et Rust `WorkflowContext::saga()` enregistrent des compensations durables après la réussite de l'action et les exécutent par défaut séquentiellement dans l'ordre inverse. Python et Rust s'arrêtent au premier échec de compensation et conservent les échecs initial et de compensation. PHP expose aussi des politiques facultatives parallèles et de poursuite malgré les erreurs. | [SDK Python](/docs/polyglot/python/#saga-compensation), [SDK Rust](/docs/polyglot/rust/#saga-compensation) |
| Annulation | Les SDK en mode service PHP, Python et Rust prennent en charge les demandes d'annulation coopérative avec une identité racine unique, une échéance immuable et un nettoyage borné sur les workers explicitement activés. L'annulation terminale immédiate reste disponible avec protection de l'exécution sélectionnée et résultats typés. | [Annulation en mode service](/docs/polyglot/cancellation/), [SDK Rust](/docs/polyglot/rust/) |
| Terminaison | La terminaison clôt immédiatement une exécution avec un résultat terminal distinct ; elle est exposée par les runtimes Server auto-hébergés, la CLI et les interfaces de contrôle PHP, Python et Rust. | [API Server](/docs/polyglot/server-api-reference/), [Référence CLI](/docs/polyglot/cli-reference/) |
| Effets de bord | PHP, Python et Rust enregistrent une valeur non déterministe exactement une fois, puis décodent la valeur enregistrée à la relecture. | [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Workflow Streams | PHP, Python et Rust exposent des opérations typées de liste, description, abonnement/reprise par décalage, ajout, fermeture et erreur sur les flux de sortie appartenant au Server et limités à l'exécution. Les trois produisent des émissions sûres à la relecture à partir d'une identité de commande durable. Python résout les charges utiles externes via son pilote de stockage configuré. PHP et Rust conservent les références opaques. | [Workflow Streams](/docs/polyglot/workflow-streams/), [matrice SDK exacte](/workflow-stream-capabilities.json), [scénarios du runtime](/platform-conformance/workflow-stream-runtime-scenarios.json) |
| Marqueurs de version | PHP, Python et Rust exposent des marqueurs durables pour faire évoluer le code de manière compatible. | [Déploiement par build ID](/docs/polyglot/worker-build-id-rollout/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Relecture déterministe | Les workers PHP, Python et Rust reconstruisent les décisions à partir de l'historique durable et signalent le non-déterminisme avec un type précis au lieu de réexécuter le travail externe. | [Protocole worker](/docs/polyglot/worker-protocol/), [Conformité de la plateforme](/docs/platform-conformance/), [SDK Rust](/docs/polyglot/rust/) |
| Planifications | Les runtimes Server auto-hébergés détiennent les planifications durables. PHP, Python et la CLI exposent les opérations de planification. Rust ne revendique pas d'API de gestion des planifications. | [Référence CLI](/docs/polyglot/cli-reference/), [SDK Python](/docs/polyglot/python/#schedules) |
| Espaces de noms | Les runtimes en mode service sont limités par espace de noms. Les clients PHP/Python et la CLI les gèrent si le runtime choisi expose cette opération. Les workers et clients Rust ciblent un espace de noms, sans revendiquer son administration à la version minimale actuelle. | [Espace de noms, authentification et workers](/docs/polyglot/namespace-auth-workers/), [API Server](/docs/polyglot/server-api-reference/) |
| Attributs de recherche | Les runtimes Server auto-hébergés indexent des attributs de recherche typés. PHP et Python exposent des interfaces d'écriture et de contrôle ; la CLI et les API opérateur offrent une découverte et un filtrage structurés. | [Langage de requête de visibilité](/docs/polyglot/visibility-query-language/), [SDK Python](/docs/polyglot/python/#search-attributes) |
| Compatibilité des workers | Les SDK enregistrent runtime, version SDK, identifiant de build, types pris en charge, version de protocole et capacité. Le serveur publie les versions acceptées et les faits de routage. | [Compatibilité](/docs/compatibility/), [Compatibilité et routage des workers](/docs/polyglot/worker-compatibility-routing/) |
| Activités locales | Disponibles dans les SDK de service PHP et Python, et dans le SDK Rust 3.1.0 avec activation explicite du worker. | [Matrice en mode service](/docs/polyglot/portable-worker-affinity/) |
| Sessions workers | Disponibles dans les SDK de service PHP et Python, et dans le SDK Rust 3.2.0 avec activation explicite du worker. | [Matrice en mode service](/docs/polyglot/portable-worker-affinity/), [SDK Python](/docs/polyglot/python/#worker-sessions) |
| Exécution avec affinité | Disponible dans le SDK de service PHP. Python et Rust fournissent aussi des caches d'historique bornés facultatifs, activés explicitement sur le worker. Chaque worker doit conserver un comportement correct de relecture à froid. | [Matrice en mode service](/docs/polyglot/portable-worker-affinity/) |
| Interopérabilité des codecs | PHP, Python et Rust utilisent l'enveloppe publique `codec` + `blob` et un même schéma Avro Value récursif fixe. Les branches nommées préservent les distinctions entier/double, texte/octets, booléen/entier et liste/table de correspondance. | [Protocole Avro Value](/docs/polyglot/avro-value-protocol/), [Protocole worker](/docs/polyglot/worker-protocol/), [SDK Rust](/docs/polyglot/rust/) |
| Diagnostics | Le Server, la CLI, les clients SDK et Waterline exposent l'historique des exécutions, l'état des tâches et des workers ainsi que les échecs typés. | [Supervision](/docs/monitoring/), [Référence CLI](/docs/polyglot/cli-reference/), [API opérateur Waterline](/docs/waterline-operator-api/) |
| Outils pour agents | Découvrir -> Modifier -> Exécuter -> Diagnostiquer -> Réparer est accessible via les manifestes publics, schémas, opérations HTTP, JSON CLI, clients SDK, historiques et diagnostics typés et mutations sûres. MCP est une interface facultative, pas la définition. | [Contrat des outils pour agents](/docs/agent-tooling-contract/), [Boucle opératoire des agents](/docs/agent-operating-loop/) |

## Frontière d'interopérabilité des charges utiles {#payload-interoperability-boundary}

Les appels interlangages de workflow et d'activité ne transmettent ni objets PHP
sérialisés, ni pickles Python, ni types d'implémentation Rust. Ils transmettent
des noms de type enregistrés sous forme de chaînes et une enveloppe publique.
Avec `avro`, chaque SDK officiel utilise l'implémentation officielle du langage
et le même schéma Value fixe. Tables de correspondance, listes, chaînes,
octets, entiers, doubles, booléens et valeurs nulles décodés gardent leur type
primitif. Une classe propre à un langage n'est reconstruite que dans son SDK.

Ce contrat couvre les entrées et résultats de workflow, enfants, entrées et
résultats d'activité, signaux, requêtes de lecture, mises à jour et exécution
externe. Les déploiements doivent toujours vérifier les codecs annoncés par
`GET /api/cluster/info` avant d'admettre un worker.

## Frontière de publication et de maturité {#release-and-maturity-boundary}

Les contrats de plateforme indexés ici constituent l'interface stable du produit
2.0. Utilisez l'[évaluateur pour agents IA](/docs/ai-agent-workflow-engine/) pour
décider rapidement si le produit convient.
