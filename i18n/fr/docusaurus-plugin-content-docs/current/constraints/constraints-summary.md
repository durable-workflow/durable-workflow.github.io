---
sidebar_position: 4
description: Ce que le code de workflow et le code d’activité peuvent faire, en un seul tableau.
---

# Résumé des contraintes {#constraints-summary}

| Contrainte | Code de workflow | Code d’activité |
| --- | --- | --- |
| Entrées-sorties réseau, fichier et base de données | Interdites | Autorisées |
| État global ou statique modifiable | Interdit | Autorisé |
| Nombres aléatoires et nouveaux UUID | Uniquement via les utilitaires sûrs à la relecture du SDK ou un effet de bord | Autorisés |
| Lecture de l’horloge système | Uniquement via l’horloge sûre à la relecture du SDK, quand il en a une | Autorisée |
| Mise en pause du thread ou blocage de la boucle d’événements | Interdits ; utilisez un temporisateur durable | Autorisés, dans les limites des délais d’expiration de l’activité |
| Démarrage de threads, de goroutines ou de tâches non attendues | Interdit ; utilisez les utilitaires de parallélisme et de sélection du SDK | Autorisé |
| Journalisation | Via le journaliseur du SDK qui tient compte de la relecture, quand il en a un | Autorisée |
| Effets de bord externes | À déplacer dans des activités | Autorisés quand leur répétition est sans danger |

Le code de workflow doit être déterministe, car le SDK reconstruit l’état d’un
workflow en rejouant son historique : il exécute de nouveau la fonction de
workflow, pas ses activités. Si la fonction effectue des appels durables
différents lors de la relecture, le SDK ne peut pas les faire correspondre à
l’historique enregistré et la tâche de workflow échoue. La fonction de workflow
n’a pas besoin d’être idempotente ; le déterminisme est l’exigence de la
relecture.

Les activités doivent être idempotentes, car la même activité peut s’exécuter
plusieurs fois. Quand une tentative échoue, dépasse un délai d’expiration ou
perd son worker, le Server en démarre une autre si la
[politique de relance](../polyglot/activity-options.md#default-attempts) le
permet. C’est un comportement normal, pas une erreur. Rendre l’activité ou sa cible externe
sûre à répéter, avec une clé d’idempotence, une cible nommée par le workflow
ou une opération qui peut être répétée sans danger, empêche une deuxième
exécution de produire un deuxième effet.

Consultez [Contraintes des workflows](./workflow-constraints.md) pour les
utilitaires sûrs à la relecture de chaque SDK,
[Workflows idempotents et déterministes](/docs/constraints/idempotent-vs-deterministic/)
pour des exemples qui distinguent les deux propriétés, et
[Garanties d’exécution et idempotence](./execution-guarantees.md) pour le
contrat qui sous-tend ces termes.
