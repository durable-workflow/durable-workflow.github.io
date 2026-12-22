---
sidebar_position: 3
description: Pourquoi le code d’activité doit pouvoir être répété sans danger, avec quels identifiants dédupliquer les effets externes, et ce qu’il ne faut pas supposer des tentatives d’activité.
---

# Contraintes des activités {#activity-constraints}

Les activités sont l’endroit où un workflow franchit la frontière durable vers
les entrées-sorties et les effets de bord. Elles ne sont pas rejouées comme le
code de workflow, mais la même activité logique **peut s’exécuter plusieurs
fois**. Quand une tentative échoue, dépasse un délai d’expiration ou perd son
worker, le Server en démarre une autre si la
[politique de relance](../polyglot/activity-options.md#default-attempts) le
permet. Même une tentative unique peut faire son travail et être perdue avant
d’en rendre compte.

C’est un comportement normal, pas un cas d’erreur. Si une activité crée un
paiement, envoie un e-mail, écrit dans un autre système ou modifie une
ressource externe, l’opération doit pouvoir être répétée sans danger.

## Ce que cela signifie en pratique {#what-this-means-in-practice}

- Chaque activité logique a un seul `activity_execution_id`, identique pour
  toutes ses relances.
- Chaque tentative reçoit aussi son propre `activity_attempt_id` et un numéro
  de tentative.
- Un worker peut terminer le travail externe, perdre son bail et rendre compte
  en retard. Le Server refuse ce compte rendu tardif parce que cette
  tentative est déjà close, mais l’effet distant peut tout de même
  avoir eu lieu.
- Le code d’activité peut utiliser les entrées-sorties, l’horloge, l’aléatoire
  et l’état modifiable du processus. Le code de workflow ne le peut pas.
  Gardez cette frontière nette.

## Modèles d’idempotence recommandés {#preferred-idempotency-patterns}

De nombreuses API externes acceptent un `Idempotency-Key`. Transmettez
l’identité durable de l’activité quand le service distant en prend une en
charge :

- Utilisez l’identifiant d’exécution d’activité quand le système distant doit
  traiter les relances comme la même requête logique.
- Utilisez l’identifiant de tentative seulement quand le système distant doit
  distinguer les essais successifs d’un même travail logique.

Chaque SDK fournit ces valeurs au code d’activité ; consultez
[Identité des activités dans chaque SDK](./execution-guarantees.md#service-activity-identity).

Autres bons modèles :

- Écrivez dans une ressource externe nommée par le workflow, ou par une clé
  naturelle.
- Utilisez des upserts ou des tables de déduplication indexées par un
  identifiant durable.
- Rendez l’opération naturellement idempotente, de sorte que le deuxième appel
  ne change rien.

Beaucoup d’opérations sont naturellement idempotentes. Encoder une vidéo deux
fois donne toujours la même vidéo. Supprimer deux fois le même fichier ne fait
rien la deuxième fois.

Certaines opérations ne sont pas idempotentes, mais un doublon peut tout de
même être l’échec le moins grave. Si vous ne pouvez pas savoir si un e-mail a
quitté le fournisseur, un e-mail en double peut valoir mieux que l’abandon
silencieux de la notification. Faites ce compromis délibérément.

## Ce qu’il ne faut pas supposer {#what-not-to-assume}

- Ne supposez pas qu’une activité ne s’exécute jamais que sur un seul worker.
- Ne supposez pas qu’une relance signifie que l’effet externe précédent a
  échoué.
- Ne supposez pas qu’une complétion tardive refusée signifie que l’activité ne
  s’est jamais exécutée.
- Ne déplacez pas les effets de bord dans le code de workflow pour éviter les
  relances ; cela ne fait que transformer un problème d’idempotence en bogue
  de déterminisme.

Bornez chaque tentative avec un délai start-to-close, et envoyez des
heartbeats pendant les longues tentatives pour que le Server remarque plus tôt
un worker perdu ; consultez
[Options d’activité selon les SDK](../polyglot/activity-options.md) et
[Heartbeats](../features/heartbeats.md).

Consultez [Garanties d’exécution et idempotence](./execution-guarantees.md)
pour le contrat complet et [Défaillances et reprise](../failures-and-recovery.md)
pour la façon dont le Server relance et reprend.
