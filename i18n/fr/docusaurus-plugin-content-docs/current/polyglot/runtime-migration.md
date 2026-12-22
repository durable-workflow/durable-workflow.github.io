---
title: "Déplacer les charges entre runtimes"
tags:
  - migration
  - operations
  - polyglot
---

# Déplacer les charges entre runtimes {#moving-between-runtimes}

Dirigez les nouveaux démarrages vers la destination pendant que les exécutions existantes se terminent à la source. Cette procédure couvre des runtimes indépendants en mode service. Un export d’historique conserve des preuves, mais ne transfère pas une exécution active issue de Server. L’[import embedded v2](./embedded-to-server.md#phase-e-import-eligible-embedded-v2-runs) accepte uniquement les sources embedded éligibles.

## Choisir la destination {#paths}

| Déplacement | Préparation de la destination |
| --- | --- |
| Server autohébergé vers un autre Server autohébergé | Déployez la destination avec sa propre base autoritative, son stockage de payloads et ses identifiants. Suivez le [guide de déploiement](../deployment.md). |
| PHP Server 2.x vers le Server actuel | [Quitter PHP Server 2.x](#php-server-2). |

## Quitter PHP Server 2.x {#php-server-2}

PHP Server 2.x s’est arrêté à la version 2.11.8 et ne reçoit plus de correctifs de sécurité. Son image contient une version de Laravel aux vulnérabilités connues. Tant que vous n’avez pas migré, bloquez toutes les requêtes `/storage/*` en amont et lisez l’[avis de sécurité](https://github.com/durable-workflow/server/blob/3f21b754418ffea5e786f2bd48481a35c92ab1a2/docs/security/retired-php-server-2026-11-13.md).

Vous avez deux possibilités :

- **Le laisser se vider.** Démarrez le Server actuel à côté, envoyez-y les nouveaux workflows et arrêtez l’ancien quand sa dernière exécution est terminée. La suite de cette page décrit cette méthode.
- **Reprendre sa base de données.** `upgrade-takeover` convertit la base de PHP Server 2.11.8 pour le Server actuel. La commande prend en charge SQLite, MySQL 8.0 et PostgreSQL 17. Arrêtez d’abord tous les processus PHP et faites une sauvegarde : la restaurer est le seul moyen de revenir en arrière. Entraînez-vous d’abord sur une copie. Le [guide de reprise](%%artifact.serverTakeoverRunbookUrl%%) donne les commandes et la liste de ce qui est refusé.

Le Server actuel n’a ni Redis, ni worker de file, ni ordonnanceur, ni commande d’initialisation, et il n’accepte pas les signatures HMAC. Donnez plutôt un [jeton](./server.md#authentication) à vos clients et à vos workers.

### Paramètres de Server 2.x qui bloquent le démarrage {#settings-that-stop-the-start}

Retirez ces paramètres de l’environnement avant de démarrer le Server actuel. Si l’un d’eux a une autre valeur que sa valeur par défaut, le Server refuse de démarrer et nomme le paramètre. La [référence du Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#settings-native-refuses) liste les valeurs acceptées.

| Domaine | Paramètres |
| --- | --- |
| Rôles des processus | `DW_MODE`, `DW_SERVER_PROCESS_CLASS`, `DW_SERVER_TOPOLOGY_SHAPE`, `DW_TASK_DISPATCH_MODE`, `DW_V2_MULTI_NODE` |
| Connexion | `DW_AUTH_DRIVER=signature`, `DW_AUTH_PROVIDER`, `DW_PRINCIPAL_TOKENS`, `DW_AUTH_BACKWARD_COMPATIBLE=false`, `DW_TRUST_FORWARDED_ATTRIBUTION_HEADERS` |
| Espaces de noms et protocole | `DW_DEFAULT_NAMESPACE`, `DW_WORKER_PROTOCOL_VERSION` |
| Correspondances de gestionnaires d’activité | `DW_EXTERNAL_EXECUTOR_CONFIG_PATH`, `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` |
| Limites des tâches | `DW_WORKFLOW_TASK_MAX_*`, `DW_ACTIVITY_TASK_MAX_*`, `DW_TASK_QUEUE_ADMISSION_OVERRIDES`, `DW_QUERY_TASK_MAX_PENDING_PER_QUEUE` |
| Limites des espaces de noms | `DW_NAMESPACE_MAX_*`, `DW_NAMESPACE_HARD_MAX_*`, `DW_NAMESPACE_ADMISSION_OVERRIDES`, `DW_NAMESPACE_DURABLE_*` |
| Limites des services | `DW_SERVICE_BOUNDARY_*`, `DW_MAX_NEXUS_OPERATIONS_PER_CALLER`, `DW_MAX_OPERATION_NAME_LENGTH` |
| Stockage | `DW_EXTERNAL_PAYLOAD_S3_BUCKET`, `DW_STORAGE_CONNECTION`, `DW_SERIALIZER`, `DW_V2_LEGACY_SCHEDULE_STORAGE_TIMEZONE`, `DW_WORKFLOW_MEMO_MIGRATION_RECOVERY` |
| Compatibilité des workers | `DW_V2_NAMESPACE`, `DW_V2_CURRENT_COMPATIBILITY`, `DW_V2_SUPPORTED_COMPATIBILITIES`, `DW_V2_COMPATIBILITY_*`, `DW_V2_PIN_TO_RECORDED_FINGERPRINT`, `DW_V2_FLEET_VALIDATION_MODE` |
| Moteur et métriques | `DW_V1_ENABLED`, `DW_V2_LIMIT_COMMAND_BATCH_SIZE`, `DW_V2_TASK_REPAIR_REDISPATCH_AFTER_SECONDS`, `DW_V2_TASK_REPAIR_SCAN_LIMIT`, `DW_V2_TASK_REPAIR_FAILURE_BACKOFF_MAX_SECONDS`, `DW_METRICS_PROMETHEUS_*`, `DW_METRICS_WORKFLOW_TASK_FAILURE_TYPE_LIMIT`, `DW_EXPOSE_PACKAGE_PROVENANCE` |

### Déplacer une correspondance de PHP Server 2.x {#moving-a-php-server-2x-mapping}

Retirez `DW_EXTERNAL_EXECUTOR_CONFIG_PATH` et `DW_EXTERNAL_EXECUTOR_CONFIG_OVERLAY` avant de démarrer le Server natif. Pour garder le point de terminaison HTTPS, passez-le sur un transporteur d’appels de service :

- Copiez le transporteur dans le fichier des transporteurs. Les transporteurs et les `auth_refs` utilisent les mêmes noms de champs que dans `durable-workflow.external-executor.config`. Ajoutez `namespaces` et définissez `auth_ref` sur le transporteur lui-même, car le fichier des transporteurs n’a ni `defaults`, ni `mappings`, ni surcharges.
- Utilisez une référence d’authentification `env`, `token_file` ou `hmac_sha256`. Le Server natif refuse `profile`, `mtls` et `signed_headers`.
- Publiez une opération de service pour chaque ancienne correspondance. Placez le `handler` de la correspondance dans le `handler_binding` de l’opération, et appelez l’opération depuis le workflow au lieu de planifier une activité.

Le point de terminaison continue de recevoir une enveloppe `external-task-input` et de renvoyer une enveloppe `external-task-result`.

### Déplacer une release Helm {#moving-a-helm-release}

Le chart 5.12.0 est le dernier à pouvoir exécuter PHP Server 2.x avec `runtime: php`. Passez d’abord la release au Server actuel avec le chart 5.x, puis mettez à niveau vers le chart 6.

## Préparer les deux runtimes {#prepare}

Consignez chaque endpoint source, espace de noms, ID d’instance et d’exécution, file de tâches, types de workflow/activity et dépendances du stockage de payloads. Conservez une voie de récupération testée pour le stockage autohébergé. Vérifiez la version et les capacités réelles de la destination, les identifiants par rôle, les workers enregistrés et les types annoncés.

## Basculer les nouveaux démarrages par petits groupes {#cutover}

1. Exécutez la destination et ses workers à côté de la source. Terminez une exécution canari identifiée de manière unique, avec des activités et résultats représentatifs. Isolez ses effets du travail métier réel.
2. Inventoriez tous les producteurs de démarrages : appels applicatifs, planifications, adaptateurs webhook/bridge et appels de service. Choisissez un point de bascule pour une famille de workflows. Coordonnez les pauses de planifications et leur enregistrement à destination pour éviter de lancer la même occurrence sur les deux runtimes.
3. Dirigez les nouveaux démarrages de cette famille vers la destination. Conservez dans l’application l’endpoint et l’espace de noms ayant accepté chaque workflow. Réutiliser une clé métier sur un autre runtime ne fournit pas de déduplication entre runtimes.
4. Dirigez signaux, approbations, mises à jour, requêtes, annulations et lectures de résultats/historique vers le runtime propriétaire de l’exécution. Gardez les workers, files, timers, identifiants et accès aux payloads de la source. Changer l’URL du client ne déplace ni le travail accepté ni ses baux d’activité.
5. Vérifiez résultats et échecs avant de déplacer la famille suivante. Si le résultat d’un démarrage est incertain à cause du transport, résolvez-le sur le runtime d’origine avant de le soumettre ailleurs. Une exécution longue qui n’atteint jamais un état terminal n’est pas drainée.

## Conserver les preuves avant le retrait {#preserve-evidence}

Exportez l’historique à conserver, notamment chaque exécution de continuation nécessaire, les octets originaux des payloads et les codecs. Vérifiez intégrité et exhaustivité avec un consommateur compatible et conservez l’identité exacte du producteur. Le [guide d’export et de replay](../testing.md#service-sdk-replay) explique les contrôles distincts. Les exports d’audit ne rendent pas les exécutions Server éligibles à l’import d’état actif.

Vérifiez le producteur qui sert réellement l’export. Suivez la [qualification séparée du producteur HTTP et de l’image Server](https://github.com/durable-workflow/server/issues/692). Les anciens bundles avec pertes restent invalides. Ne modifiez ni nombres ni sommes de contrôle pour forcer leur acceptation, et ne détruisez pas la source autoritative tant que les preuves requises sont indisponibles ou invérifiables.

## Retirer la source en dernier {#retire-source}

Confirmez l’absence d’exécutions non terminales appartenant à la source dans tous les espaces de noms concernés et toutes les pages de listes. Incluez parents/enfants en attente et exécutions créées par les producteurs restants. Un endpoint sain, une première page vide ou des métriques indisponibles ne prouvent pas l’absence de travail ouvert. Confirmez qu’aucun appelant, callback ou worker ne dépend encore de la source et que les archives requises sont lisibles.

Le déprovisionnement supprime les données actives et les identifiants et n’est pas une pause avec reprise.

## Revenir sur le routage sans déplacer les exécutions {#rollback}

Renvoyez les démarrages futurs uniquement vers une source saine et compatible. Les exécutions déjà acceptées par la destination y restent et ont besoin de ses workers et du routage de leurs commandes jusqu’à leur état terminal. Conservez les deux registres de propriété et évitez les démarrages en double. Ne restaurez pas un ancien stockage sur un état accepté plus récent et ne réactivez pas une seconde copie de l’exécution.
