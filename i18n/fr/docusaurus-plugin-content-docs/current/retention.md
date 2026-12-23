---
title: Rétention et archivage
description: Comment le Durable Workflow Server élague l’historique des exécutions clôturées selon la rétention de l’espace de noms, comment protéger des exécutions en les archivant, et comment exporter des historiques complets avant leur élagage.
tags:
  - retention
  - history
  - operations
keywords:
  - rétention de l’historique
  - élagage des workflows
  - archiver des exécutions de workflow
  - export d’historique
  - passe de rétention
---

# Rétention et archivage {#retention-and-archive}

Le Server conserve l’historique de chaque exécution dans sa base de données
jusqu’à ce que la politique de rétention de l’espace de noms l’élague. Trois
outils décident de la durée de vie de l’historique :

1. **La rétention** élague les détails des exécutions clôturées plus
   anciennes que la période de rétention de l’espace de noms.
2. **L’archivage** marque les exécutions clôturées que la rétention ne doit
   jamais élaguer.
3. **L’export** copie l’historique d’une exécution hors du Server, pour une
   trace qui survit à la base de données.

## Ce que le Server élague {#what-the-server-prunes}

Chaque espace de noms a un mode de rétention :

| Mode | Effet |
| --- | --- |
| `bounded`, avec `retention_days` de 1 à 365 | Les exécutions clôturées plus anciennes que la date limite peuvent être élaguées. Les nouveaux espaces de noms utilisent `DW_HISTORY_RETENTION_DAYS`, 30 par défaut. |
| `forever` | La rétention n’élague rien dans l’espace de noms. |

La passe de maintenance du Server élague les exécutions éligibles chaque
minute, les plus anciennes en premier, jusqu’à 1 000 exécutions par espace de
noms et par minute. Une exécution clôturée exactement à la date limite n’est
pas encore éligible. La passe s’interrompt tant que le Server refuse du
nouveau travail sous la pression du stockage.

