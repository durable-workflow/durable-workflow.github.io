---
title: Déployer workers et Servers sans interruption
description: Remplacer les workers et les Servers l’un après l’autre pendant que des workflows sont ouverts, garder les anciennes exécutions sur l’ancien code grâce aux identifiants de build, et revenir en arrière en cas de problème.
tags:
  - deployment
  - upgrades
  - workers
  - operations
keywords:
  - mise à niveau progressive
  - identifiant de build
  - retour en arrière
  - vider les workers
---

# Déployer workers et Servers sans interruption {#worker-build-id-rollout}

Un workflow peut rester ouvert pendant des jours. Il y en a donc toujours un qui
a démarré avec l’ancien code. Vous n’avez pas à attendre sa fin. Les workers et
les Servers se remplacent séparément. Si les nouveaux workers utilisent une
nouvelle version du SDK, [mettez d’abord le Server à
niveau](../compatibility.md#runtime-protocol-compatibility).

## Remplacer les workers {#replace-workers}

Ce qu’il vous faut dépend de la modification :

| Le nouveau code | Que faire |
| --- | --- |
| Peut continuer les exécutions de l’ancien code | Remplacez les workers l’un après l’autre |
| Ne le peut pas | [Donnez un identifiant de build à chaque version](#build-ids), pour que les anciennes exécutions restent sur les anciens workers |

**Comment le savoir ?** Lancez une relecture d’exécutions enregistrées avec le
nouveau code avant de le déployer. Voir [Tester la modification avec une
exécution enregistrée](../features/versioning.md#test). Une modification avec un
[marqueur de version](../features/versioning.md) peut continuer les anciennes
exécutions, et vous n’avez alors pas besoin d’identifiants de build.

Dans le premier cas :

1. Démarrez des workers avec le nouveau code à côté des anciens.
2. Arrêtez les anciens workers l’un après l’autre, avec SIGTERM. Le SDK ne prend
   plus de nouvelles tâches et termine celles en cours.
3. Vérifiez qu’une ancienne exécution continue : si elle est bloquée,
   `dw debug workflow <workflow-id>` montre une relecture en échec, et Waterline
   aussi.

Un autre worker reprend ce qu’un worker ne termine pas à temps. Une activité ne
s’exécute à nouveau que si sa [politique de
relance](../defining-workflows/activities.md#options) permet une nouvelle
tentative.

## Garder les anciennes exécutions sur les anciens workers {#build-ids}

Donnez aux workers de chaque version un identifiant de build, par exemple le nom
de la version. Une exécution reste alors sur le build avec lequel elle a
commencé, y compris ses relances et ses workflows enfants.

| SDK | Paramètre |
| --- | --- |
| Go | `BuildID` dans `worker.Config` |
| PHP | `buildId` du `Worker` |
| Python | `build_id` du `Worker` |
| Rust | `.build_id()` sur le `Worker` |
| TypeScript | `buildId` du `Worker` |

Une nouvelle version se déploie alors ainsi :

1. **Démarrez les nouveaux workers** à côté des anciens, avec un nouvel
   identifiant de build. Vérifiez que les deux sont là :

   ```bash
   dw task-queue:build-ids orders
   ```

2. **Envoyez les nouvelles exécutions vers le nouveau build :**

   ```bash
   dw task-queue:promote orders --build-id orders-v2
   ```

3. **Laissez tourner les anciens workers** jusqu’à la fin des anciennes
   exécutions. Demandez au Server si quelque chose en a encore besoin. Il compte
   aussi les exécutions qui ne font qu’attendre :

   ```bash
   dw task-queue:retirement orders --build-id orders-v1
   ```

4. **Retirez l’ancien build** quand il ne reste rien, et arrêtez ses workers
   ensuite. Tant qu’une exécution a besoin du build, le Server refuse :

   ```bash
   dw task-queue:retire orders --build-id orders-v1
   ```

Ne sautez pas l’étape 2. Quand plusieurs builds sont actifs et qu’aucun n’est
choisi, une nouvelle exécution ne reçoit pas d’identifiant de build, et
n’importe lequel des workers peut la prendre. Le Server ne peut pas envoyer un
pourcentage des exécutions vers un build. Pour en essayer un avec quelques
exécutions, donnez-lui sa propre file de tâches.

### Workers sans identifiant de build {#first-cutover-unversioned-to-versioned}

Une exécution qui a commencé sans identifiant de build n’est liée à aucun
worker. Les nouveaux workers la prennent aussi, et elle est bloquée s’ils ne
peuvent pas la relire. Donnez donc d’abord un identifiant de build au code que
vous exécutez déjà :

1. Démarrez des workers avec le même code et l’identifiant de build `orders-v1`,
   envoyez les nouvelles exécutions vers ce build, et arrêtez les workers sans
   identifiant de build.
2. Attendez la fin des exécutions précédentes, ou faites en sorte que la version
   suivante [puisse les continuer](../features/versioning.md). Avec
   `--unversioned` à la place de `--build-id orders-v1`, vous les voyez :

   ```bash
   dw task-queue:retirement orders --unversioned
   ```

3. À partir de là, suivez les étapes ci-dessus.

### Workflows qui ne se terminent jamais {#move-a-chain-at-its-next-continuation}

Un workflow qui se poursuit avec
[continue-as-new](../features/continue-as-new.md) reste lui aussi sur son ancien
build. Pour qu’il passe à ce moment-là au build choisi, indiquez-le dans l’appel
à continue-as-new. Le nouveau code doit comprendre les arguments que transmet
l’ancien.

## Revenir aux anciens workers {#roll-back-a-bad-build}

1. Redémarrez les anciens workers, s’ils ne tournent plus.
2. Envoyez-leur les nouvelles exécutions, et arrêtez le mauvais build :

   ```bash
   dw task-queue:promote orders --build-id orders-v1
   dw task-queue:drain orders --build-id orders-v2
   ```

3. Les exécutions qui ont commencé sur le mauvais build y restent et attendent.
   Corrigez le code, déployez-le sous le même identifiant de build, et levez
   l’arrêt avec `dw task-queue:resume orders --build-id orders-v2`. Ou annulez
   ces exécutions.

`drain` est un arrêt d’urgence : les workers de ce build ne reçoivent aussitôt
plus aucune tâche, et personne d’autre ne les reprend. Ne l’utilisez pas lors
d’un déploiement normal.

Sans identifiants de build, démarrez les anciens workers et arrêtez les
nouveaux. Une exécution qui a déjà franchi une nouvelle étape est alors
[bloquée](../features/versioning.md#blocked-run) jusqu’au retour du bon code. Elle
reprend ensuite d’elle-même.

## Remplacer les Servers {#replace-servers}

Il faut pour cela au moins deux Servers derrière un répartiteur de charge, avec
une seule base de données MySQL ou PostgreSQL. **Lisez d’abord les notes de
version.** Si elles annoncent un nouveau schéma de base de données, tous les
Servers doivent être arrêtés pour la mise à niveau, voir [Mettre le Server à
niveau](../deployment.md#upgrading). Sinon, pour un Server après l’autre :

1. Retirez-le du répartiteur de charge.
2. Arrêtez-le, puis démarrez la nouvelle version avec les mêmes paramètres.
3. Attendez que `GET /api/ready` réponde 200. Cela vérifie aussi que le schéma
   de la base de données convient à cette version.
4. Remettez-le en place.

Les workers se connectent d’eux-mêmes à un autre Server. Le [chart
Helm](../deployment.md#helm-chart-for-kubernetes) effectue ces quatre étapes
pour vous quand il exécute au moins deux Servers.

Pour revenir en arrière, faites de même avec l’ancienne version. Après une mise
à niveau avec un nouveau schéma, ce n’est pas possible : il faudrait restaurer
la sauvegarde faite avant.

## Quand quelque chose attend {#pending-workflow-tasks-by-cohort}

`dw task-queue:build-ids <queue>` énumère chaque build avec ses workers et ses
tâches en attente :

| Vous voyez | Signification | Que faire |
| --- | --- | --- |
| `no_compatible_worker` | Des tâches attendent un build qui n’a pas de worker | Démarrez un worker avec exactement cet identifiant de build |
| `draining` | Quelqu’un a arrêté ce build | `dw task-queue:resume`, si ce n’était pas voulu |
| `stale_only` | Ses workers ne donnent plus signe de vie | Examinez les processus des workers |
| Un Server répond `native_schema_upgrade_required` | Cette version a besoin d’un nouveau schéma | Remettez l’ancienne version, et prévoyez une mise à niveau avec tous les Servers arrêtés |

Une tâche qu’aucun worker ne peut prendre n’est pas perdue. Elle attend, mais
les limites de temps de son workflow continuent de courir.

Les routes derrière ces commandes figurent dans la [référence de
l’API](./server-api-reference.md).
