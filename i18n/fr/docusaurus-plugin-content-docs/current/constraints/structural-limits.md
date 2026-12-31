---
sidebar_position: 5
description: Les limites par exécution que le Durable Workflow Server impose au travail en attente, aux charges utiles, au mémo, aux attributs de recherche, aux transactions d’historique et à la taille des requêtes, leurs paramètres, et la façon dont chaque refus est signalé.
---

# Limites structurelles {#structural-limits}

Les limites structurelles plafonnent ce qu’une exécution de workflow peut
contenir ou écrire en une fois. Elles protègent le Server contre un fan-out
illimité, des charges utiles surdimensionnées et le gonflement des
métadonnées. Le Server vérifie chaque limite au point d’entrée du travail,
avant d’enregistrer quoi que ce soit, et signale un refus avec un type de
limite lisible par une machine, la valeur actuelle et la limite configurée.

## Limites et paramètres {#limits-and-settings}

| Type de limite | Valeur par défaut | Paramètre | Ce qu’elle plafonne |
| --- | --- | --- | --- |
| `pending_activity_count` | 2 000 | `DW_V2_LIMIT_PENDING_ACTIVITIES` | Activités en attente ou en cours sur une exécution |
| `pending_child_count` | 1 000 | `DW_V2_LIMIT_PENDING_CHILDREN` | Workflows enfants ouverts sur une exécution |
| `pending_timer_count` | 2 000 | `DW_V2_LIMIT_PENDING_TIMERS` | Temporisateurs en attente sur une exécution |
| `pending_signal_count` | 5 000 | `DW_V2_LIMIT_PENDING_SIGNALS` | Signaux reçus que l’exécution n’a pas encore appliqués |
| `pending_update_count` | 500 | `DW_V2_LIMIT_PENDING_UPDATES` | Mises à jour acceptées que l’exécution n’a pas encore closes |
| `payload_size` | 2 Mio | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | Une charge utile sérialisée |
| Imbrication d’une charge utile | 1 024 niveaux | Fixe | Listes et maps imbriquées dans une charge utile |
| `memo_size` | 256 Kio | `DW_V2_LIMIT_MEMO_SIZE_BYTES` | La map de mémo encodée d’une exécution |
| `history_transaction_size` | 5 000 événements | `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | Événements d’historique qu’écrit une complétion de tâche de workflow |
| `history_transaction_bytes` | 128 Mio | `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | Octets d’historique qu’écrit une complétion de tâche de workflow ; la valeur par défaut vaut quatre fois la limite de taille de complétion |
| `history_transaction_rows` | 20 000 | `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` | Lignes qu’écrit une complétion de tâche de workflow |
| Taille d’un groupe parallèle | 1 000 | Fixe | Membres d’un groupe parallèle |

Une valeur de `0` ou moins désactive la limite correspondante. Le mémo et les attributs de recherche ont aussi les
plafonds fixes décrits ci-dessous.

