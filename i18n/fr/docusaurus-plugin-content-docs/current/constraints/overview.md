---
sidebar_position: 1
description: Pourquoi le code de workflow doit être déterministe et le code d’activité idempotent, et ce que le Durable Workflow Server garantit de chaque côté de cette frontière.
---

# Vue d’ensemble {#overview}

Les workflows et les activités se trouvent de part et d’autre de la frontière
durable et sont soumis à des contraintes différentes. Le code de workflow est
**rejoué** ; le code d’activité est **relancé**. Ce sont deux opérations
différentes, et les règles découlent de cette séparation. Elles sont les mêmes
dans chaque SDK, car elles viennent du protocole du Server et non d’un langage
particulier.

Commencez par [Workflows idempotents et déterministes](/docs/constraints/idempotent-vs-deterministic/)
pour une comparaison directe et des exemples qui montrent pourquoi aucune des
deux propriétés n’implique l’autre.

- **Le code de workflow doit être déterministe.** Chaque tâche de workflow
  donne à un worker l’historique de l’exécution, et le SDK exécute de nouveau
  la fonction de workflow depuis le début sur cet historique. Cela se produit
  sur un autre worker, après un redémarrage, après un déploiement et tout au
  long d’un workflow de longue durée. La relecture appelle la fonction de
  workflow, pas les activités ; elle doit donc effectuer les mêmes appels
  durables dans le même ordre chaque fois qu’elle voit le même historique. Ne
  lisez pas l’horloge, des nombres aléatoires, des caches vivants ni le réseau
  dans le code de workflow. Utilisez plutôt les utilitaires sûrs à la relecture
  du SDK, les [effets de bord](../features/side-effects.md) et les activités ;
  consultez [Contraintes des workflows](./workflow-constraints.md).

- **Le code d’activité doit être idempotent.** La même activité logique peut
  s’exécuter plusieurs fois. Un échec, un délai d’expiration dépassé ou la perte
  d’un worker consomme une tentative, et le Server en démarre une autre si la
  [politique de relance](../polyglot/activity-options.md#default-attempts) le
  permet. C’est un comportement normal, pas une erreur. Le Server enregistre
  au plus un résultat pour chaque activité, mais le corps d’une activité peut
  démarrer plusieurs fois avant que le Server ne voie le compte rendu retenu.
  Utilisez l’identifiant d’exécution d’activité comme clé d’idempotence,
  écrivez dans une cible nommée par le workflow, ou utilisez une opération qui
  peut être répétée sans danger ; consultez
  [Contraintes des activités](./activity-constraints.md).

- **L’historique enregistre les résultats ; la relecture ne réexécute pas les
  effets de bord.** Le Server écrit chaque étape durable, comme une activité
  terminée, un temporisateur déclenché, un signal reçu ou un effet de bord
  enregistré, sous forme d’événement d’historique typé. La relecture lit cet
  historique et rend les résultats enregistrés à la fonction de workflow ; elle
  ne replanifie pas les activités, les temporisateurs ni les signaux. Les
  événements d’historique sont enregistrés exactement une fois, même quand le
  transport sous-jacent a livré le travail plusieurs fois.

Ensemble, le déterminisme et l’idempotence permettent à un workflow de se
poursuivre à travers les déploiements, les redémarrages de workers et les
relances sans perdre sa progression et sans dupliquer ses effets externes.

[Garanties d’exécution et idempotence](./execution-guarantees.md) énonce le
contrat exact pour la relecture, la nouvelle livraison, l’expiration des baux
et l’historique exactement une fois.
[Limites structurelles](./structural-limits.md) liste les limites de taille et
de nombre que le Server impose à chaque exécution.
