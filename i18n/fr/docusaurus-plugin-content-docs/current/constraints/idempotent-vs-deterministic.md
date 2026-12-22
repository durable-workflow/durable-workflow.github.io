---
sidebar_position: 2
title: "Idempotence et déterminisme"
sidebar_label: Idempotence et déterminisme
description: Dans Durable Workflow, le déterminisme garde l’orchestration sûre à la relecture, tandis que l’idempotence rend sûrs les effets des activités relancées.
slug: /constraints/idempotent-vs-deterministic
canonical_path: /fr/docs/constraints/idempotent-vs-deterministic/
image: /img/idempotent-vs-deterministic.png
tags:
  - constraints
  - determinism
  - idempotency
  - replay
keywords:
  - idempotent et déterministe
  - idempotence et déterminisme
  - déterministe et idempotent
  - workflow déterministe
  - activité idempotente
---

# Workflows idempotents et déterministes : quelle différence ? {#idempotent-vs-deterministic-workflows-whats-the-difference}

**Un comportement déterministe prend les mêmes décisions lorsqu’on lui donne les mêmes entrées et le même historique. Un comportement idempotent produit le même effet voulu, qu’une opération s’exécute une fois ou plusieurs fois.** Le déterminisme rend une exécution prévisible ; l’idempotence rend les exécutions répétées sûres. Aucune des deux propriétés n’implique l’autre.

| Question | Déterministe | Idempotent |
| --- | --- | --- |
| Qu’est-ce qui reste identique ? | Les décisions prises à partir des mêmes entrées et du même historique | L’effet externe voulu après un ou plusieurs appels |
| Pourquoi Durable Workflow en a-t-il besoin ? | La relecture doit reconstruire le même chemin de workflow | Les tentatives répétées ne doivent pas dupliquer les effets de bord |
| Où cela s’applique-t-il ? | Au code de workflow et d’orchestration | Aux activités et aux systèmes qu’elles appellent |
| Cela interdit-il les entrées-sorties ou l’aléatoire ? | Oui, dans le code de workflow rejoué, sauf si le résultat est enregistré | Non ; une activité peut utiliser des entrées-sorties, l’heure ou l’aléatoire et quand même rendre son effet sûr à répéter |

## Les propriétés sont indépendantes {#the-properties-are-independent}

### Déterministe mais pas idempotent {#deterministic-but-not-idempotent}

Prenons une opération qui incrémente un compteur :

```text
increment(counter):
    counter.value = counter.value + 1
```

Pour une même valeur de départ du compteur, cette opération fait toujours le même calcul ; elle est donc déterministe. Elle n’est pas idempotente : l’appeler deux fois incrémente le compteur deux fois, alors que l’appeler une fois l’incrémente une fois.

### Idempotent mais pas déterministe {#idempotent-but-not-deterministic}

Prenons maintenant une activité qui place une commande dans un état connu, mais utilise un délai d’attente aléatoire entre ses tentatives de contact avec le service :

```text
archive(order_id):
    wait(random_backoff())
    PUT /orders/{order_id}/status {"status": "archived"}
```

Le moment et le nombre des tentatives internes peuvent varier ; cette implémentation n’est donc pas déterministe. L’opération peut tout de même être idempotente : après un appel réussi ou plusieurs, la commande est archivée. La réponse, la latence et le chemin interne n’ont pas besoin d’être identiques ; l’effet externe voulu, si.

## Pourquoi le code de workflow doit être déterministe {#why-workflow-code-must-be-deterministic}

Chaque tâche de workflow donne à un worker l’historique validé de l’exécution, et le SDK reconstruit l’état de l’orchestration en le rejouant. Avec la même entrée de workflow et le même historique, le code de workflow doit planifier les mêmes activités, temporisateurs et attentes dans le même ordre. Une lecture de l’horloge murale, une valeur aléatoire, une requête de base de données en direct ou une réponse réseau dans le corps du workflow peut choisir une autre branche pendant la relecture et faire diverger les nouvelles décisions de l’historique.

Déplacez ces opérations dans des activités, ou utilisez un utilitaire de workflow qui enregistre la valeur dans l’historique. La relecture renvoie alors le résultat enregistré de l’activité ou de l’effet de bord au lieu d’effectuer de nouveau l’opération externe. Le déterminisme n’exige pas que chaque appel d’activité produise une réponse universelle et intemporelle ; il exige que l’orchestration rejouée prenne des décisions conformes à son historique enregistré.

Consultez [Contraintes des workflows](./workflow-constraints.md) pour les règles d’écriture et [Fonctionnement](../how-it-works.md) pour le modèle de relecture.

Pour les règles propres à Rust concernant `HashMap`, l’horloge, l’aléatoire et l’ordre des futures, consultez les [remplacements durables](../polyglot/rust.md#rust-determinism-rules). Le SDK Rust 4.5.0 ajoute des [tests d’activités et de workflows sans Server et la relecture d’historiques enregistrés](../polyglot/rust.md#offline-testing-and-replay) ; conservez des tests d’intégration pour ses limites d’exécution documentées.

## Pourquoi les activités et les effets de bord doivent être idempotents {#why-activities-and-side-effects-must-be-idempotent}

Les activités franchissent la frontière durable vers des bases de données, des API de paiement, des fournisseurs d’e-mail, du stockage d’objets et d’autres systèmes. Le Server peut les exécuter de nouveau après un échec, un délai d’expiration dépassé ou la perte d’un worker, dans la limite de leur [politique de relance](../polyglot/activity-options.md#default-attempts). Un worker peut même effectuer la modification externe puis échouer avant que le Server ne reçoive son compte rendu.

Concevez l’effet voulu de l’activité de sorte qu’une autre tentative soit sans danger :

- envoyez une clé d’idempotence stable à l’API distante
- faites un upsert par un identifiant métier durable ou par l’identifiant d’exécution d’activité
- écrivez dans un objet ou une ressource au nom déterministe
- utilisez une opération naturellement idempotente, comme définir une valeur ou supprimer une ressource connue

Une clé d’idempotence ne rend pas le code d’activité déterministe, et elle n’empêche pas une autre tentative de démarrer. Elle permet au système externe de reconnaître que des tentatives répétées représentent la même opération logique.

Consultez [Contraintes des activités](./activity-constraints.md), [Modèle d’exécution des activités](../features/activity-execution-model.md) et [Garanties d’exécution et idempotence](./execution-guarantees.md) pour les contrats de relance, de nouvelle livraison et d’historique durable.

## Une seule frontière, dans chaque SDK {#one-boundary-across-every-sdk}

La même conception s’applique, que le worker soit écrit en Go, PHP, Python, Rust ou TypeScript :

1. Gardez l’orchestration sûre à la relecture : avec la même entrée et le même historique, émettez les mêmes commandes durables.
2. Placez les appels réseau, les horloges, l’aléatoire et l’état externe modifiable derrière une frontière d’activité.
3. Donnez à chaque activité qui produit des effets de bord une identité stable que le système cible peut dédupliquer.

La syntaxe du langage change. La frontière entre déterminisme et idempotence, elle, ne change pas.
