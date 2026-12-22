---
sidebar_position: 6
title: Appariement et distribution des tâches
description: Comprendre comment Durable Workflow affecte les tâches durables prêtes aux workers, des réveils d'interrogation longue aux déploiements dédiés au rôle d'appariement.
tags:
  - worker-protocol
  - task-queues
  - operations
  - dispatch
keywords:
  - appariement des tâches
  - distribution des tâches
  - rôle d'appariement
  - découverte des tâches prêtes
  - réveil de file
---

# Appariement et distribution des tâches {#task-matching-and-dispatch}

Utilisez ce guide pour comprendre comment Durable Workflow trouve le travail
prêt, l'affecte à des workers compatibles et fait évoluer ce chemin
d'affectation au-delà du modèle « chaque nœud interroge tout ». C'est le
contrat sous-jacent aux interrogations des tâches de workflow et d'activité,
aux réveils des files et aux déploiements dédiés au rôle d'appariement.

L'idée centrale est que Durable Workflow sépare deux responsabilités :

- l'historique durable et l'état des tâches restent dans la base de données ;
- l'appariement décide quel worker vivant reçoit la prochaine tâche admissible.

## Responsabilités du rôle d'appariement {#what-the-matching-role-does}

Le rôle d'appariement est responsable de :

- découvrir les tâches de workflow et d'activité prêtes ;
- restreindre l'ensemble admissible par espace de noms, connexion, file et
  famille de compatibilité ;
- présenter les tâches à un seul worker à la fois ;
- convertir une prise en charge réussie en bail avec expiration ;
- conserver la tâche si la prise en charge échoue, et une tâche de workflow si
  son bail expire ou si son worker disparaît ;
