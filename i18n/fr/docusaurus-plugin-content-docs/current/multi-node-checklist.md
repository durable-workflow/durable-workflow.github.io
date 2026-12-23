---
sidebar_position: 13.5
title: Liste de contrôle multi-nœuds
description: Ce qu’il faut vérifier avant d’exécuter plusieurs nœuds Durable Workflow Server, notamment le volume partagé des charges utiles, le débit des planifications et les limites par nœud.
tags:
  - server
  - deployment
  - operations
---

# Liste de contrôle multi-nœuds {#multi-node-checklist}

Lisez cette page avant d’exécuter un deuxième nœud Server. Avec plusieurs
nœuds, l’API reste disponible quand l’un d’eux s’arrête. Ils ne démarrent pas
les planifications plus vite, et ils ont besoin d’un même volume de charges
utiles, accessible à chaque nœud.

Si un seul nœud répond à vos besoins, gardez la
[configuration à un nœud](./deployment.md#single-node-production).

## Avant d’ajouter un nœud {#before-you-add-a-node}

| Vérification | Si vous l’omettez | Référence |
| --- | --- | --- |
| Tous les nœuds utilisent une même base MySQL ou PostgreSQL externe. | SQLite ne sert qu’un seul nœud. | [Petits clusters](./deployment.md#small-clustered-deployments) |
| Tous les nœuds montent le même volume sur `/app/storage`. | Un nœud ne peut pas lire les charges utiles externes qu’un autre nœud a stockées. | [Vérifier le volume](#check-the-payload-volume) |
| Tous les nœuds ont les mêmes `DW_AUTH_TOKEN`, jetons par rôle et `DW_SERVER_KEY`. | Un jeton fonctionne sur un nœud et échoue sur un autre. Avec des clés de serveur différentes, un nœud refuse le jeton de page qu’un autre nœud a fourni pour une liste de planifications. | [Jetons](./polyglot/server-config-reference.md#authentication), [clé de serveur](./polyglot/server-config-reference.md#server-identity-and-mode) |
| Chaque nœud a son propre `DW_SERVER_ID`. Sa valeur par défaut est le nom d’hôte. | Vous ne pouvez pas savoir quel nœud a répondu. | [Configuration du Server](./polyglot/server-config-reference.md#server-identity-and-mode) |
| La base de données autorise quatre connexions par nœud, y compris pour les nœuds qui coexistent pendant une mise à niveau. | Des nœuds ne parviennent pas à se connecter pendant une mise à niveau. | [Budgets de connexions](./deployment.md#sql-connection-budgets) |
| Le répartiteur de charge vérifie `GET /api/ready` et autorise les longs polls. Il n’a pas besoin de sessions persistantes. | Le trafic atteint un nœud qui a perdu sa base de données, ou les polls en attente sont coupés. | [Timeouts des polls](./deployment.md#worker-long-poll-timeout-budgets) |
| Vous avez un plan pour les versions qui modifient le schéma de la base de données. | Ces mises à niveau arrêtent tous les nœuds : en ajouter n’évite donc pas l’interruption. | [Mises à niveau progressives](./rolling-upgrades.md) |

## Vérifier le volume des charges utiles {#check-the-payload-volume}

Le Server stocke les
[charges utiles externes](./features/external-payload-storage.md) sous forme de
fichiers, et `local` est son seul pilote de stockage. Les workers peuvent
atteindre n’importe quel nœud par le répartiteur de charge ; chaque nœud doit
donc voir les mêmes fichiers. Si votre plateforme ne peut pas partager un
volume entre des nœuds, exécutez un seul nœud.

`dw storage:test` ne vérifie pas ce point. La commande ne teste que le nœud qui
répond ; elle réussit donc sur chaque nœud, même quand chacun a son propre
volume. Écrivez un fichier sur un nœud et cherchez-le sur chacun des autres :

```bash
docker exec server-a touch /app/storage/shared-check
docker exec server-b ls /app/storage/shared-check
docker exec server-a rm /app/storage/shared-check
```

Si la deuxième commande indique que le fichier n’existe pas, les nœuds ne
partagent pas de volume. Si la politique de stockage d’un espace de noms
désigne un autre répertoire avec `--uri`, vérifiez aussi ce répertoire.

Sans volume partagé, une charge utile stockée par un nœud ne peut pas être
récupérée via un autre. L’autre nœud répond `404` avec
`external_payload_not_found`, ou `409` avec
`external_payload_storage_binding_unavailable`.

Sur Kubernetes, le [chart Helm](./deployment.md#helm-chart-for-kubernetes)
refuse d’exécuter plus d’un réplica tant que vous n’avez pas défini
`native.storage.existingClaim`. Le claim doit autoriser l’accès
`ReadWriteMany`.

## Ce que des nœuds supplémentaires n’accélèrent pas {#what-more-nodes-dont-speed-up}

**Planifications.** Chaque nœud cherche les planifications échues, mais un seul
nœud à la fois peut les démarrer. Dans notre test sur Server 3.73.0 avec
PostgreSQL 17, un nœud a démarré environ 90 planifications par seconde et trois
nœuds ensemble en ont démarré environ 54. Chaque planification a tout de même
démarré une fois par occurrence. Si de nombreuses planifications arrivent à
échéance au même moment, étalez leurs horaires. Consultez
[Taille des passages et rafales](./features/schedules.md#pass-size-and-bursts).

**Temporisateurs.** Chaque nœud traite les temporisateurs et les planifications
dans la même boucle. Pendant qu’un nœud traite de nombreuses planifications
échues, les temporisateurs qu’il déclencherait attendent.

**Réveil d’un worker.** Un worker qui interroge le nœud où arrive un nouveau
travail le reçoit immédiatement. Sur tout autre nœud, le poll trouve le travail
à sa prochaine lecture de la base de données, normalement en moins de 250 ms.

## Ce que chaque nœud compte pour lui-même {#what-each-node-counts-for-itself}

Ces limites ne sont pas partagées ; le total du cluster augmente donc avec le
nombre de nœuds :

- **Polls en attente.** `DW_WORKER_LONG_POLL_MAX_CONCURRENT` et
  `DW_QUERY_TASK_POLL_MAX_CONCURRENT` limitent un seul nœud.
- **Échecs d’authentification.** Chaque nœud compte les échecs d’une adresse
  cliente et répond `429` après 30 en une minute. `DW_AUTH_FAILURE_LIMIT`
  modifie ce nombre. Derrière un répartiteur de charge, définissez
  `DW_TRUSTED_PROXIES` avec son adresse. Sinon, tous les clients partagent un
  même compteur, car le nœud ne voit que le répartiteur de charge.

## Ce que tout le Server partage {#what-the-whole-server-shares}

Un identifiant de workflow appartient à un seul espace de noms sur l’ensemble
du Server, quel que soit le nombre de nœuds que vous exécutez. Si un autre
espace de noms utilise déjà l’identifiant, le démarrage est refusé avec
`workflow_id_reserved_in_namespace`. Si plusieurs équipes partagent un Server,
donnez des préfixes différents à leurs identifiants. Consultez
[Choisir un identifiant fourni par l’appelant](./defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id).

## Voir aussi {#see-also}

- [Petits clusters](./deployment.md#small-clustered-deployments)
- [Découvrir ce qu’un Server prend en charge](./polyglot/discover-server-support.md)
- [Supervision](./monitoring.md)
