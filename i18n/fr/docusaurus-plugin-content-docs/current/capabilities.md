---
sidebar_position: 2
title: Index des capacités
description: Canaux en mode service, versions minimales des SDK, contrats de protocole et index des capacités de Durable Workflow pour Go, PHP, Python, Rust et TypeScript.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - capacités Durable Workflow
  - SDK Go PHP Python Rust TypeScript
  - SDK Go v1
  - matrice des fonctionnalités du moteur de workflows
  - versions minimales exactes des fonctionnalités
---

# Index des capacités {#capability-index}

Cet index couvre les capacités de Durable Workflow.
Durable Workflow fonctionne en mode service : un Server auto-hébergé détient
l'état durable, et des workers écrits dans n'importe quel langage pris en
charge s'y connectent en HTTP.

## Canaux installables pris en charge {#supported-installable-channels}

Les identités exactes des artefacts relèvent des registres de paquets et des
métadonnées de publication, pas de ce résumé des capacités.

| Interface | Canal pris en charge | Rôle dans cet index |
| --- | --- | --- |
| Server | Stable (3.x) | Runtime natif auto-hébergé pour les protocoles v2 du plan de contrôle et des workers. |
| CLI | Stable (2.x) | Client opérateur et de diagnostic lisible par machine. |
| SDK Go | Stable (v1) | Client `go.durable-workflow.com/sdk` en mode service et worker de workflows et d'activités pour un Server natif auto-hébergé. Nécessite Go 1.26 ou 1.27. |
| SDK PHP | Stable (3.x) | Client et worker en mode service, indépendants des frameworks, avec des passerelles Laravel et Symfony. |
| SDK Python | Stable (2.x) | Client et worker en mode service. |
| SDK Rust | Stable (6.x) | Client et worker en mode service. |
| SDK TypeScript | Stable (0.1) | Client `@durable-workflow/sdk` et worker de workflows et d'activités en mode service. Exige Node.js 22.18 ou ultérieur, Bun ou Deno ; le client fonctionne aussi sur Cloudflare Workers et dans les navigateurs. |
| Waterline | Intégré au Server | Interface opérateur intégrée au Server à partir de 3.52.1, désactivée par défaut. L'image de service `durableworkflow/waterline` est obsolète et reçoit des correctifs de sécurité jusqu'au 2027-06-30 ; consultez le [guide de migration](/docs/waterline-migration/). |

Go, PHP, Python, Rust et TypeScript sont les cinq langages des SDK officiels
stables en mode service. Ils partagent des noms de type stables sous forme de chaînes, un même
modèle durable de commandes et d'historique, la version `2` du plan de contrôle,
la version majeure `1` du protocole worker et l'enveloppe publique des charges
utiles. Rust est un SDK de workflows : il exécute du code de workflow
déterministe, des activités et des services workers, au-delà des appels bruts
au protocole. Python associe l'écriture de workflows à des clients d'exploitation
des espaces de noms, planifications, workers, files, historiques, réparations et autres opérations.

Le SDK Go a sa propre ligne de versions, à partir de `v1.0.0`. Il utilise les mêmes protocoles et le même format de charges
utiles : un worker Go échange donc entrées et résultats avec des workers PHP,
Python et Rust. Chaque ligne ci-dessous indique la prise en charge du SDK Go
et ses limites, et le [guide du SDK Go](/docs/polyglot/go/) documente son API.

Le SDK TypeScript a lui aussi sa propre ligne de versions. Ses workflows sont
des fonctions `async` rejouées, ses workers s'enregistrent avec le protocole
worker `1.20`, et il échange entrées et résultats avec des workers Go, PHP,
Python et Rust. Chaque ligne ci-dessous indique sa prise en charge et ses
limites, et le [guide du SDK TypeScript](/docs/polyglot/typescript/) documente
son API.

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