- appliquer, quand le bail d'une activité expire, sa
  [politique de nouvelle tentative](./activity-options.md#default-attempts) :
  une nouvelle tentative s'il en reste une, un échec sinon ;
- rendre visibles aux opérateurs les états de réveil et du travail en attente.

L'appariement ne remplace ni l'historique durable, ni la relecture du workflow,
ni l'exécution des tâches. Il décide qui pourra exécuter la prochaine tâche.

## Appariement HTTP dans le serveur {#in-server-http-matching}

Dans les déploiements de serveur autonome, les workers externes accèdent au
même contrat d'appariement via le protocole worker :

- `POST /api/worker/workflow-tasks/poll`
- `POST /api/worker/activity-tasks/poll`

## Découverte des tâches prêtes {#ready-task-discovery}

Le rôle d'appariement recherche les tâches durables réellement prêtes maintenant :

- le type de tâche correspond au demandeur (`workflow` ou `activity`) ;
- la tâche est dans l'état `ready` ;
- la date `available_at` de la tâche est atteinte ;
- les filtres d'espace de noms, de file, de connexion et de compatibilité correspondent toujours ;
- les interrogations d'activités exigent aussi un type d'activité annoncé correspondant.

Les réveils d'interrogation longue accélèrent le traitement sans en garantir
la correction. Si le signal de réveil manque ou est retardé, la tâche devient
tout de même visible par interrogation durable. Un échec de réveil doit
augmenter la latence, pas bloquer définitivement le travail.

## Prise en charge, bail et contre-pression {#claim-lease-and-backpressure}

L'appariement ne fait qu'offrir une possibilité. La propriété commence quand
un worker prend la tâche avec succès et reçoit un bail.

Ce bail donne à Durable Workflow son comportement de contre-pression :

- un worker détient la tâche jusqu'au renouvellement, à la finalisation, à la
  libération ou à l'expiration du bail ;
- un worker défaillant ou périmé ne retient pas définitivement la tâche ;
- une tâche de workflow est livrée de nouveau après l'expiration de son bail ;
  une activité n'obtient une autre tentative que si sa politique de nouvelle
  tentative le permet ;
- les workers incompatibles ne volent pas le bail ; ils reçoivent un rejet explicite.

Le travail reposant sur des baux, la pression sur les files apparaît sous
forme de retard, de baux périmés ou de relivraisons répétées, plutôt que de
pertes invisibles en mémoire.

## Partitionnement des files {#queue-partitioning}

Les principales primitives de partitionnement sont :

- l'**espace de noms** pour les frontières entre locataires ou environnements ;
- la **connexion** et la **file** pour les frontières de routage du travail ;
- la **famille de compatibilité** pour la sûreté du routage par marqueur de compatibilité ;
- les **filtres de types d'activités** pour les workers n'exécutant que certaines activités.

Utilisez des files distinctes pour renforcer l'isolation, disposer de pools de
workers indépendants ou définir des budgets aval différents. Utilisez les
familles de compatibilité lorsqu'une même file doit rester active pendant un
déploiement ou un retour arrière sans que le travail en cours ne dérive vers
des exécuteurs incompatibles.

## Files d’activité enregistrées {#recorded-activity-queues}

La connexion et la file résolues d’une activité sont enregistrées lors de sa planification. Modifier une classe d’activité, `ActivityOptions`, les options d’activité du SDK PHP ou Python `schedule_activity(..., queue=...)` affecte les activités planifiées ensuite. Les exécutions existantes conservent leur file enregistrée lors des nouvelles tentatives et des réparations. Un worker qui s’inscrit sur une nouvelle file ne déplace pas l’ancien travail. Les exécutions de workflow existantes conservent aussi leur propre file de workflow.

### Changer le routage avec une période de chevauchement {#change-recorded-routing}

1. Démarrez les workers de la nouvelle file dans le bon namespace. Vérifiez leurs types d’activité, leurs slots d’activité positifs et la compatibilité des builds. Gardez les anciens pools de workflows et d’activités disponibles.
2. Déployez le nouveau routage pour le nouveau travail. Conservez du code compatible avec les exécutions existantes et respectez leurs builds épinglés. Une nouvelle file ne migre pas les exécutions enregistrées.
3. Inspectez les exécutions concernées et les deux files. Tenez compte des activités en attente ou sous lease, des nouvelles tentatives disponibles plus tard, des exécutions ouvertes passives, des enfants et des chaînes de continuation qui ont encore besoin des anciens workers. Un compteur de tâches prêtes à zéro ne couvre pas ces dépendances.
4. Retirez les anciens workers uniquement après avoir pris en compte ces dépendances et empêché le nouveau travail d’en créer. Les instantanés actuels ne sont pas une protection atomique du retrait. Si vous ne pouvez pas l’établir, gardez l’ancien pool disponible. [Server #519](https://github.com/durable-workflow/server/issues/519) couvre l’inventaire et le retrait protégés.

### Inspecter et débloquer le travail {#recorded-queue-diagnostics}

Utilisez un identifiant opérateur et le même namespace que l’exécution concernée. Définissez explicitement l’origine, le namespace, l’ancienne file et les IDs du workflow et de l’exécution sélectionnés :

```bash
curl -fsS "$DW_SERVER_URL/api/task-queues/$OLD_QUEUE" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "X-Namespace: $DW_NAMESPACE"
curl -fsS "$DW_SERVER_URL/api/workflows/$WORKFLOW_ID/runs/$RUN_ID/debug" \
  -H "Authorization: Bearer $DW_OPERATOR_TOKEN" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  -H "X-Namespace: $DW_NAMESPACE"
```

Si l’admission côté serveur est disponible et non limitée, la visibilité des files indique `admission.activity_tasks.status: no_active_workers` lorsqu’aucun worker actif et non périmé n’est inscrit sur cette file. La réponse de débogage de l’exécution contient `pending_activities[].queue`, `activity_task_queues` et des constats tels que `pending_activity_queue_without_active_pollers`. Si des workers sont présents mais n’annoncent pas le type d’activité requis, cherchez `pending_activity_type_unsupported`. L’inscription seule ne prouve pas qu’un worker progresse.

La réponse de débogage est un instantané borné d’une exécution, pas un inventaire complet de la file. Elle comprend au plus 25 activités en attente. Les compteurs de file et les instantanés vides ne prouvent pas que du travail concurrent ou futur ne dépend plus de l’ancien pool.

Rétablissez avant l’échéance un worker compatible sur la file **enregistrée**, avec le type d’activité requis et des slots disponibles. Réparer ou redémarrer un worker ne change pas cette file et ne prolonge pas l’échéance totale d’origine. Si ce travail n’est plus souhaité, annulez volontairement l’exécution concernée et réconciliez ses effets externes. Ne modifiez pas les champs de file stockés comme procédure de migration.

Un délai schedule-to-start fini peut expirer pendant qu’une activité attend un worker. Schedule-to-close borne toute l’exécution de l’activité, y compris les délais entre tentatives. Ces limites ne s’appliquent que si elles sont configurées. Leur application ne déplace pas l’activité vers une file active, et rétablir les workers ne réactive pas un timeout déjà terminal. Voir les [timeouts d’activités et de workflows](../features/timeouts.md).

## Points à surveiller par les opérateurs {#what-operators-should-watch}

Utilisez ces interfaces ensemble :

- la visibilité des files de tâches pour la profondeur prête, les
  emplacements actifs et la limitation ;
- la visibilité de la flotte de workers pour les demandeurs actifs ou périmés sur chaque file ;
- `dw system:operator-metrics --json` ou `/api/system/operator-metrics` pour
  le même contrat `matching_role` local au nœud, avec les compteurs actuels de
  retard, de réparation, de workers et de santé du processus répondant ;
- les diagnostics de santé et Waterline pour les tâches défaillantes, les
  baux périmés et les manques de workers compatibles ;
- les contrôles de mise à niveau progressive pendant une fenêtre de
  chevauchement où l'appariement doit bloquer les prises en charge dangereuses.

Si l'âge de la plus ancienne tâche prête augmente alors que des workers
compatibles sont disponibles, le chemin d'appariement ne progresse pas assez
vite. Si les tâches prêtes sont conservées mais qu'aucun worker compatible ne
peut les prendre, il s'agit d'un problème de compatibilité, pas d'une perte
par l'appariement.

## Références associées {#related-references}

- [Protocole worker](/docs/polyglot/worker-protocol) pour les opérations
  d'interrogation, de heartbeat, de finalisation et d'échec.
- [Admission des files de tâches](/docs/polyglot/task-queue-admission) pour
  les budgets d'emplacements, de baux et de distribution au-dessus de l'appariement.
- [Mises à niveau progressives](/docs/rolling-upgrades) pour la procédure de
  déploiement combinant appariement et compatibilité.
- [Référence de configuration de Server](/docs/polyglot/server-config-reference)
  pour `DW_V2_MATCHING_ROLE_QUEUE_WAKE`, les délais d'interrogation et les réglages des réveils.