L’élagage supprime les détails d’une exécution en une seule transaction : ses
événements d’historique, ses tâches, ses exécutions et tentatives
d’activité, ses commandes, ses mises à jour, ses signaux, ses messages, ses
temporisateurs, ses mémos, ses attributs de recherche, ses liens, ses échecs
et son résumé d’exécution. Il conserve les lignes de l’exécution et de
l’instance, marquées avec `details_pruned_at`, avec le statut terminal de
l’exécution ainsi que son entrée et sa sortie racines. Une fois le résumé
supprimé, l’exécution n’apparaît plus dans les listes de workflows. Le Server
libère aussi les références de
[charges utiles externes](./features/external-payload-storage.md#replay-retention-and-cleanup)
de l’exécution, et supprime un objet dès que plus rien d’autre ne le détient.

Une passe ignore une exécution et en indique la raison :

| Raison | Signification |
| --- | --- |
| `namespace_retention_forever` | L’espace de noms conserve l’historique indéfiniment. |
| `run_not_terminal` | L’exécution est encore ouverte. |
| `run_archived` | L’exécution est archivée. |
| `detached_activity_still_open` | Une activité abandonnée de l’exécution est encore en cours. |
| `external_payload_cleanup_unavailable`, `external_payload_storage_binding_unavailable` | Le Server ne peut pas régler l’une des références de charges utiles externes de l’exécution. |
| `run_not_found` | Aucune exécution de ce type n’existe dans l’espace de noms. |

## Modifier la rétention {#change-retention}

```bash
dw namespace:update orders-prod --retention=90
```

La modification s’applique immédiatement, **y compris aux exécutions déjà
clôturées**. Si vous raccourcissez la durée, d’anciennes exécutions peuvent
disparaître une minute plus tard. Si vous l’allongez, les exécutions supprimées
ne reviennent pas.

Pour tout conserver, utilisez `--retention-mode=forever` à la place de `--retention=7` dans le plan ci-dessous.

### Voir d’abord l’effet {#preview-and-apply-a-retention-change}

Demandez un plan avant de raccourcir la durée. Il ne change rien :

```bash
dw namespace:retention-plan orders-prod --retention=7 --json > plan.json
```

| Dans la réponse | Signification |
| --- | --- |
| `retroactive` | `true` quand la nouvelle durée est plus courte : des exécutions déjà clôturées peuvent alors être supprimées |
| `changes.newly_eligible` | Combien il y en a, avec cinq exemples au plus |
| `exclusions` | Ce qui reste malgré tout, par exemple les exécutions archivées et ouvertes |
| `policy_revision`, `plan_revision` | Vous en avez besoin pour l’étape suivante |

Un nombre accompagné de `complete: false` est un minimum, car le Server a cessé
de compter.

Appliquez ensuite exactement ce plan. Le fichier contient les deux révisions :

```bash
dw namespace:retention-apply orders-prod --plan-file=plan.json --confirm-retroactive-pruning
```

| Refusé avec | Que faire |
| --- | --- |
| `retention_policy_revision_stale` | Quelqu’un a modifié l’espace de noms. Demandez un nouveau plan |
| `retention_plan_revision_mismatch` | Vous avez envoyé d’autres valeurs que celles du plan |
| `retention_pruning_confirmation_required` | Regardez quelles exécutions seraient supprimées, puis ajoutez `--confirm-retroactive-pruning` |

Le plan n’est pas une liste figée. Les exécutions qui se clôturent ou deviennent
assez anciennes plus tard sont supprimées elles aussi.

## Exécuter une passe de rétention {#run-a-retention-pass}

`GET /api/system/retention`, ou `dw system:retention-status`, affiche la
politique, la date limite et les exécutions éligibles.
`POST /api/system/retention/pass`, ou `dw system:retention-pass`, exécute
immédiatement une passe, pour au plus 100 exécutions, et rapporte le
résultat de chaque exécution sous la forme `pruned`, `skipped` avec une
raison, ou `error`. Les deux routes nécessitent un identifiant
d’administrateur.

:::warning Les ID d’exécution explicites contournent la vérification de l’âge

Une passe qui reçoit des `run_ids` élague chacune de ces exécutions
clôturées, même lorsqu’elle est plus récente que la période de rétention.
Examinez chaque cible comme une opération destructive, et omettez `run_ids`
pour le nettoyage ordinaire fondé sur l’âge.

:::

## Archiver des exécutions clôturées {#archive-closed-runs}

L’archivage marque une exécution clôturée comme conservée. Les passes de
rétention l’ignorent, qu’il s’agisse de la passe automatique ou d’une passe
explicite, et l’archivage ne supprime rien.

Envoyez `POST /api/workflows/{workflowId}/archive` pour l’exécution
courante, ou `POST /api/workflows/{workflowId}/runs/{runId}/archive` pour une
exécution choisie, avec une `reason` facultative. La forme CLI est
`dw workflow:archive <workflow-id> --reason=<text>`. Le Server :

- archive une exécution terminée avec succès, échouée, annulée ou arrêtée de
  force, et définit son `archived_at` ;
- refuse une exécution ouverte avec `rejected_run_not_closed` ;
- répond `archive_not_needed` pour une exécution déjà archivée.

Il n’existe pas de désarchivage. Une exécution archivée reste définitivement
dans la base de données ; n’utilisez donc pas l’archivage comme verrou
temporaire pendant un export ; passez plutôt l’espace de noms en `forever`
dans ce cas.

## Conserver l’historique au-delà de la rétention de la base de données {#keeping-history-beyond-database-retention}

Choisissez où vivra l’historique dont vous avez besoin avant de vous fier à
la rétention :

| Besoin | Option | Conséquence pour le stockage et le nettoyage |
| --- | --- | --- |
| Conserver l’historique récent dans le Server | Rétention bornée, de 1 à 365 jours | Les exécutions clôturées peuvent être élaguées après la date limite. Exportez plus tôt si vous avez besoin d’une trace plus longue. |
| Conserver tout l’historique d’un espace de noms | Mode de rétention `forever` | L’historique reste dans la base de données jusqu’à ce que vous remettiez l’espace de noms en rétention bornée. |
| Conserver certaines exécutions clôturées | Les archiver | La rétention ne les élague jamais. Il n’existe pas de désarchivage. |
| Conserver une trace indépendante plus longue | Exporter chaque exécution clôturée avec les octets de ses charges utiles externes | Votre application est responsable de la planification, de la vérification, du contrôle d’accès et de la suppression finale de la copie. Il n’existe pas d’exportateur continu intégré. |

`forever` et l’archivage conservent les lignes dans la base de données
principale au lieu de les déplacer vers un stockage moins coûteux. Prévoyez
l’historique accumulé, les octets des charges utiles, les index, les
sauvegardes et le temps de restauration. Un export d’historique permet la
relecture et l’investigation ; ce n’est pas une sauvegarde de base de
données, et une exécution ne peut pas être reprise à partir du seul fichier.

### Exporter avant l’élagage {#export-before-pruning}

1. **Établissez une fenêtre sûre.** Exportez bien avant la fin de la période
   de rétention, en laissant du temps pour les relances, les pannes et un
   arriéré de vérification. Pour un premier export ou avant de raccourcir la
   rétention, passez l’espace de noms en `forever` et ne rétablissez la
   politique précédente qu’une fois les copies vérifiées.
2. **Inventoriez les exécutions clôturées.** Fixez une borne supérieure en
   UTC et sélectionnez les exécutions clôturées avant elle. Incluez les
   exécutions échouées, annulées, arrêtées de force et poursuivies en
   continue-as-new, car une instance peut avoir plusieurs exécutions.
   Enregistrez pour chacune l’espace de noms, l’ID de workflow, l’ID
   d’exécution et l’heure de clôture, et suivez chaque page de résultats.
   Consultez [Sélectionner et exporter des exécutions du Server](#selecting-and-exporting-server-runs).
3. **Exportez chaque exécution sélectionnée** avec la route ou la commande
   ciblant une exécution précise, et non l’exécution qui se trouve être
   courante au moment où la tâche s’exécute.
4. **Vérifiez la copie stockée.** Relisez-la depuis la destination. Vérifiez
   l’identité de l’exécution, la version du schéma, la dernière séquence
   d’historique, la somme de contrôle d’intégrité et toute signature. Exigez
   `history_complete: true` et `workflow.details_state: retained` ; consultez
   [Reconnaître l’export d’une exécution élaguée](#recognizing-an-export-of-a-pruned-run).
5. **Conservez les octets externes.** Un export conserve les références de
   charges utiles externes, pas les objets.
   `dw workflow:history-archive <workflow-id> <run-id> <directory>` écrit à
   la place une [archive vérifiée et autonome](./polyglot/cli-reference.md#workflow-history-archive) :
   il copie chaque objet référencé sous le verrou de sauvegarde du Server et
   vérifie les octets, et l’archive reste lisible après l’élagage de
   l’exécution.
6. **Faites le rapprochement avant le nettoyage.** Comparez l’inventaire aux
   copies vérifiées, et alertez en cas d’exécutions manquantes, de
   vérification échouée et d’arriéré proche de la date limite. Ne faites
   avancer le point de reprise de l’export que lorsque chaque exécution est
   prise en compte, et ne remplacez jamais une copie complète vérifiée par un
   export ultérieur incomplet.

:::warning L’élagage est irréversible

Un export effectué après l’élagage ne peut pas reconstruire les événements
supprimés, et une exécution quitte les listes de workflows une fois son
résumé élagué. Conservez l’inventaire établi avant le nettoyage, et
examinez les lacunes à partir d’une copie de restauration.

:::

### Reconnaître l’export d’une exécution élaguée {#recognizing-an-export-of-a-pruned-run}

Un export indique si les détails de l’exécution ont été conservés :

| Champ | Exécution conservée | Exécution élaguée |
| --- | --- | --- |
| `workflow.details_state` | `retained` | `pruned` |
| `workflow.details_pruned_at` | `null` | Moment où l’élagage a été validé, en UTC |
| `history_complete` | `true` pour une exécution clôturée | `false` |
| `dedupe_key` | La clé de l’export | La même clé suivie de `:details-pruned:{details_pruned_at}` |

Une exécution élaguée conserve son statut terminal. Sa `dedupe_key` ne
correspond jamais à celle de l’export effectué avant l’élagage ; une archive
qui déduplique par clé ne remplace donc pas la copie complète par la copie
vide. Traitez `history_complete: false` ou `details_state: pruned` comme un
export échoué, et conservez la copie précédente.

### Sélectionner et exporter des exécutions du Server {#selecting-and-exporting-server-runs}

La liste des workflows prend en charge les comparaisons sur `CloseTime` dans
son paramètre `query`. Cet exemple sélectionne un intervalle UTC fixe,
semi-ouvert :

```bash
curl --fail-with-body --get "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --data-urlencode "query=CloseTime >= '2026-10-01T00:00:00Z' AND CloseTime < '2026-10-02T00:00:00Z'" \
  --data-urlencode "page_size=200"
```

Lisez les champs `workflow_id`, `run_id` et `closed_at` de chaque entrée dans
`workflows`. Répétez la requête avec `next_page_token` jusqu’à ce que la
réponse renvoie `next_page_token: null`. Ne filtrez pas uniquement sur
`status=completed`, qui manque les exécutions échouées et les autres
exécutions clôturées, et gardez la fenêtre inchangée pendant la pagination.

Exportez et stockez chaque exécution sélectionnée :

```bash
curl --fail-with-body "$DURABLE_WORKFLOW_SERVER_URL/api/workflows/$WORKFLOW_ID/runs/$RUN_ID/history/export" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --output "$RUN_ID.candidate.json"
```

`dw workflow:history-export <workflow-id> <run-id> --output-file=<path>` fait
la même chose. Une exécution qui contient une chaîne de causes d’échec
d’activité ne s’exporte que dans
l’[enveloppe d’historique portable](./failures-and-recovery.md#cause-chain-export).
Une fois chaque copie vérifiée, rétablissez la politique de rétention voulue.

## Voir aussi {#see-also}

- [Stockage externe des charges utiles](./features/external-payload-storage.md)
- [Tests : relecture avant déploiement](./testing.md#replay-before-deployment)
