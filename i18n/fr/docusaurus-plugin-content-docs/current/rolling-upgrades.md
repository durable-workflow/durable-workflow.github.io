---
sidebar_position: 15
title: Mises à niveau progressives
description: Mettre à niveau progressivement les réplicas natifs de Durable Workflow Server et les workers en autonomie sans interrompre le trafic.
tags:
  - operations
  - upgrades
  - rollouts
  - rollback
keywords:
  - mise à niveau progressive
  - sécurité du déploiement
  - drainage des workers
  - protection du schéma
  - contrat de disponibilité
  - retour arrière
---

# Mises à niveau progressives {#rolling-upgrades}

## Relecture avant un changement de build {#replay-before-changing-builds}

Avant de promouvoir un candidat, relisez des historiques représentatifs ouverts et récemment clôturés avec son code applicatif exact. Avant un retour arrière, relisez les historiques écrits par le nouveau build avec l’ancien artefact. Suivez le [contrôle de relecture](./testing.md#replay-before-deployment) : une cohorte de routage compatible ou une vérification d’intégrité réussie ne prouve pas à elle seule la compatibilité de relecture.

Effectuez une mise à niveau progressive lorsque vous voulez remplacer des réplicas natifs du Server ou des workers sans mettre le déploiement hors ligne. Ce contrat couvre la forme petit cluster du guide des [déploiements auto-hébergés](/docs/deployment) et le chart Helm : deux réplicas natifs du Server ou plus derrière un répartiteur de charge, une base MySQL ou PostgreSQL externe partagée, un volume de payload partagé et des workers dimensionnés indépendamment.

Une mise à niveau progressive est prise en charge lorsque toutes les garanties de cette page sont respectées. En dehors de ce cadre, utilisez plutôt la mise à niveau avec arrêt complet du guide de déploiement.

## Sens d'une mise à niveau progressive ici {#what-rolling-upgrade-means-here}

Une **mise à niveau progressive** remplace les processus un par un, en drainant chacun avant de l’arrêter, pendant que le reste de la flotte continue de servir le trafic. Le résultat est une interruption nulle pour l’ensemble du déploiement, avec une fenêtre de chevauchement bornée pendant laquelle anciens et nouveaux processus coexistent.

Le contrat couvre deux classes de processus, chacune avec sa propre posture de déploiement :

- **Réplicas du Server** : processus natifs du Server. Chacun sert l’API HTTP et exécute ses propres passes de maintenance ; il n’y a donc pas d’ordonnanceur, de worker de file ou de processus d’initialisation séparé à mettre à niveau.
- **Workers** : processus SDK qui interrogent le plan des workers et exécutent les tâches d’activité et de workflow.

Les réplicas du Server et les workers sont mis à niveau indépendamment.

## Règles de coexistence des versions {#compatible-version-skew-rules}

La fenêtre de chevauchement d’une mise à niveau progressive est la période pendant laquelle plus d’une image du Server ou d’un build de worker est actif. La fenêtre doit respecter toutes les règles de cette section.

### Image du serveur {#server-image}

- **Même série mineure native uniquement.** Les versions correctives d’une série mineure native conservent le schéma, si bien que leurs réplicas peuvent servir ensemble une même base. Une version dont les notes annoncent un changement de schéma nécessite `schema-upgrade`, qui impose l’arrêt de tous les Servers : utilisez la mise à niveau avec arrêt complet pour cette version. Les réplicas refusent une base dont le schéma ne correspond pas à leur binaire, avec `native_schema_upgrade_required` ou `native_schema_newer_than_binary`.
- **Versions adjacentes du plan de contrôle et du protocole des workers.** Chaque réplica publie ses `control_plane.version` et `worker_protocol.version` prises en charge sur `GET /api/cluster/info`. La plage prise en charge par la nouvelle image doit chevaucher celle de chaque ancien réplica actif. Découvrez la plage avant le déploiement et abandonnez si elle ne chevauche pas.
- **Même configuration.** Gardez identiques sur les anciens et nouveaux réplicas les jetons d’authentification, les codecs de payload, la connexion à la base et le volume de payload.

### SDK worker et identité de build {#worker-sdk-and-build-identity}

- **Les workers étiquettent chaque build.** Tout worker susceptible de participer à une mise à niveau progressive doit s’enregistrer via `POST /api/worker/register` avec un `build_id` stable. La cohorte sans version (`build_id: null`) est la valeur par défaut avant déploiement ; le [guide de déploiement par build-id des workers](/docs/polyglot/worker-build-id-rollout) explique la première transition.
- **Préserver le routage d’origine et qualifier les définitions modifiées.** Une exécution conserve son affectation de build et l’empreinte enregistrée dans `WorkflowStarted`. Le Server natif préfère toujours les workers admissibles ayant la définition enregistrée. S’il n’en reste aucun, un remplaçant avec `workflow_entry_arguments_validation` peut réclamer sous les garde-fous d’origine de namespace, de file, de type, de build et de relecture. Le SDK doit toujours valider l’entrée d’origine et rejouer les commandes validées. Suivez le [routage par définition](./polyglot/worker-compatibility-routing.md#definition-fingerprint-evolution) et la [compatibilité d’entrée](./features/versioning.md#service-sdk-entry-safeguard), et conservez les artefacts de retour arrière jusqu’à ce que la nouvelle voie soit qualifiée.

## Drainage et admission pendant la coexistence {#drain-and-admission-during-the-overlap-window}

Pour garder courte la fenêtre de chevauchement des workers, drainez les anciennes cohortes à mesure que les nouveaux workers se connectent. Utilisez le flux de [déploiement par build-id des workers](/docs/polyglot/worker-build-id-rollout) :

```bash
dw task-queue:drain orders-critical --build-id orders-worker-2026-04-21-z9
```

Le `drain_intent` de la cohorte passe à `draining`. Les workers de ce build terminent le travail en cours mais cessent de réclamer de nouvelles tâches. Attendez que `active_worker_count` et `draining_worker_count` de la cohorte atteignent zéro avant d’arrêter les anciens processus de worker.

Une tâche prête dont la compatibilité requise n’a aucun worker actif est conservée et comptée dans la métrique de backlog `compatibility_blocked_runs`, et le contrôle de santé `worker_compatibility` signale un avertissement. La sécurité du routage ne se transforme jamais silencieusement en perte de tâche ; la garantie d’exécution au moins une fois s’applique toujours après un drainage de routage.

## Disponibilité et transition {#readiness-and-cutover}

Utilisez le contrat de disponibilité — et pas seulement la sonde de vivacité — pour décider quand le trafic est dirigé vers un réplica.

- `GET /api/health` prouve que le processus sert HTTP.
- `GET /api/ready` prouve que le processus peut utiliser sa base et que le schéma correspond à son binaire.
- `GET /api/cluster/info` prouve qu’un client authentifié peut découvrir l’identité du build, le protocole du plan de contrôle, le protocole des workers, les codecs de payload et les capacités du serveur.
- `POST /api/worker/register` prouve que les workers peuvent s’authentifier dans le namespace et la file de tâches attendus.

Séquence de transition pour un réplica du Server :

1. Retirez le réplica de la rotation du répartiteur de charge.
2. Drainez les requêtes HTTP en cours. La plupart des clients réessaient lors d’une réinitialisation de connexion ; les connexions longues (long polls des workers) se reconnectent au reste de la flotte.
3. Arrêtez l’ancien conteneur et démarrez le nouveau avec la nouvelle image.
4. Attendez que `GET /api/ready` renvoie 200 et que `GET /api/cluster/info` annonce la nouvelle identité de build.
5. Remettez le réplica dans la rotation.

Répétez pour un réplica à la fois. Ne mettez pas à niveau le réplica suivant tant que le précédent n’est pas revenu dans la rotation et ne sert pas le trafic correctement. Sur Kubernetes, la mise à jour progressive du chart Helm avec `maxUnavailable: 0` suit le même ordre.

Pour les workers, la transition se fait par cohorte :

1. Connectez la nouvelle cohorte de workers avec un nouveau `build_id`.
2. Vérifiez avec `dw task-queue:build-ids <queue> --json` que les deux cohortes indiquent `rollout_status: "active"` et un `active_worker_count` non nul.
3. Drainez l’ancienne cohorte avec `dw task-queue:drain`.
4. Attendez que `active_worker_count` et `draining_worker_count` de l’ancienne cohorte atteignent zéro.
5. Arrêtez les anciens processus de worker.

## Retour arrière {#rollback}

Planifiez le retour arrière avant de commencer.

- **Retour arrière d’un réplica.** Au sein d’une série mineure native, le schéma ne change pas : revenir en arrière est donc un changement d’image. Remplacez chaque nouveau réplica par l’image précédente, un à la fois, avec la même séquence de transition.
- **Retour arrière du schéma.** Il n’existe pas de rétrogradation de schéma. Après un `schema-upgrade` avec arrêt complet, revenir en arrière signifie restaurer la sauvegarde prise auparavant, ce qui abandonne tout ce qui a été écrit depuis.
- **Retour arrière des workers.** Reprenez la cohorte drainée précédemment, drainez la cohorte défaillante et redimensionnez le build sain connu :

  ```bash
  dw task-queue:resume orders-critical --build-id orders-worker-2026-04-21-z9
  dw task-queue:drain  orders-critical --build-id orders-worker-2026-04-22
  ```

  La reprise efface `drain_intent` et `drained_at`, et tout worker qui envoie des heartbeats sous le `build_id` repris revient à `active` au poll suivant. Les deux appels sont idempotents.

## Vérification opérateur {#operator-verification}

Vérifiez chaque phase du déploiement depuis les surfaces opérateur, pas depuis les journaux.

| Question | Surface |
| --- | --- |
| Le nouveau réplica est-il prêt ? | `GET /api/ready` renvoie 200 ; `GET /api/cluster/info` indique le nouveau build. |
| La compatibilité est-elle saine ? | Dans `GET /api/system/operator-metrics`, `workers.active_workers` et `workers.active_workers_supporting_required` s’accordent sur un nombre non nul de workers compatibles pour le marqueur de compatibilité requis. |
| Le drainage des workers progresse-t-il ? | `dw task-queue:build-ids <queue> --json` montre la baisse de `active_worker_count` et `draining_worker_count` pour la cohorte drainée. |
| Le routage est-il sûr ? | Dans `GET /api/system/operator-metrics`, `backlog.compatibility_blocked_runs` reste proche de zéro ; le contrôle de santé `worker_compatibility` n’est pas à `warning`. |
| Les planifications sont-elles à jour ? | Dans `GET /api/system/operator-metrics`, `schedules.missed` vaut zéro. |
| Des exécutions bloquées s’accumulent-elles ? | Dans `GET /api/system/operator-metrics`, `runs.repair_needed` reste proche de sa référence d’avant déploiement. |

`dw system:operator-metrics --json` expose le même instantané des métriques opérateur dans la console. L’API du serveur et la CLI sont documentées dans l’[Operator Operating Envelope](/docs/operator-operating-envelope).

## Échecs possibles et actions {#failure-modes-and-what-to-do}

| Symptôme | Cause probable | Action |
| --- | --- | --- |
| Le nouveau réplica échoue à `GET /api/ready` avec `native_schema_upgrade_required` | La nouvelle version modifie le schéma | Remettez l’ancienne image sur ce réplica et planifiez une mise à niveau avec arrêt complet et `schema-upgrade`. |
| Le contrôle de santé `worker_compatibility` signale `warning` pendant le déploiement | Le marqueur de compatibilité requis n’a aucun worker actif compatible | Connectez davantage de workers avec un `build_id` compatible ; reprenez une cohorte drainée si le retour arrière est la bonne option. |
| `backlog.compatibility_blocked_runs` augmente | Des tâches attendent un marqueur qu’aucun worker actif ne prend en charge | Comme ci-dessus ; les tâches sont conservées et redistribuées automatiquement dès qu’un worker compatible envoie des heartbeats. |
| `dw task-queue:drain` réussit mais les workers continuent de réclamer des tâches | Le processus du worker n’a pas envoyé de heartbeat depuis le drainage | Attendez un cycle de heartbeat ; si la cohorte reste active, redémarrez le processus du worker pour qu’il prenne en compte l’intention de drainage. |

Si un symptôme ne figure pas dans cette liste, considérez le déploiement comme en échec : cessez d’ajouter de nouveaux processus, drainez les nouvelles cohortes démarrées et restaurez le build précédent avant de poursuivre le diagnostic.

## Références associées {#related-references}

- [Déploiements auto-hébergés](/docs/deployment) pour les formes de déploiement que suppose ce contrat et les mises à niveau de schéma avec arrêt complet.
- [Déploiement par build-id des workers](/docs/polyglot/worker-build-id-rollout) pour les appels de drainage et de reprise par cohorte.
- [Operator Operating Envelope](/docs/operator-operating-envelope) pour le contrat de diagnostic, de files et de reconstruction que les opérateurs lisent à côté des signaux de déploiement.
- [Référence de l’API du serveur](/docs/polyglot/server-api-reference) pour les points d’accès de disponibilité, d’informations sur le cluster et de métriques opérateur utilisés pour vérifier chaque phase du déploiement.