| Capacité | Contrat actuel et version minimale officielle | Preuves |
| --- | --- | --- |
| Workflows | Les workers distants Go, PHP, Python, Rust et TypeScript exécutent des workflows déterministes. Le code de workflow PHP, Python et Rust lit son identifiant de workflow et son identifiant d'exécution, une horloge sûre à la relecture et un journaliseur qui tient compte de la relecture. Le code de workflow Go dispose d'une horloge et d'un journaliseur sûrs à la relecture, mais pas de l'identifiant de workflow ni de l'identifiant d'exécution. Le code de workflow TypeScript ne dispose d'aucun des trois. | [SDK Go](/docs/polyglot/go/#workflows), [SDK PHP](/docs/polyglot/php/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/), [SDK TypeScript](/docs/polyglot/typescript/) |
| Activités et services | Les cinq SDK en mode service permettent d'écrire des activités. Les workflows et activités Go, Rust et TypeScript s'exécutent dans des services workers officiels. Python et PHP exposent aussi des clients officiels de contrôle et de service. | [Options d'activité selon les SDK](/docs/polyglot/activity-options/), [Activités du SDK Go](/docs/polyglot/go/#activities), [SDK PHP](/docs/polyglot/php/), [Activités du SDK TypeScript](/docs/polyglot/typescript/#activities), [Exécution externe](/docs/polyglot/external-execution/) |
| Appels de service entre espaces de noms | Les SDK Go (1.15.0 et versions ultérieures), PHP et Python créent des opérations de service durables enregistrées, avec attente de fin ou seulement d'admission et résultats enregistrés. L'espace de noms cible en PHP mode service utilise actuellement l'option de tableau `namespace`. La création d'appels Rust reste indisponible jusqu'à [sdk-rust #86](https://github.com/durable-workflow/sdk-rust/issues/86). Le SDK TypeScript ne crée pas d'appels de service. | [Catalogue partagé et prise en charge des SDK](/docs/polyglot/service-operations/), [Opérations de service du SDK Go](/docs/polyglot/go/#service-operations) |
| Signaux | Les interfaces de workflow Go, PHP, Python, Rust et TypeScript offrent une mutation durable asynchrone à leurs versions minimales actuelles. Les clients Go envoient des signaux, avec clés de requête et nouvelles tentatives préparées, ainsi que des signal-with-start ; les workflows Go attendent des signaux et envoient des signaux à d'autres workflows. Les clients TypeScript envoient des signaux et des signal-with-start ; les workflows TypeScript attendent et traitent des signaux, mais n'envoient pas de signaux à d'autres workflows. | [Signaux](/docs/features/signals/), [Signaux du SDK Go](/docs/polyglot/go/#signals), [Signaux du SDK TypeScript](/docs/polyglot/typescript/#signals), [Signaux de workflow](/docs/polyglot/workflow-signals/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Flux de messages | Le Server auto-hébergé conserve, pour chaque instance de workflow, des flux de messages entrants ordonnés et dédupliqués, avec un curseur détenu par le Server que continue-as-new transmet à l'exécution suivante. Les workflows PHP (`WorkflowContext::messageStream()`), Python (`ctx.message_stream()`) et Rust (`ctx.message_stream()`) reçoivent les messages par lots, et leurs clients les ajoutent. Les SDK Go et TypeScript ne fournissent pas de flux de messages. | [Flux de messages](/docs/features/message-streams/) |
| Requêtes de lecture | Les requêtes de relecture en lecture seule sont prises en charge. Go, PHP, Python, Rust et TypeScript exposent des gestionnaires et clients de requête. Les tâches de requête relues en Rust exigent le protocole worker `1.8` ou ultérieur, et les requêtes Go exigent Native Server 3.30.0 ou ultérieur. | [Requêtes de lecture](/docs/features/queries/), [Requêtes du SDK Go](/docs/polyglot/go/#queries), [Requêtes du SDK TypeScript](/docs/polyglot/typescript/#queries), [SDK PHP](/docs/polyglot/php/), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Mises à jour | Go, PHP, Python, Rust et TypeScript exposent des clients et gestionnaires workers de mise à jour. `worker.RegisterUpdateValidator` en Go, les validateurs déclarés en Python et `updateValidators` en TypeScript valident synchroniquement avant acceptation quand la découverte Server annonce ce contrat exact : l'acceptation suit l'approbation, tandis que rejet, perte de worker, dépassement de délai et achèvement bloqué par clôture de bail échouent explicitement. Le SDK PHP 3.32.0 et versions ultérieures (`#[UpdateValidator]`) et le SDK Rust 4.25.0 et versions ultérieures (`Worker::register_update_validator`) permettent aussi d'écrire des validateurs. Les gestionnaires de mise à jour TypeScript doivent aboutir sans attendre d'appel durable. | [Mises à jour](/docs/features/updates/), [Mises à jour du SDK Go](/docs/polyglot/go/#updates), [Mises à jour du SDK TypeScript](/docs/polyglot/typescript/#updates), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/#workflow-updates) |
| Temporisateurs | Les temporisateurs durables du runtime de service sont relus en Go, PHP, Python, Rust et TypeScript. Les temporisateurs Go et TypeScript acceptent des secondes entières. Les cinq ouvrent des attentes de condition durables avec un délai facultatif. | [Temporisateurs](/docs/features/timers/), [Attentes de condition](/docs/features/condition-waits/), [Workflows du SDK Go](/docs/polyglot/go/#workflows), [Durées du SDK PHP](/docs/polyglot/php/#durations), [SDK Rust](/docs/polyglot/rust/), [Temporisateurs du SDK TypeScript](/docs/polyglot/typescript/#timers) |
| Nouvelles tentatives | La politique durable de nouvelles tentatives d'activité est enregistrée avec la commande. Go, PHP, Python, Rust et TypeScript exposent ces options à leurs versions minimales actuelles. | [Options d'activité selon les SDK](/docs/polyglot/activity-options/), [Activités du SDK Go](/docs/polyglot/go/#activities), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Délais | Les runtimes en mode service du Server auto-hébergé appliquent les familles de délais des activités et des workflows. Les cinq SDK définissent les délais d'activité. PHP, Python, Rust et TypeScript définissent aussi au démarrage les délais d'exécution du workflow et de l'exécution courante ; les options de démarrage de Go n'ont ni l'un ni l'autre, mais une action de planification Go peut les définir. Les workers PHP, Python et Rust prennent en charge le nettoyage déclenché par l'échéance d'un délai, mais aucun client SDK ne définit `timeout_cleanup_seconds`. | [Délais](/docs/features/timeouts/), [Options d'activité selon les SDK](/docs/polyglot/activity-options/), [Activités du SDK Go](/docs/polyglot/go/#activities), [SDK Rust](/docs/polyglot/rust/) |
| Continuer dans une nouvelle exécution | Go, PHP, Python, Rust et TypeScript font continuer une exécution dans une nouvelle exécution avec un historique vierge. PHP, Python, Rust et TypeScript peuvent changer le type de workflow et la file de tâches ; Go continue le même type sur la même file. PHP, Python et Rust peuvent faire passer la chaîne au build promu. Seul Rust expose au code de workflow le budget d'historique du Server. | [Continuer dans une nouvelle exécution](/docs/features/continue-as-new/), [Déploiement par build ID](/docs/polyglot/worker-build-id-rollout/#move-a-chain-at-its-next-continuation) |
| Workflows enfants | Go, PHP, Python, Rust et TypeScript lancent et attendent des enfants durables. Leur identité de type interlangage est une chaîne stable et leurs charges utiles utilisent l'enveloppe partagée. Go lance un enfant sur la file du parent avec un identifiant attribué par le Server et définit ses politiques d'annulation et de fermeture du parent. | [Annulation du SDK Go](/docs/polyglot/go/#cancellation), [Workflows enfants du SDK TypeScript](/docs/polyglot/typescript/#child-workflows), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Composition parallèle déterministe | PHP `all()`/`parallel()`, les listes imbriquées avec yield de Python et Rust `WorkflowContext::parallel()`/`join()` planifient des groupes d'activités, d'enfants, de temporisateurs, mixtes et imbriqués via des commandes ordinaires. Les trois publient les métadonnées partagées d'identité et de chemin de groupe et restaurent les résultats dans l'ordre des entrées imbriquées. Go 1.11.0 `workflow.Parallel` et `workflow.All` regroupent des activités, des workflows enfants et des temporisateurs, mixtes et imbriqués, et renvoient les résultats dans l'ordre des entrées. Les attentes de condition ne se regroupent qu'entre elles. Les groupes d'activités ou de temporisateurs acceptent les mises à jour et la remise des annulations ; les groupes avec un enfant n'acceptent que les mises à jour ; les groupes d'attentes de condition n'acceptent ni l'une ni l'autre. TypeScript `ctx.all()` et `ctx.allSettled()` regroupent des activités, des workflows enfants, des temporisateurs et des attentes de condition dans l'ordre des membres ; chaque membre effectue exactement un appel durable, et le SDK refuse `Promise.all()` sur des appels durables. | [SDK Go](/docs/polyglot/go/#parallel-groups), [SDK TypeScript](/docs/polyglot/typescript/#parallel-groups), [SDK Python](/docs/polyglot/python/#fan-out), [SDK Rust](/docs/polyglot/rust/#deterministic-parallel-groups) |
| <span id="durable-first-completion-selection-capability">Sélection durable du premier achèvement</span> | Les SDK de service PHP, Python et Rust lancent des membres indépendants : activité, workflow enfant, temporisateur, attente d'entrée externe et groupe imbriqué. Un gagnant est persisté avec une identité de membre stable. Les autres continuent et conservent leurs moyens d'attente et d'annulation. La prise en charge Go est partielle : `workflow.Select` met en concurrence deux futures : une activité et un temporisateur (Native Server 3.49.0 ou ultérieur), un workflow enfant et un signal, ou deux signaux (Go 1.11.0), un workflow enfant ou un groupe d'enfants avec une condition, ou un groupe d'enfants avec un signal (Go 1.12.0), ainsi qu'un workflow enfant ou un groupe d'enfants avec un temporisateur, ou un temporisateur avec une condition (Go 1.17.0, Native Server 3.67.0 ou ultérieur), dans un ordre ou dans l'autre. `CancelLosers` annule une activité ou un temporisateur perdant, et seule une sélection activité et temporisateur accepte la remise des annulations. TypeScript `ctx.race()` et `ctx.any()` choisissent entre deux membres parmi les paires que le Server liste dans `selection_member_pairs`, et `cancelLosers()` annule une activité ou un temporisateur perdant. | [SDK Go](/docs/polyglot/go/#selection), [SDK TypeScript](/docs/polyglot/typescript/#parallel-groups), [SDK PHP](/docs/polyglot/php/#first-completion-selection), [SDK Python](/docs/polyglot/python/#first-completion-selection), [SDK Rust](/docs/polyglot/rust/#durable-first-completion-selection) |
| Compensation saga | Go `workflow.Saga`, les assistants Saga de PHP, Python `WorkflowContext.saga()` et Rust `WorkflowContext::saga()` enregistrent des compensations durables après la réussite de l'action et les exécutent par défaut séquentiellement dans l'ordre inverse. Go, Python et Rust s'arrêtent au premier échec de compensation et conservent les échecs initial et de compensation. Go et PHP offrent aussi une politique facultative de poursuite malgré les erreurs, et PHP une politique facultative parallèle. TypeScript n'a pas d'assistant saga. | [SDK Go](/docs/polyglot/go/#saga-compensation), [SDK Python](/docs/polyglot/python/#saga-compensation), [SDK Rust](/docs/polyglot/rust/#saga-compensation) |
| Annulation | Les SDK en mode service Go, PHP, Python, Rust et TypeScript prennent en charge les demandes d'annulation coopérative avec une identité racine unique, une échéance immuable et un nettoyage borné sur les workers explicitement activés. L'annulation terminale immédiate reste disponible avec protection de l'exécution sélectionnée et résultats typés dans les clients PHP, Python, Rust et TypeScript et dans la CLI ; le client Go demande l'annulation et arrête de force, mais n'offre pas d'annulation immédiate. Les workers Go nécessitent Native Server 3.42.0 ou ultérieur, et les groupes d'attentes de condition Go ne reçoivent pas l'annulation. Les workers TypeScript déclarent l'annulation coopérative sans activation, et ses portées d'annulation exigent la capacité Server `cancellation_scopes`. | [Annulation en mode service](/docs/polyglot/cancellation/), [SDK Go](/docs/polyglot/go/#cancellation), [SDK TypeScript](/docs/polyglot/typescript/#cancellation), [SDK Rust](/docs/polyglot/rust/) |
| Terminaison | La terminaison clôt immédiatement une exécution avec un résultat terminal distinct ; elle est exposée par les runtimes Server auto-hébergés, la CLI et les interfaces de contrôle Go, PHP, Python, Rust et TypeScript. | [API Server](/docs/polyglot/server-api-reference/), [Référence CLI](/docs/polyglot/cli-reference/), [SDK Go](/docs/polyglot/go/#cancellation) |
| Effets de bord | Go, PHP, Python, Rust et TypeScript enregistrent une valeur non déterministe dans l'historique et renvoient la valeur enregistrée à la relecture. Un callback peut s'exécuter de nouveau si sa tâche de workflow échoue avant que le Server ne l'enregistre. Go enregistre aussi des entiers aléatoires et des UUID, et Rust des UUID. | [Effets de bord](/docs/features/side-effects/), [Workflows du SDK Go](/docs/polyglot/go/#workflows), [SDK TypeScript](/docs/polyglot/typescript/#versioning), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Workflow Streams | Go (depuis la version 1.11.0), PHP, Python et Rust exposent des opérations typées de liste, description, abonnement/reprise par décalage, ajout, fermeture et erreur sur les flux de sortie appartenant au Server et limités à l'exécution. Les quatre produisent des émissions sûres à la relecture à partir d'une identité de commande durable ; les émissions Go exigent Native Server 3.62.0 ou ultérieur. Python résout les charges utiles externes via son pilote de stockage configuré. Go, PHP et Rust conservent les références opaques. Le SDK TypeScript n'expose pas les Workflow Streams. | [Workflow Streams](/docs/polyglot/workflow-streams/), [matrice SDK exacte](/workflow-stream-capabilities.json), [scénarios du runtime](/platform-conformance/workflow-stream-runtime-scenarios.json) |
| Marqueurs de version | Go, PHP, Python, Rust et TypeScript exposent des marqueurs durables pour faire évoluer le code de manière compatible. Go utilise `workflow.Patched` et `workflow.DeprecatePatch` et n'a pas d'appel de version par plage. PHP, Python et Rust exposent `patched`, `getVersion` et `deprecatePatch`. TypeScript utilise `ctx.patched()` et `ctx.getVersion()` et n'a pas de `deprecatePatch`. Les workers Go, PHP, Python et Rust déclarent les correctifs échelonnés ; TypeScript ne le fait pas. Les clients Go et PHP, la CLI et l'API du Server lisent l'usage des versions. | [Gestion des versions](/docs/features/versioning/), [Patchs déployés par étapes](/docs/polyglot/staged-patches/), [Déploiement par build ID](/docs/polyglot/worker-build-id-rollout/), [Workflows du SDK Go](/docs/polyglot/go/#workflows), [SDK TypeScript](/docs/polyglot/typescript/#versioning), [SDK Python](/docs/polyglot/python/), [SDK Rust](/docs/polyglot/rust/) |
| Relecture déterministe | Les workers Go, PHP, Python, Rust et TypeScript reconstruisent les décisions à partir de l'historique durable et signalent le non-déterminisme avec un type précis au lieu de réexécuter le travail externe. Go relit aussi hors ligne des historiques exportés avec le comparateur de commandes du worker, et TypeScript avec `replay()` de `@durable-workflow/sdk/testing`. | [Protocole worker](/docs/polyglot/worker-protocol/), [Conformité de la plateforme](/docs/platform-conformance/), [Relecture du SDK Go](/docs/polyglot/go/#replay), [Relecture du SDK TypeScript](/docs/polyglot/typescript/#replay), [SDK Rust](/docs/polyglot/rust/) |
| Planifications | Les runtimes Server auto-hébergés détiennent les planifications durables. Go (depuis 1.10.0), PHP, Python, TypeScript et la CLI exposent les opérations de planification. TypeScript ne lit pas l'historique d'audit des planifications. Rust ne revendique pas d'API de gestion des planifications. Native Server refuse les attributs de recherche de planification. Le code de workflow Go, PHP, Python et Rust lit l'origine de planification ; TypeScript ne le fait pas. | [Planifications](/docs/features/schedules/), [Référence CLI](/docs/polyglot/cli-reference/), [SDK Go](/docs/polyglot/go/#schedules), [SDK Python](/docs/polyglot/python/#schedules) |
| Espaces de noms | Les runtimes en mode service sont limités par espace de noms. Les clients PHP/Python et la CLI les gèrent si le runtime choisi expose cette opération. Les workers et clients Go, Rust et TypeScript ciblent un espace de noms, sans revendiquer son administration à la version minimale actuelle. | [Espace de noms, authentification et workers](/docs/polyglot/namespace-auth-workers/), [API Server](/docs/polyglot/server-api-reference/) |
| Attributs de recherche | Les runtimes Server auto-hébergés indexent des attributs de recherche typés. PHP et Python les enregistrent, les définissent au démarrage et depuis le code de workflow, et filtrent les listes de workflows selon leur valeur. Rust les définit depuis le code de workflow, mais pas au démarrage, et filtre les listes. Le SDK Go filtre les listes de workflows avec une requête de visibilité, mais ne définit pas d'attributs de recherche. TypeScript les définit au démarrage et depuis le code de workflow avec `ctx.upsertSearchAttributes()`, mais ne liste pas les workflows. La CLI et les API opérateur offrent l'enregistrement et le filtrage. | [Attributs de recherche](/docs/features/search-attributes/), [Langage de requête de visibilité](/docs/polyglot/visibility-query-language/), [SDK Python](/docs/polyglot/python/#search-attributes) |
| Mémo | Les runtimes Server auto-hébergés stockent un mémo non indexé sur chaque exécution, fusionné par les upserts et hérité par continue-as-new et par les workflows enfants. PHP, Python et TypeScript le définissent au démarrage et depuis le code de workflow. Rust le définit depuis le code de workflow, mais pas au démarrage. Le SDK Go ne définit un mémo que sur les exécutions qu'une planification démarre, et ne lit pas les mémos. | [Mémo](/docs/features/memo/) |
| Compatibilité des workers | Les SDK enregistrent runtime, version SDK, identifiant de build, types pris en charge, version de protocole et capacité. Le serveur publie les versions acceptées et les faits de routage. Le SDK Go enregistre son runtime, sa version SDK, un identifiant de build facultatif, ses types pris en charge, les empreintes de définition de workflow, la version de protocole et la capacité en slots. Le SDK TypeScript enregistre le runtime `typescript`, sa version SDK, un identifiant de build facultatif, ses types pris en charge avec leurs signaux, requêtes et mises à jour déclarés, et sa version de protocole. | [Compatibilité](/docs/compatibility/), [Compatibilité et routage des workers](/docs/polyglot/worker-compatibility-routing/) |
| Activités locales | Disponibles dans le SDK Go 1.10.0 et le SDK Rust 3.1.0 avec activation explicite du worker, et dans les SDK de service PHP et Python. Le SDK Go 1.13.0 les exécute aussi dans les portées d’annulation et les groupes parallèles. Le SDK TypeScript les exécute sans activation, hors des portées d’annulation et des combinateurs. | [Matrice en mode service](/docs/polyglot/portable-worker-affinity/) |
| Sessions workers | Disponibles dans le SDK Go 1.14.0 et le SDK Rust 3.2.0 avec activation explicite du worker, et dans les SDK de service PHP et Python. Le SDK TypeScript déclare les sessions workers non prises en charge. | [Matrice en mode service](/docs/polyglot/portable-worker-affinity/), [SDK Python](/docs/polyglot/python/#worker-sessions) |
| Exécution avec affinité | Disponible dans le SDK de service PHP. Go (depuis 1.13.0), Python et Rust fournissent aussi des caches d'historique bornés facultatifs, activés explicitement sur le worker. TypeScript garde les exécutions actives dans un cache borné local au processus, mais déclare l'exécution avec affinité non prise en charge : chaque tâche transporte donc l'historique complet. Chaque worker doit conserver un comportement correct de relecture à froid. | [Matrice en mode service](/docs/polyglot/portable-worker-affinity/) |
| Interopérabilité des codecs | Go, PHP, Python, Rust et TypeScript utilisent l'enveloppe publique `codec` + `blob` et un même schéma Avro Value récursif fixe. Les branches nommées préservent les distinctions entier/double, texte/octets, booléen/entier et liste/table de correspondance. Le codec Go est écrit à la main et vérifié avec les vecteurs de référence partagés. Le codec TypeScript n'a aucune dépendance et réussit les fixtures de conformité partagées des charges utiles. | [Protocole Avro Value](/docs/polyglot/avro-value-protocol/), [Protocole worker](/docs/polyglot/worker-protocol/), [Paquets du SDK Go](/docs/polyglot/go/#packages), [SDK Rust](/docs/polyglot/rust/) |
| Diagnostics | Le Server, la CLI, les clients SDK et Waterline exposent l'historique des exécutions, l'état des tâches et des workers ainsi que les échecs typés. Le client Go liste les workflows et les exécutions d'un workflow, décrit une exécution et lit son résultat, mais ne lit pas les pages d'historique. Le client TypeScript décrit une exécution et lit son résultat et son historique, mais ne liste pas les workflows. | [Supervision](/docs/monitoring/), [Référence CLI](/docs/polyglot/cli-reference/), [API opérateur Waterline](/docs/waterline-operator-api/) |
| Outils pour agents | Découvrir -> Modifier -> Exécuter -> Diagnostiquer -> Réparer est accessible via les manifestes publics, schémas, opérations HTTP, JSON CLI, clients SDK, historiques et diagnostics typés et mutations sûres. Le client Go couvre les opérations de démarrage, liste, description, message, annulation et terminaison, pas la découverte ni la réparation. | [Contrat des outils pour agents](/docs/agent-tooling-contract/), [Boucle opératoire des agents](/docs/agent-operating-loop/) |

## Frontière d'interopérabilité des charges utiles {#payload-interoperability-boundary}

Les appels interlangages de workflow et d'activité ne transmettent ni objets PHP
sérialisés, ni pickles Python, ni types d'implémentation Rust. Ils transmettent
des noms de type enregistrés sous forme de chaînes et une enveloppe publique.
Avec `avro`, les SDK PHP, Python et Rust utilisent l'implémentation officielle
du langage, le SDK Go utilise son propre codec vérifié avec les vecteurs de
référence partagés, le SDK TypeScript utilise son propre codec sans dépendance
vérifié avec les fixtures partagées des charges utiles, et les cinq utilisent le même schéma Value fixe. Tables de correspondance, listes, chaînes,
octets, entiers, doubles, booléens et valeurs nulles décodés gardent leur type
primitif. Une classe propre à un langage n'est reconstruite que dans son SDK.

Ce contrat couvre les entrées et résultats de workflow, enfants, entrées et
résultats d'activité, signaux, requêtes de lecture, mises à jour et exécution
externe. Les déploiements doivent toujours vérifier les codecs annoncés par
`GET /api/cluster/info` avant d'admettre un worker.

## Frontière de publication et de maturité {#release-and-maturity-boundary}

Les contrats de plateforme indexés ici constituent l'interface stable du produit.
Utilisez l'[évaluateur pour agents IA](/docs/ai-agent-workflow-engine/) pour
décider rapidement si le produit convient.
