---
title: Workers Avro JSON et workers stricts JSON uniquement
sidebar_label: Workers Avro JSON
description: Exécuter un worker léger qui lit et écrit de l'Avro JSON au lieu d'Avro binaire, et un worker strict qui ne reçoit jamais de binaire.
tags:
  - worker-protocol
  - external-workers
  - polyglot
keywords:
  - worker Avro JSON
  - worker JSON uniquement
  - worker strict
  - worker sans bibliothèque Avro
---

# Workers Avro JSON et workers stricts JSON uniquement {#avro-json-and-strict-json-only-workers}

Chaque charge utile de Durable Workflow est une valeur du
[schéma Avro Value](/docs/polyglot/avro-value-protocol/) fixe. Les SDK
officiels l'envoient et la reçoivent en Avro binaire,
`{"codec":"avro","blob":"…"}`, sauf s'ils
[optent pour l'Avro JSON](#first-party-sdks). Un worker léger, par exemple un script dans un
langage sans bibliothèque Avro, peut utiliser à la place les mêmes valeurs
écrites en Avro JSON :

```json
{"codec": "avro-json", "value": {"value": {"durable_workflow.protocol.StringValue": {"string": "Ada"}}}}
```

Native Server 3.55.0 et les versions ultérieures servent deux sortes de workers
de ce type :

- Un **worker volontaire** demande de l'Avro JSON et écrit de l'Avro JSON. Le
  Server envoie du binaire chaque fois qu'une réponse ne peut pas être
  convertie : ce worker doit donc toujours savoir décoder l'Avro binaire.
- Un **worker strict** ne reçoit jamais d'Avro binaire. Le Server lui envoie de
  l'Avro JSON, ou ne lui envoie rien et laisse la tâche à un worker qui lit le
  binaire. Un worker strict n'a besoin d'aucune bibliothèque Avro.

Le stockage, l'historique, les exports et la relecture restent binaires dans
les deux cas. Le Server convertit à la frontière HTTP et stocke les mêmes octets
que ceux qu'un SDK aurait écrits, avec chaque map dans l'ordre où son writer l'a
envoyée. Voir [Ordre des maps](#map-order).

## Générer un script avec `dw scaffold` {#dw-scaffold}

Le moyen le plus rapide d'obtenir un worker strict est de laisser `dw` 2.39.0 ou
une version ultérieure l'écrire, en bash ou en Python avec la seule bibliothèque
standard :

```bash
dw scaffold worker --lang=python --kind=activity --type=greet --queue=demo
dw scaffold worker --lang=bash --kind=workflow --type=greeting --queue=demo
dw scaffold client --lang=python --type=greeting --queue=demo
```

Vous modifiez une seule fonction, `handle()`. Le reste du script suit les règles
de cette page : il s'inscrit comme worker strict, vérifie la confirmation à
chaque inscription, renouvelle son bail pendant qu'une activité s'exécute et
attend plus longtemps chaque fois qu'il doit se réinscrire. Les scripts exigent
Native Server 3.74.0 ou une version ultérieure, avec les paramètres ci-dessous
activés, comme ils le sont dans `dw server:start-dev`. Un script nomme tout
paramètre désactivé. Voir
[Workers et clients sans SDK](/docs/polyglot/cli-reference/#scaffold) pour
toutes les options.

Poursuivez la lecture pour écrire un worker dans un autre langage, ou pour
comprendre pourquoi les scripts procèdent ainsi.

## Commutateurs et capacités {#switches-and-capabilities}

Chaque commutateur est un paramètre de démarrage de Native. Chacun est
désactivé par défaut et accepte `true`, `false`, `1` ou `0`. Toute autre valeur
empêche le démarrage, tout comme un commutateur activé sans les commutateurs
dont il dépend.

| Paramètre | Depuis | Ce qu'il active | Requiert |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` | 3.43.0 | Les `task.arguments` d'activité en Avro JSON lors d'une interrogation d'activité provisoire. | — |
| `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED` | 3.55.0 | L'Avro JSON dans les écritures d'un worker d'activité : le `result` de finalisation, le `failure.details` de l'échec et les `details` du heartbeat. | — |
| `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED` | 3.55.0 | Les workers d'activité stricts. | Les deux commutateurs d'activité ci-dessus |
| `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` | 3.55.0 | L'Avro JSON dans chaque charge utile écrite par un worker de workflow : commandes de finalisation et de point de contrôle des tâches de workflow, résultat et commandes de la continuation d'activité, et `result_envelope` des requêtes de lecture. | — |
| `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED` | 3.55.0 | Chaque charge utile d'une réponse de tâche de workflow en Avro JSON : interrogations, pages d'historique, tâches de requête de lecture et de validation de mise à jour, interrogations jointes et historique de continuation. | `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED` |
| `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED` | 3.55.0 | Les workers de workflow stricts. | Les deux commutateurs de workflow ci-dessus |

Un worker s'inscrit à ce mode avec des indicateurs simples dans le tableau
`capabilities` de `POST /api/worker/register` :

| Indicateur | Signification |
| --- | --- |
| `avro_json_activity_arguments_v2` | Envoyer les arguments d'activité en Avro JSON, avec chaque map dans l'ordre stocké. S'utilise avec `activity_delivery_release_v1`, le contrat de livraison provisoire. |
| `avro_json_workflow_task_responses_v2` | Envoyer les réponses des tâches de workflow en Avro JSON, avec chaque map dans l'ordre stocké. |
| `avro_json_activity_arguments_v1`, `avro_json_workflow_task_responses_v1` | Les mêmes projections, venant de Servers antérieurs à la version 2. |
| `avro_json_strict_v1` | Ne jamais envoyer d'Avro binaire à ce worker. |

Les écritures n'ont besoin d'aucun indicateur : avec un commutateur d'entrée
activé, le Server accepte une enveloppe `avro-json` dans ces membres de la part
de tout worker authentifié. Avec le commutateur activé et l'authentification
imposée, la découverte du cluster (`GET /api/cluster/info`) annonce
`avro_json_activity_worker_input_v1` et `avro_json_workflow_worker_input_v1`
sous `capabilities`, et les descripteurs `avro_json_activity_arguments` et
`avro_json_workflow_task_responses` sous `worker_protocol.server_capabilities`.
Un Server qui annonce la version 2 annonce aussi la version 1, et un worker ne
liste un indicateur de la version 2 que lorsque son descripteur est annoncé. Le
mode strict n'a aucun membre de découverte. Sa réponse d'inscription est la
seule sur laquelle un worker s'appuie.

### Entrée client {#client-input}

D'autres commutateurs admettent l'Avro JSON des clients qui envoient des
signaux, des mises à jour et des messages de flux. Ils sont indépendants des
commutateurs des workers et les uns des autres.

| Paramètre | Depuis | Route et membre | Membre de découverte |
| --- | --- | --- | --- |
| `DW_AVRO_JSON_SIGNAL_INPUT_ENABLED` | 3.53.0 | `input` sur `POST /api/workflows/{id}/signal/{name}` | `avro_json_signal_input_v1` |
| `DW_AVRO_JSON_SELECTED_RUN_SIGNAL_INPUT_ENABLED` | 3.54.0 | `input` sur `POST /api/workflows/{id}/runs/{runId}/signal/{name}` | `avro_json_selected_run_signal_input_v1` |
| `DW_AVRO_JSON_SIGNAL_WITH_START_INPUT_ENABLED` | 3.54.0 | `signal_input` sur `POST /api/workflows/{id}/signal-with-start/{name}`. Le `input` de démarrage reste binaire. | `avro_json_signal_with_start_input_v1` |
| `DW_AVRO_JSON_UPDATE_INPUT_ENABLED` | 3.56.0 | `input` sur `POST /api/workflows/{id}/update/{name}` et `POST /api/workflows/{id}/runs/{runId}/update/{name}` | `avro_json_update_input_v1` |
| `DW_AVRO_JSON_MESSAGE_STREAM_INPUT_ENABLED` | 3.56.0 | `input` sur `POST /api/workflows/{id}/message-streams/{stream}/messages` | `avro_json_message_stream_input_v1` |

Chaque membre de découverte apparaît sous `capabilities` uniquement tant que
son commutateur est activé et que l'authentification est imposée. Sans lui,
envoyez de l'Avro binaire sur cette route. L'appelant doit s'authentifier comme
operator ou admin. Le pilote d'authentification `none` reçoit
`403 avro_json_requires_identity`.

- **Clés.** Les signaux et les mises à jour exigent un `request_id`. Un
  message de flux est identifié par son `message_id`.
- **Refus.** Une entrée mal formée, avec des noms en double ou des membres
  répétés, est refusée avec `422` avant toute écriture.
- **Nouvelles tentatives.** Les signaux et les mises à jour comparent des
  valeurs typées : une nouvelle tentative dans l'un ou l'autre encodage, dans
  n'importe quel ordre de map, renvoie le reçu d'origine. Un message de flux
  compare les octets stockés : l'Avro JSON et le binaire avec le même ordre de
  map forment le même message, mais la même map dans un autre ordre sous le même
  `message_id` donne `409 message_identity_conflict`, dans l'un ou l'autre
  encodage.
- **Signal-with-start.** La clé couvre le nom du signal, les arguments typés
  du signal et le type de workflow, jamais l'entrée de démarrage. Une nouvelle
  tentative avec une autre entrée de démarrage renvoie les reçus d'origine, et
  l'exécution conserve sa première entrée. Utilisez un nouveau `request_id`
  pour un démarrage différent.

## Ordre des maps {#map-order}

L'ordre stocké d'une map est l'ordre dans lequel son writer l'a envoyée, dans
l'un ou l'autre encodage. Un blob binaire est stocké tel qu'il a été envoyé.
L'Avro JSON est stocké avec les entrées de chaque map dans l'ordre des membres
de l'objet JSON, à toute profondeur. Chaque réponse Avro JSON écrit les membres
de chaque map dans l'ordre des entrées du binaire stocké.

Ainsi, un workflow qui enregistre un effet de bord ou un résultat d'activité
locale `{"b": 1, "a": 2}` lit `b` en premier à chaque relecture, par un worker
binaire comme par un worker Avro JSON. Une exécution peut passer de l'un à
l'autre, dans une flotte mixte ou après un retour arrière, et ses maps gardent
un seul ordre.

- **Lecture.** Gardez les membres dans l'ordre reçu. Le module `json` de Python
  et `json_decode` de PHP le font. Un worker qui reconvertit l'Avro JSON en
  binaire écrit les membres dans cet ordre et retrouve les octets stockés.
- **Écriture.** Envoyez les membres dans l'ordre de votre map. Ne les triez
  pas.
- **Version 2.** Les descripteurs `avro_json_workflow_task_responses_v2` et
  `avro_json_activity_arguments_v2` sont la promesse du Server pour cet ordre,
  dans les deux sens. Inscrivez les indicateurs de la version 2 lorsqu'ils sont
  annoncés. Les Servers jusqu'à Native 3.56.0 écrivaient l'entrée Avro JSON dans
  l'ordre des clés UTF-8 ; sur ces Servers, un worker dont les maps gardent
  l'ordre d'insertion doit donc écrire en binaire les valeurs qu'il relit en
  mémoire, comme les résultats d'effets de bord et d'activités locales.
- **JSON simple.** L'ordre vaut pour les enveloppes de charge utile. L'`output`
  en JSON simple de `GET /api/workflows/{id}` présente les clés d'une map
  triées.
- **Nouvelles tentatives.** Une nouvelle tentative doit envoyer ses maps dans
  l'ordre de la première requête : les messages de flux et les complétions de
  tâches de workflow comparent les octets stockés.

## Trois conditions {#three-gates}

Un worker ne reçoit de l'Avro JSON, ou n'est traité comme strict, que si les
trois conditions sont réunies :

1. **Le commutateur du Server** de cette surface est activé.
2. **Le worker s'authentifie** avec un identifiant worker, operator ou admin.
   Avec le pilote d'authentification `none`, rien n'est converti et une
   inscription stricte est refusée.
3. **La ligne d'inscription stocke l'indicateur** pour l'incarnation courante,
   et la requête porte le `registration_token` de cette inscription dans son
   corps JSON. Une requête sans le jeton reçoit une réponse binaire, et
   l'interrogation d'un worker strict sans ce jeton est refusée.

Rien d'autre ne crée cette autorité : ni en-tête de requête, ni résultat de
découverte, ni reçu d'interrogation enregistré, ni condensé des capacités.

## Inscrire un worker strict {#registering-a-strict-worker}

Les indicateurs nécessaires à une inscription stricte dépendent de ce qu'elle
exécute :

| L'inscription liste | Indicateurs |
| --- | --- |
| Des types d'activité uniquement | `avro_json_strict_v1`, `avro_json_activity_arguments_v2` (ou `_v1`), `activity_delivery_release_v1` |
| Des types de workflow uniquement | `avro_json_strict_v1`, `avro_json_workflow_task_responses_v2` (ou `_v1`) |
| Les deux | Les quatre, et les deux commutateurs stricts activés |

Un Server antérieur à la version 2 refuse avec `missing_capability` une
inscription stricte qui ne liste que les indicateurs de la version 2, de sorte
que le worker n'interroge jamais un Server susceptible de trier ses maps.

Une inscription stricte n'est acceptée que si le Server peut tenir sa promesse
sur chaque route qu'utilise ce type de worker. Sinon, le Server répond `409`
avec `reason: "avro_json_strict_unavailable"`, n'écrit aucune inscription et
nomme la condition dans `detail` :

| `detail` | Condition |
| --- | --- |
| `strict_switch_off` | Le commutateur strict dont l'inscription a besoin est désactivé. |
| `identity_required` | Le pilote d'authentification `none` est utilisé. |
| `workflow_phase_reserved` | L'inscription liste des types de workflow et seul le commutateur strict d'activité est activé. |
| `missing_capability` | Il manque un indicateur du tableau ci-dessus. |
| `task_delivery_offers_unsupported` | Les indicateurs incluent `task_delivery_offers`. Les offres livrent du binaire. |
| `worker_sessions_unsupported` | Le manifeste de capacités déclare `worker_sessions` pris en charge. La livraison par session n'a pas de forme Avro JSON. |

Une réponse d'inscription acceptée porte la confirmation stricte. Avec le seul
commutateur strict d'activité activé, elle est la suivante :

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 1, "phase": "activity"}}
```

Avec le commutateur strict de workflow activé, c'est la version 2. `phase` vaut
`workflow` si l'inscription liste des types de workflow, sinon `activity`, et
`phases` liste chaque phase que sert ce Server :

```json
{"avro_json_strict": {"capability": "avro_json_strict_v1", "version": 2, "phase": "workflow", "phases": ["activity", "workflow"]}}
```

**N'interrogez pas si la réponse ne porte pas cette confirmation**, avec
`capability` égal à `avro_json_strict_v1`. Vérifiez-la à chaque inscription, y
compris une réinscription après un redémarrage du Server ou un déploiement
progressif. La liste `capabilities` de la réponse n'est pas une confirmation :
chaque Server renvoie les indicateurs qu'il a stockés, y compris un Server plus
ancien qui ignore tout du mode strict et enverrait du binaire. Un Server plus
ancien n'envoie aucun membre `avro_json_strict` : un worker qui suit cette
règle s'arrête donc avant qu'une charge utile binaire puisse arriver.

## Ce qu'un worker strict peut attendre {#what-a-strict-worker-can-expect}

**Jamais de binaire.** Chaque charge utile de chaque réponse est
`{"codec":"avro-json","value":…}`. Un worker devrait tout de même lire `codec`
sur chaque charge utile. Si l'une d'elles est un jour binaire, par exemple
après un retour à une version antérieure, il ne doit pas la décoder. Testez
`codec`, et non la présence d'une clé `blob`, car une map de vos propres données
peut avoir une clé de ce nom. Le worker libère une livraison d'activité avec
`POST /api/worker/activity-tasks/{task_id}/release`, qui ne nécessite aucune
charge utile, et cesse d'interroger.

**Des refus, pas des échecs.** Une tâche que le worker strict ne peut pas lire
ne lui est pas livrée. Le Server remet la livraison dans la file sans consommer
de tentative, et la tâche reste en attente, prête pour tout worker capable de
lire le binaire sur la même file. Le mode strict ne fait jamais échouer, ne
réessaie jamais, ne fait jamais expirer et ne perd jamais le travail des
utilisateurs. Les échéances ordinaires d'une tâche s'appliquent toujours, comme
à une tâche qu'aucun worker n'interroge.

- Un refus **transitoire** (contention sur le codec, lecture d'autorité qui
  expire, inscription remplacée pendant l'encodage) laisse la tâche sans
  marque. Une interrogation ultérieure peut la livrer.
- Un refus **déterministe** marque la tâche comme inéligible au mode strict,
  avec une raison. Les interrogations strictes suivantes l'ignorent avant la
  prise en charge : elle n'est donc plus proposée à un worker strict. Une
  marque de budget enregistre les limites par rapport auxquelles elle a été
  mesurée. Après qu'un opérateur les a relevées, la tâche est de nouveau
  proposée aux workers stricts, et elle est marquée à nouveau si elle ne tient
  toujours pas.

**Interrogations maintenues.** Une interrogation refusée ne répond pas tout de
suite. Elle tente de nouveau une prise en charge, en ignorant les tâches
marquées, jusqu'à livrer une tâche ou jusqu'à la fin de sa propre attente
(`timeout_seconds`, ou la valeur par défaut du Server). Après un refus
transitoire, elle attend brièvement avant de tenter une nouvelle prise en
charge. Une réponse vide est une interrogation vide ordinaire, jamais un
signal pour interroger de nouveau immédiatement.

**Les tâches de workflow sont vérifiées à la prise en charge.** Avant qu'un
worker de workflow strict prenne le bail d'une tâche de workflow, le Server lit
tout l'historique de l'exécution et vérifie que chaque charge utile se
convertit dans les limites. Un worker strict ne détient donc jamais un bail
dont il ne pourrait pas lire une page d'historique ultérieure. Les tâches de
requête de lecture et de validation de mise à jour sont vérifiées de la même
façon, avec leurs propres arguments. Une tâche qu'il ne peut pas lire est
ignorée sans marque : un worker capable de lire le binaire y répond, ou elle se
termine à sa propre échéance.

**Marques visibles.** Une tâche inéligible au mode strict apparaît à trois
endroits :

- **Description.** L'entrée d'une activité dans
  `GET /api/workflows/{id}/runs/{runId}/activities` porte
  `"avro_json_strict": {"eligible": false, "reason": "…"}`. La tâche de
  workflow prête d'une exécution apparaît dans `GET /api/workflows/{id}/runs/{runId}` sous la forme
  `"avro_json_strict": {"workflow_task": {"eligible": false, "reason": "…", "task_id": "…"}}`.
- **Diagnostics de file de tâches.** `GET /api/task-queues/{name}` porte
  `avro_json_strict` avec `ineligible_ready_activity_tasks`,
  `ineligible_ready_workflow_tasks` et un compte par raison.
- **Métrique.** `GET /metrics` porte
  `dw_avro_json_strict_declines_total{reason}`, qui compte chaque refus,
  transitoire (`reason="transient"`) ou déterministe.

| `reason` | Cause | Ce qui relève la limite |
| --- | --- | --- |
| `arguments_not_inline` | Les arguments de la tâche sont une référence de charge utile externe ou une autre enveloppe qui n'est pas en ligne. | — |
| `arguments_not_value` | Les arguments ne sont pas une Value complète en ligne, par exemple une trame protégée. | — |
| `arguments_over_budget` | L'enveloppe binaire ou Avro JSON des arguments dépasse la limite des charges en ligne, ou la réponse dépasse `DW_MAX_PAYLOAD_BYTES`. | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` ou `DW_MAX_PAYLOAD_BYTES` |
| `response_over_budget` | La réponse tient dans `DW_MAX_PAYLOAD_BYTES`, mais pas dans l'espace qui reste après les en-têtes de condensé des capacités du worker. Pour une tâche de workflow, sa première page, réduite à un seul événement, ne tient toujours pas. | `DW_MAX_PAYLOAD_BYTES`, ou des en-têtes de condensé plus petits |
| `history_not_inline` | Une charge utile de l'historique de l'exécution est une référence externe ou une autre enveloppe qui n'est pas en ligne. | — |
| `history_not_value` | Une charge utile de l'historique n'est pas une Value complète en ligne, par exemple une trame protégée. | — |
| `history_over_budget` | Une charge utile de l'historique ou un événement d'historique dépasse la limite des charges en ligne ou le budget de page d'historique. | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` ou `DW_MAX_PAYLOAD_BYTES` |
| `transient` | Uniquement dans la métrique : un refus qu'une interrogation ultérieure ne répétera pas forcément. | — |

La différence entre les deux raisons de budget compte pour dimensionner les
limites. `arguments_over_budget` signifie que la charge utile elle-même est
trop grande en Avro JSON. `response_over_budget` signifie que la charge utile
tient, et que seule la réponse complète, avec les propres en-têtes de condensé
du worker, ne tient pas.

**Autres routes.**

- Les offres et les sessions de worker sont refusées à l'inscription. Une prise
  en charge pour une inscription stricte qui ne provient pas de sa propre
  interrogation stricte, comme une interrogation d'activité jointe à une
  finalisation, est refusée avec
  `409 avro_json_strict_route_unsupported`.
- Une page `…/history` d'un worker strict qui ne peut pas être envoyée en Avro
  JSON est refusée avec `503 avro_json_strict_unavailable`
  (`detail: "projection_unavailable"`). Réessayez la page.
- Une finalisation est validée en premier. Si l'interrogation de workflow qui
  lui est jointe ne peut pas être convertie, la tâche est remise dans la file
  et la réponse arrive sans `workflow_poll`. Interrogez comme d'habitude.
- Une continuation d'activité dont le worker strict ne peut pas lire la tâche
  de workflow reprise est refusée avec `reason: "avro_json_projection"`, et le
  résultat de l'activité est enregistré comme d'habitude. Un historique de
  continuation qui ne peut pas être converti répond `eligible: false` avec la
  même raison. L'admission d'une activité enregistre `ActivityStarted` : avant
  une continuation de version 2, un worker strict lit donc
  `history_through_sequence` et `history_last_event_id` dans l'historique de
  continuation.

Gardez au moins un worker capable de lire le binaire sur chaque file que
servent des workers stricts. Si une file n'a que des workers stricts, une tâche
marquée attend, de façon visible, jusqu'à ce qu'un worker capable de lire le
binaire interroge ou qu'un opérateur relève les limites.

## Déploiement et retour arrière {#rollout-and-rollback}

Déployez dans l'ordre des dépendances :

1. Mettez à niveau chaque nœud Server vers Native 3.55.0 ou une version
   ultérieure, avec tous les commutateurs désactivés.
2. Activez les commutateurs d'entrée, `DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED`
   et `DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED`. Un worker qui lit l'Avro
   JSON doit pouvoir en écrire.
3. Activez les commutateurs de réponse, `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED`
   et `DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`. Les workers volontaires
   reçoivent désormais de l'Avro JSON, avec repli sur le binaire.
4. Activez les commutateurs stricts, `DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED`
   et `DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED`.
5. Démarrez les workers stricts, en gardant un worker capable de lire le
   binaire sur chaque file.

Chaque étape est un redémarrage avec le nouvel environnement. Le démarrage
refuse un commutateur dont les prérequis sont désactivés : une étape ne peut
donc pas être franchie dans le désordre sur un nœud. Sur un cluster, terminez
une étape sur tous les nœuds avant de passer à la suivante : une interrogation
stricte qui atteint un nœud dont le commutateur est désactivé est refusée avec
`strict_switch_off`, et rien de binaire n'est envoyé.

Revenez en arrière dans l'ordre inverse, en redémarrant sur la même base de
données :

1. Désactivez les commutateurs stricts. Les interrogations d'une inscription
   stricte stockée sont refusées avec `409 avro_json_strict_unavailable`
   (`strict_switch_off`) avant toute prise en charge, et une nouvelle
   inscription stricte est refusée. Les marques restent sur leurs tâches et
   sont ignorées : les workers binaires prennent en charge toutes les tâches,
   marquées ou non.
2. Désactivez les commutateurs de réponse. Les workers volontaires reçoivent de
   nouveau du binaire.
3. Arrêtez les workers qui écrivent de l'Avro JSON, puis désactivez les
   commutateurs d'entrée. Avec un commutateur d'entrée désactivé, une enveloppe
   `avro-json` dans ses membres est refusée avec `422` et rien n'est écrit.

Aucune ligne n'a besoin d'être convertie, dans un sens comme dans l'autre. Un
Server antérieur à 3.55.0 n'envoie aucune confirmation stricte : un worker
strict qui la vérifie n'interroge donc jamais un tel Server.

## SDK officiels {#first-party-sdks}

Les SDK écrivent et lisent l'Avro binaire par défaut. Chacun peut opter pour
l'Avro JSON sur les routes qu'un Server annonce. Utilisez ces versions ou des
versions ultérieures :

| SDK | Version | Option |
| --- | --- | --- |
| Go | v1.4.0 | `client.Config{AvroJSON: true}` pour un client, et `worker.Config{AvroJSON: true}` pour un worker |
| PHP | 3.57.0 | `new Client(..., avroJson: true)`. Un `Worker` utilise le réglage de son client. Le pont Laravel lit `DURABLE_WORKFLOW_AVRO_JSON`, et le bundle Symfony lit `durable_workflow.avro_json`. |
| Python | 2.49.0 | `Client(..., avro_json=True)`. Un `Worker` utilise le réglage de son client. |
| Rust | 5.16.0 | `Client::builder(url).avro_json(true)`. Un `Worker` utilise le réglage de son client. |
| TypeScript | 0.1.1 | `avroJson: true` dans les options d’un `Client` ou d’un `Worker` |

L'option est apparue avec Go v1.1.0, PHP 3.55.0, Python 2.47.0 et Rust 5.15.0.
PHP 3.55.0 et Python 2.47.0 trient les maps des réponses des tâches de workflow
qu'ils lisent en Avro JSON, et PHP 3.55.1 et Python 2.47.1 lisent ces réponses
en binaire. Mettez-les à niveau avant d'activer
`DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED`.

Un SDK qui a opté pour l'Avro JSON fait quatre choses :

- **Il lit la découverte.** Il n'envoie de l'Avro JSON que sur une route dont le
  membre est annoncé : les signaux et mises à jour avec un `request_id`, le
  `signal_input` de signal-with-start, les ajouts de messages aux flux et les
  écritures d'un worker. L'entrée de démarrage et les arguments des requêtes de
  lecture n'ont pas de commutateur : ils restent donc binaires. Les charges
  utiles protégées et les références externes ne sont jamais converties. Les
  SDK PHP et Python gardent aussi en binaire les résultats des effets de bord et
  des activités locales, car le code du workflow a déjà lu ces valeurs dans leur
  propre ordre de clés.
- **Il demande des réponses en Avro JSON dans l'ordre stocké.** Chaque SDK
  déclare `avro_json_workflow_task_responses_v2` à l'inscription quand le
  Server l'annonce, ce que font Native 3.57.0 et les versions ultérieures
  ([Server #1794](https://github.com/durable-workflow/server/issues/1794)). Il
  reconvertit en binaire chaque charge utile Avro JSON qu'il reçoit, dans
  l'ordre d'arrivée des membres : il détient donc les octets stockés, comme un
  worker binaire, avant que le code du workflow, la relecture ou les
  vérifications d'historique ne la voient ([Ordre des maps](#map-order)). Les
  Servers jusqu'à Native 3.56.0 n'annoncent que la version 1 et stockaient
  l'entrée Avro JSON dans l'ordre trié des clés. Avec eux, les SDK PHP et
  Python, dont les maps gardent l'ordre d'insertion, ne déclarent rien et
  lisent du binaire. Les SDK Go et Rust, dont les maps sont toujours triées,
  déclarent à la place `avro_json_workflow_task_responses_v1`.
- **Il demande des arguments d'activité en Avro JSON.** Les arguments d'activité
  n'arrivent en Avro JSON que lors d'une interrogation d'activité provisoire :
  il faut donc la livraison provisoire d'activités
  (`activity_delivery_release_v1`). Tout worker de SDK qui exécute des activités
  la négocie par défaut, que l'option soit activée ou non : Go à partir de
  v1.4.0, PHP à partir de 3.57.0 et Python à partir de 2.49.0, comme Rust le
  faisait déjà. Le worker admet chaque livraison avant l'exécution de
  l'activité. Un worker en cours d'arrêt libère une livraison qu'il n'a pas
  démarrée, et une réservation restée sans réponse expire sur le Server ; dans
  les deux cas, le worker suivant l'exécute comme tentative 1, sans échec ni
  nouvelle tentative enregistrés. Avec l'option activée, le SDK déclare ensuite
  `avro_json_activity_arguments_v2` là où le Server l'annonce, ce que font
  Native 3.57.0 et les versions ultérieures avec
  `DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED` activé. Il reconvertit les arguments
  en binaire dans l'ordre des membres avant que l'activité ne les lise. Sur les
  Servers qui n'annoncent que la version 1, les SDK Go et Rust déclarent
  `avro_json_activity_arguments_v1`, et les SDK PHP et Python ne déclarent rien.
  Une activité lit les mêmes valeurs que sur un worker binaire. En PHP et
  Python, `{"b":1,"a":2}` parvient à l'activité sous la forme `b, a`. Les maps
  Go et Rust n'ont pas d'ordre de membres propre.
- **Il se replie de lui-même sur le binaire.** Si une charge utile ne peut pas
  être convertie localement, le SDK envoie du binaire. Si un Server répond `422`
  avec `unsupported_payload_codec`, par exemple un nœud dont le commutateur est
  encore désactivé pendant un déploiement progressif, le SDK renvoie une fois la
  même requête en binaire, sous la même clé ou le même bail. Ce `422` n'a rien
  écrit : le renvoi est donc la première écriture. La route reste ensuite
  binaire jusqu'à ce que le SDK relise la découverte.

Les workers des SDK sont des workers volontaires, jamais des workers stricts.
Ils gardent leur codec binaire : le repli binaire du Server les atteint donc
toujours. Le mode strict est destiné aux workers sans bibliothèque Avro, comme
celui de l'exemple ci-dessous.

Les résultats, les historiques et les exports sont identiques, que le SDK ait
opté pour l'Avro JSON ou non : activer ou désactiver l'option ne demande donc
aucune migration et n'affecte pas la relecture.

## Exemple : workers Python avec la seule bibliothèque standard {#example-standard-library-python-workers}

Cette version abrégée de ce qu'écrit [`dw scaffold`](#dw-scaffold) montre les
requêtes que fait un worker strict. Elle omet le renouvellement du bail, les
nouvelles tentatives après une perte de connexion et l'arrêt propre : utilisez
donc les scripts générés pour un usage réel.

Ces workers n'utilisent que la bibliothèque standard de Python : aucun module
`avro` ni `fastavro`. Le worker d'activité exécute `greet`. Le worker de
workflow exécute `greeting`, qui planifie `greet` avec l'entrée du workflow et
se termine avec le résultat de l'activité. Aucun des deux ne reçoit jamais
d'Avro binaire. Ils inscrivent les indicateurs de la version 2 : il leur faut
donc Native Server 3.57.0 ou une version ultérieure.

Démarrez un Server avec tous les commutateurs activés. L'image publiée stocke
ses données dans SQLite, à l'intérieur du conteneur :

```bash
docker run --rm -p 8080:8080 \
  -e DW_AUTH_TOKEN=dev-token \
  -e DW_AVRO_JSON_ACTIVITY_ARGUMENTS_ENABLED=true \
  -e DW_AVRO_JSON_ACTIVITY_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_ACTIVITY_WORKERS_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_WORKER_INPUT_ENABLED=true \
  -e DW_AVRO_JSON_WORKFLOW_TASK_RESPONSES_ENABLED=true \
  -e DW_AVRO_JSON_STRICT_WORKFLOW_WORKERS_ENABLED=true \
  %%artifact.serverDockerHubImage%%
```

Enregistrez les fonctions utilitaires partagées sous `strict_json.py`. Elles
convertissent entre valeurs Python et Avro JSON, et n'inscrivent un worker que
si le Server confirme le mode strict :

```python
"""Avro JSON helpers and a strict worker's HTTP client, standard library only."""
import http.client
import json
import os
import time
import urllib.parse
import uuid

SERVER = urllib.parse.urlparse(os.environ.get("DW_SERVER_URL", "http://localhost:8080"))
TOKEN = os.environ["DW_AUTH_TOKEN"]
QUEUE = os.environ.get("DW_TASK_QUEUE", "json-only")
P = "durable_workflow.protocol."


def call(path, body):
    """POST a worker-protocol request and return (status, answer)."""
    connection = http.client.HTTPConnection(SERVER.hostname, SERVER.port or 80, timeout=60)
    connection.request("POST", path, body=json.dumps(body), headers={
        "authorization": "Bearer " + TOKEN, "content-type": "application/json",
        "accept": "application/json", "x-namespace": "default",
        "x-durable-workflow-protocol-version": "1.20"})
    response = connection.getresponse()
    raw = response.read().decode()
    return response.status, (json.loads(raw) if raw else None)


def register(body, phase):
    """Register, and refuse to poll without the strict confirmation."""
    # Strict workers declare no worker sessions: their delivery is binary.
    body["capability_manifest"] = {feature: {"supported": False, "minimum_protocol_version": "1.18"}
                                   for feature in ("local_activities", "worker_sessions", "sticky_execution")}
    status, answer = call("/api/worker/register", body)
    assert status == 201, (status, answer)
    confirmation = answer.get("avro_json_strict") or {}
    if confirmation.get("capability") != "avro_json_strict_v1" or confirmation.get("phase") != phase:
        raise SystemExit(f"no strict confirmation, so no poll: {answer}")
    return answer["registration_token"]


def poll(kind, registration, token):
    """Poll once and return (task, token). A stale registration registers again,
    which checks the strict confirmation again."""
    status, answer = call(f"/api/worker/{kind}-tasks/poll", {
        "worker_id": registration["worker_id"], "task_queue": QUEUE, "timeout_seconds": 30,
        "poll_request_id": str(uuid.uuid4()), "registration_token": token})
    assert status == 200, (status, answer)
    if answer.get("poll_status") == "stale_worker_registration":
        time.sleep(5)
        return None, register(registration, kind)
    return answer.get("task"), token


def binary_payloads(node):
    """Paths of binary Avro payloads in an answer. A strict worker gets none."""
    found = []
    if isinstance(node, dict):
        if node.get("codec") == "avro":
            return ["$"]
        for key, value in node.items():
            # The Server describes its features under this key, and some of the
            # descriptions name the codec "avro". They aren't payloads.
            if key != "server_capabilities":
                found += [f"{key}.{path}" for path in binary_payloads(value)]
    elif isinstance(node, list):
        for index, value in enumerate(node):
            found += [f"{index}.{path}" for path in binary_payloads(value)]
    return found


def decode(envelope):
    """An {"codec":"avro-json","value":...} envelope as a Python value."""
    assert envelope["codec"] == "avro-json", envelope
    return _from_datum(envelope["value"])


def _from_datum(datum):
    inner = datum["value"]
    if inner is None:
        return None
    (branch, record), = inner.items()
    kind = branch[len(P):]
    if kind == "BooleanValue":
        return record["boolean"]
    if kind == "LongValue":
        return int(record["long"])
    if kind == "DoubleValue":
        return float(record["double"])
    if kind == "StringValue":
        return record["string"]
    if kind == "BytesValue":
        return record["bytes"].encode("latin-1")
    if kind == "ArrayValue":
        return [_from_datum(item) for item in record["items"]]
    if kind == "MapValue":
        return {key: _from_datum(item) for key, item in record["entries"].items()}
    raise ValueError(f"unknown Value branch {branch}")


def encode(value):
    """A Python value as an {"codec":"avro-json","value":...} envelope."""
    return {"codec": "avro-json", "value": _to_datum(value)}


def _to_datum(value):
    if value is None:
        return {"value": None}
    if isinstance(value, bool):
        return {"value": {P + "BooleanValue": {"boolean": value}}}
    if isinstance(value, int):
        return {"value": {P + "LongValue": {"long": value}}}
    if isinstance(value, float):
        return {"value": {P + "DoubleValue": {"double": value}}}
    if isinstance(value, str):
        return {"value": {P + "StringValue": {"string": value}}}
    if isinstance(value, bytes):
        return {"value": {P + "BytesValue": {"bytes": value.decode("latin-1")}}}
    if isinstance(value, (list, tuple)):
        return {"value": {P + "ArrayValue": {"items": [_to_datum(item) for item in value]}}}
    if isinstance(value, dict):
        return {"value": {P + "MapValue": {"entries": {str(key): _to_datum(item) for key, item in value.items()}}}}
    raise TypeError(f"{type(value).__name__} has no Value branch")
```

Enregistrez le worker d'activité sous `activity_worker.py` :

```python
"""A strict activity worker: it never receives binary Avro."""
import uuid

from strict_json import QUEUE, binary_payloads, call, decode, encode, poll, register

registration = {
    # One ID per process. Two processes that share one take each other's work.
    "worker_id": f"json-only-activities-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": [], "supported_activity_types": ["greet"],
    "capabilities": ["avro_json_strict_v1", "avro_json_activity_arguments_v2", "activity_delivery_release_v1"],
}
token = register(registration, phase="activity")
print("registered for greet", flush=True)

while True:
    task, token = poll("activity", registration, token)
    if not task:
        continue  # an empty answer is an ordinary empty poll
    path = f"/api/worker/activity-tasks/{task['task_id']}"
    fence = {"lease_owner": task["lease_owner"], "activity_attempt_id": task["activity_attempt_id"],
             "registration_token": token}
    if binary_payloads(task):
        # Never decode binary: release the delivery and stop polling.
        call(path + "/release", fence)
        raise SystemExit("binary payload: released and stopped")
    status, admitted = call(path + "/admit", fence)
    assert status == 200, (status, admitted)
    name, = decode(task["arguments"])
    status, done = call(path + "/complete", {**fence, "result": encode(f"Hello, {name}!")})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["activity_type"], "for", name, flush=True)
```

Enregistrez le worker de workflow sous `workflow_worker.py` :

```python
"""A strict workflow worker: it reads and writes Avro JSON only."""
import uuid

from strict_json import QUEUE, binary_payloads, call, poll, register

registration = {
    "worker_id": f"json-only-workflows-{uuid.uuid4()}", "task_queue": QUEUE, "runtime": "python",
    "supported_workflow_types": ["greeting"], "supported_activity_types": [],
    "capabilities": ["avro_json_strict_v1", "avro_json_workflow_task_responses_v2"],
}
token = register(registration, phase="workflow")
print("registered for greeting", flush=True)


def history(task):
    """Every history event of the task, following the page token."""
    events, page_token = list(task.get("history_events", [])), task.get("next_history_page_token")
    while page_token:
        status, page = call(f"/api/worker/workflow-tasks/{task['task_id']}/history", {
            "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
            "next_history_page_token": page_token, "registration_token": token})
        assert status == 200 and not binary_payloads(page), (status, page)
        events += page["history_events"]
        page_token = page.get("next_history_page_token")
    return events


while True:
    task, token = poll("workflow", registration, token)
    if not task:
        continue
    assert not binary_payloads(task), "a strict worker is never sent binary"
    completed = [event for event in history(task) if event["event_type"] == "ActivityCompleted"]
    if completed:
        # The activity's result is already an Avro JSON envelope: return it.
        commands = [{"type": "complete_workflow", "result": completed[-1]["payload"]["result"]}]
    else:
        # The workflow's arguments are already Avro JSON: pass them on.
        commands = [{"type": "schedule_activity", "activity_type": "greet", "arguments": task["arguments"]}]
    status, done = call(f"/api/worker/workflow-tasks/{task['task_id']}/complete", {
        "lease_owner": task["lease_owner"], "workflow_task_attempt": task["workflow_task_attempt"],
        "commands": commands, "registration_token": token})
    assert status == 200 and done["recorded"], (status, done)
    print("completed", task["workflow_id"], "with", commands[0]["type"], flush=True)
```

Lancez chaque worker dans son propre terminal, dans le répertoire qui contient
les trois fichiers :

```bash
export DW_AUTH_TOKEN=dev-token
python3 activity_worker.py
```

```bash
export DW_AUTH_TOKEN=dev-token
python3 workflow_worker.py
```

`DW_SERVER_URL` (par défaut `http://localhost:8080`) et `DW_TASK_QUEUE`
(par défaut `json-only`) permettent de choisir un autre Server ou une autre
file. Démarrez un workflow et lisez son résultat :

```bash
curl -sS -X POST http://localhost:8080/api/workflows \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2' \
  -H 'Content-Type: application/json' \
  -d '{"workflow_id":"hello-ada","workflow_type":"greeting","task_queue":"json-only","input":["Ada"]}'

curl -sS http://localhost:8080/api/workflows/hello-ada \
  -H 'Authorization: Bearer dev-token' \
  -H 'X-Durable-Workflow-Control-Plane-Version: 2'
```

Le `status` de l'exécution vaut `completed` et son `output` vaut `Hello, Ada!`.
Les workers affichent :

```text
registered for greet
completed greet for Ada
```

```text
registered for greeting
completed hello-ada with schedule_activity
completed hello-ada with complete_workflow
```

Un vrai worker de workflow relit tout l'historique à chaque tâche, comme le
fait un SDK. Celui-ci se contente de chercher le résultat de l'activité, ce qui
suffit pour un workflow en deux étapes.

## Contrats {#contracts}

Le dépôt du Server contient les contrats normatifs :

- [Mode strict Avro JSON](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-strict-mode.md)
- [Arguments Avro JSON des interrogations d'activité provisoires](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-activity-poll.md)
- [Réponses Avro JSON des tâches de workflow](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-workflow-task-responses.md)
- [Entrée Avro JSON](https://github.com/durable-workflow/server/blob/main/docs/contracts/avro-json-ingress.md), pour les entrées des workers, des signaux, des mises à jour et des flux

## Guides associés {#related-guides}

- [Protocole worker](/docs/polyglot/worker-protocol/) définit les
  interrogations, baux et finalisations qu'utilisent ces workers.
- [Protocole Avro Value](/docs/polyglot/avro-value-protocol/) définit le
  schéma Value que portent les deux encodages.
- [Référence de configuration de Server](/docs/polyglot/server-config-reference/#native-server-3x)
  liste chaque paramètre Native.