Une exécution n’a pas de limite fixe d’événements d’historique, mais chaque étape d’une
longue exécution prend plus de temps. Le Server recommande
[continue-as-new](../features/continue-as-new.md) à 5 000 événements
(`DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD`) ou à 5 Mio d’historique
(`DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`). Le mieux est de continuer après un nombre
fixe d’étapes ; consultez
[Budget d’historique](../features/continue-as-new.md#history-budget).

## Application {#enforcement}

### Activités, enfants et temporisateurs en attente {#pending-activities-children-and-timers}

Quand une complétion de tâche de workflow planifierait une activité, un
workflow enfant ou un temporisateur alors que l’exécution a déjà atteint la
limite, le Server refuse la complétion entière avec `422`,
`reason: "structural_limit_exceeded"`, `limit_kind`, `current_value` et
`configured_limit`. Rien de cette complétion n’est enregistré. Rejouer la
tâche produit les mêmes commandes, donc le refus se répète : gardez le fan-out
borné, par exemple en traitant les éléments par lots et en attendant chaque
lot avant de planifier le suivant, ou en déplaçant le travail dans des
workflows enfants.

### Signaux et mises à jour en attente {#pending-signals-and-updates}

Un signal envoyé à une exécution qui détient déjà `pending_signal_count`
signaux reçus est refusé avec `409` et `reason: "structural_limit_exceeded"`.
Une mise à jour envoyée à une exécution qui détient `pending_update_count`
mises à jour acceptées est rejetée avec `structural_limit_exceeded`,
`structural_limit_kind`, `structural_limit_value` et
`structural_limit_configured`. L’exécution reste ouverte, et l’appelant peut
réessayer une fois que le workflow a rattrapé son retard.

Un signal ou une mise à jour rejeté et envoyé avec un `request_id` conserve ce
rejet : réutiliser la clé renvoie le rejet d’origine, même après que de la
capacité s’est libérée. Utilisez une nouvelle clé pour une nouvelle tentative.
Consultez les [clés de commande](../polyglot/server-api-reference.md#command-keys).

Gardez moins d’environ 4 900 [messages de flux](../features/message-streams.md) en attente
pour une exécution. Un workflow Go peut tous les lire en une seule tâche et écrit un événement
pour chacun, et une complétion peut écrire au plus 5 000 événements
(`history_transaction_size`).

### Taille de charge utile {#payload-size}

`payload_size` plafonne une charge utile sérialisée, à 2 Mio par défaut :

- Un signal dont les arguments dépassent la limite est refusé avec `409` et
  `structural_limit_exceeded`, et une mise à jour est rejetée avec
  `structural_limit_exceeded`.
- Un résultat d’activité qui dépasse la limite fait échouer l’activité sans
  relance, avec `failure_category = structural_limit`.
- Chaque corps de requête est aussi plafonné par `DW_MAX_PAYLOAD_BYTES` ; un
  démarrage ou un argument de commande plus grand est donc refusé à la
  [frontière des requêtes](#server-request-boundary-limits).

Pour rester sous la limite, stockez les données volumineuses ailleurs et
transmettez une référence, comme le décrit
[Transmettre des données](../defining-workflows/passing-data.md#keep-payloads-small),
ou activez le [stockage externe des charges utiles](../features/external-payload-storage.md)
sur l’espace de noms. Le SDK téléverse alors les charges utiles qui dépassent
le seuil de l’espace de noms et enregistre dans l’historique une enveloppe de
référence vérifiable ; la limite mesure ainsi la référence, pas les octets.

### Taille du mémo {#memo-size}

Le mémo d’une exécution a des plafonds fixes : au plus 100 clés, chaque valeur
jusqu’à 10 240 octets une fois encodée, et 65 536 octets au total. `memo_size`
mesure la map encodée, clés comprises, et ne peut que resserrer le total. Avec
sa valeur par défaut de 256 Kio, c’est le total fixe qui s’applique en premier.
Une valeur peut imbriquer au plus 24 listes et maps.

Un démarrage, ou une commande `upsert_memo` émise par le code de workflow, est
vérifié par rapport au mémo que l’écriture laisserait sur l’exécution, avant
toute écriture. Un mémo qui dépasse `memo_size` est refusé avec `422`,
`reason: "structural_limit_exceeded"` et `limit_kind: "memo_size"` ; un mémo
qui enfreint un plafond fixe est refusé avec `422` et
`workflow_memo_validation_failed`. Consultez [Mémo](../features/memo.md).

### Taille des transactions d’historique {#history-transaction-size}

Une complétion de tâche de workflow écrit les événements, octets et lignes
d’historique de toutes ses commandes en une seule transaction. Une complétion
qui dépasse l’une des limites de transaction d’historique est refusée avec
`409`, `reason: "history_transaction_limit_exceeded"`, `limit_kind`,
`current_value` et `configured_limit`, et rien n’en est enregistré. Les
événements lus pendant la relecture ne comptent pas ; seuls les nouveaux
événements comptent.

Cela intercepte un workflow qui planifie des milliers d’opérations dans une
seule tâche. Traitez les gros lots par tranches bornées, afin que chaque
tranche soit enregistrée par une tâche de workflow distincte.

### Taille des attributs de recherche {#search-attribute-size}

Les attributs de recherche ont des plafonds fixes : au plus 100 attributs sur
une exécution, des valeurs de chaîne jusqu’à 2 048 caractères, des valeurs
keyword et keyword-list jusqu’à 255 caractères, et 65 536 octets au total. Au
démarrage, chaque clé est limitée à `DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH`
octets (128) et chaque valeur de chaîne à `DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES`
(2 048). Un espace de noms peut enregistrer au plus `DW_MAX_SEARCH_ATTRIBUTES`
attributs personnalisés (100).

Un démarrage ou une commande `upsert_search_attributes` est vérifié avant
toute écriture, et une valeur invalide est refusée avec `422` et les champs en
erreur. Consultez [Attributs de recherche](../features/search-attributes.md).

## Ce qui arrive à une exécution à une limite {#failure-taxonomy}

L’exécution reste ouverte. Si le Server refuse les étapes d’une tâche de workflow à cause
d’une limite, le worker signale la tâche comme échouée, avec la limite et ce dont la tâche
avait besoin. Le Server réessaie de lui-même, et
[l’exécution dit ce qui ne va pas](../monitoring.md#invalid-step). Chaque essai a besoin
d’autant : corrigez donc le code du workflow, par exemple avec des lots plus petits.
L’exécution continue alors de là où elle en est.

Un résultat d’activité qui dépasse la limite de charge utile est un cas différent : il fait
échouer l’activité avec `failure_category = structural_limit`, et le workflow le reçoit
comme n’importe quel autre échec d’activité.

## Limites à la frontière des requêtes du Server {#server-request-boundary-limits}

Le Server plafonne aussi chaque requête HTTP avant toutes les vérifications
ci-dessus. Un corps qui dépasse `DW_MAX_PAYLOAD_BYTES` (2 Mio) est refusé avec
`413` et `reason: "payload_too_large"`, et les bornes de champ, comme
l’[identifiant de workflow de 128 caractères](../defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id),
sont refusées avec `422`. Les valeurs actuelles sont publiées sous `limits`
dans `GET /api/cluster/info`. Consultez la
[référence des requêtes du Server](../polyglot/server-config-reference.md#server-request-boundary-limits)
et les [bornes de champ des commandes de worker](../polyglot/server-config-reference.md#native-worker-command-name-limits).

### Taille de complétion d’une tâche de workflow {#workflow-task-completion-size}

Une complétion de tâche de workflow peut atteindre 16 fois
`DW_MAX_PAYLOAD_BYTES`, soit 32 Mio par défaut, et le Server annonce la valeur
exacte sous `limits.max_workflow_task_completion_bytes`. Une complétion plus
grande est refusée avec `413` et `limit_kind: "workflow_task_completion_bytes"`
avant tout enregistrement. Les arguments de chaque commande doivent toujours
respecter la limite par charge utile. Consultez
[Taille de complétion d’une tâche de workflow](../polyglot/server-config-reference.md#workflow-task-completion-size)
pour savoir comment rester sous la limite.
