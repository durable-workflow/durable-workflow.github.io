---
sidebar_position: 4
title: Garanties d’exécution
description: Ce que le Server enregistre exactement une fois, quel travail peut s’exécuter deux fois, ce qui se passe quand un worker est perdu, et quel identifiant utiliser comme clé d’idempotence.
tags:
  - idempotency
  - retries
  - leases
keywords:
  - exactement une fois
  - au moins une fois
  - clé d’idempotence
  - expiration du bail
---

# Garanties d’exécution {#execution-guarantees-and-idempotency}

- **L’historique est exact.** Chaque résultat est enregistré une seule fois. Un
  second rapport pour la même étape est refusé.
- **Une activité peut s’exécuter plus d’une fois.** Un worker peut terminer le
  travail et être perdu avant d’en rendre compte. La tentative suivante refait
  alors le travail.

Vos activités doivent donc supporter la répétition. Le Server s’occupe du reste.

## Quand un worker est perdu {#lease-expiry-and-redelivery}

Un worker ne détient une tâche que pour une durée limitée, qu’il prolonge
pendant qu’il travaille. Quand il cesse de le faire, le Server agit :

| Ce que détenait le worker perdu | Ce qui se passe |
| --- | --- |
| Une tâche de workflow | Un autre worker la prend et reconstruit le workflow à partir de son historique. Cela ne consomme aucune relance. |
| Une activité à laquelle il reste des tentatives | Une nouvelle tentative démarre après le délai de relance. |
| Une activité sans tentative restante | L’activité échoue avec `lease_expired`. Le workflow reçoit l’erreur, et échoue s’il ne la traite pas. |

Sans politique de relance, une activité n’a qu’[une
tentative](../defining-workflows/activities.md#options) ; la perte de son worker
la fait donc échouer. Un worker qui se désinscrit alors qu’il détient une
activité a le même effet, avec `worker_deregistered`.

Donnez à chaque worker en marche son propre `worker_id`. Si un second
processus enregistre le même identifiant, le premier perd ses tâches de workflow, et
le worker d’un SDK s’arrête avec une erreur.

## Rendre une activité répétable sans risque {#activity-execution-is-at-least-once}

- Transmettez une clé d’idempotence à l’autre système.
- Écrivez à un emplacement au nom fixe, par exemple un fichier qui porte le nom
  de la commande.
- Utilisez un upsert, ou une table qui retient les identifiants déjà traités.
- Préférez « mettre à 5 » à « ajouter 1 ».

Certaines choses ne peuvent pas être répétées sans risque, un e-mail par
exemple. Décidez alors ce qui est pire : l’envoyer deux fois ou pas du tout.
Pour ne jamais l’envoyer deux fois, autorisez une seule tentative et traitez
l’échec dans le workflow.

**Un échec ne veut pas dire que rien ne s’est passé.** Un worker peut débiter
une carte et planter avant d’en rendre compte. Le workflow voit une activité
échouée, et la carte est débitée.

## Quel identifiant utiliser {#default-idempotency-surfaces}

| Identifiant | Ce qu’il désigne | Quand l’utiliser |
| --- | --- | --- |
| Identifiant d’exécution de l’activité | Une activité, le même pour toutes ses tentatives | C’est la clé d’idempotence habituelle pour un autre système |
| Identifiant de tentative de l’activité | Une tentative | Seulement quand l’autre système doit distinguer les tentatives |
| Votre propre clé, comme un numéro de commande | Une chose de votre métier | Quand le travail ne doit pas être répété, même si vous faites un [redrive](../failures-and-recovery.md#redrive) d’une exécution échouée, car celui-ci donne à l’activité un nouvel identifiant d’exécution |
| Identifiant de workflow | Un workflow | [Ne pas démarrer deux fois le même workflow](../defining-workflows/starting-workflows.md) |
| Identifiant de requête d’un signal ou d’une mise à jour | Un message | [Le renvoyer](../polyglot/server-api-reference.md#command-keys) après une réponse incertaine |

La page
[Activités](../defining-workflows/activities.md#idempotency-and-durable-identity)
montre comment lire les identifiants dans chaque SDK.

Les [activités locales](../features/local-activities.md) peuvent s’exécuter de
nouveau, quelle que soit leur politique de relance, quand le worker est perdu
avant que le Server ne les ait enregistrées.
