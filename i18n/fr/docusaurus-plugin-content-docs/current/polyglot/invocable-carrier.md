---
sidebar_position: 4
title: Transporteur HTTP invocable
description: Le transporteur invocable_http réservé aux activités était une correspondance de gestionnaires de PHP Server 2.x que le Server natif refuse. Utilisez à la place les transporteurs invocables d'appels de service ou un worker d'activité ordinaire.
tags:
  - external-execution
  - invocable-carrier
  - worker-protocol
keywords:
  - transporteur invocable
  - invocable_http
  - configuration d'exécuteur externe
  - DW_INVOCABLE_CARRIERS_PATH
  - gestionnaire HTTP d'activité
  - enveloppe d'entrée de tâche externe
  - enveloppe de résultat de tâche externe
---

# Transporteur HTTP invocable {#invocable-http-carrier}

## Transporteurs invocables d'appels de service {#service-call-invocable-carriers}

À partir de la version 3.68.0, le Server natif envoie lui-même les requêtes aux
transporteurs invocables pour les **appels de service** : des opérations de
service entre espaces de noms dont la liaison de catalogue est
`handler_binding_kind: invocable_http`. L'opérateur liste les seuls points de
terminaison que le Server peut atteindre dans un fichier
`durable-workflow.invocable-carriers.config`, désigné par
`DW_INVOCABLE_CARRIERS_PATH`. Chaque transporteur liste les espaces de noms
cibles autorisés à l'utiliser :

```json
{
  "schema": "durable-workflow.invocable-carriers.config",
  "version": 1,
  "auth_refs": {
    "billing-token": {"type": "env", "env": "DW_BILLING_CARRIER_TOKEN"}
  },
  "carriers": {
    "billing-http": {
      "type": "invocable_http",
      "url": "https://carrier.example.com/run",
      "namespaces": ["billing"],
      "auth_ref": "billing-token",
      "timeout_seconds": 30,
      "retry_policy": {"max_attempts": 3, "backoff_seconds": [1, 5]}
    }
  }
}
```

L'espace de noms cible publie une opération dont le `handler_binding` nomme le
transporteur, par exemple
`{"carrier": "billing-http", "handler": "billing.reconcile-ledger"}`.
Le code du workflow ou un client appelle ensuite cette opération. Une fois
l'appel admis, le Server envoie au transporteur un `POST` contenant une
enveloppe `external-task-input` `activity_task`, et l'enveloppe
`external-task-result` du transporteur termine l'appel ou le fait échouer.
L'entrée du workflow ne fournit jamais de point de terminaison.

Sur les versions antérieures à 3.68.0, ou lorsque la liaison ne nomme aucun
transporteur configuré, un appel depuis le code du workflow échoue avec
`invocable_carrier_unavailable`, et un appel client reste `accepted`. Lisez
[Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
dans la référence du Server pour les règles de cible, de TLS, de secrets, de
livraison et de limites, et
[Appels de service entre espaces de noms](./service-operations.md) pour publier
une opération et l'appeler depuis du code de workflow Go, PHP, Python ou Rust.

## Un worker d'activité qui appelle votre service HTTP {#activity-worker-that-calls-your-http-service}

Pour conserver le travail comme étape d'activité du workflow, exécutez un
worker d'activité ordinaire avec le SDK Go, PHP, Python, Rust ou TypeScript. Enregistrez
une activité dont le code appelle votre service HTTP, et exécutez le worker
sur la file de tâches où le workflow planifie l'activité. Le worker interroge
le Server comme n'importe quel autre worker, la politique de nouvelle tentative
et les délais propres à l'activité s'appliquent, et les identifiants du
service restent auprès du worker. Consultez
[Options d’activité selon le SDK](./activity-options.md).

## Interfaces associées {#related-surfaces}

- [Appels de service entre espaces de noms](./service-operations.md) :
  publication et appel des opérations de service qu'exécutent les
  transporteurs d'appels de service natifs.
- [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
  dans la référence du Server : fichier natif `DW_INVOCABLE_CARRIERS_PATH` et
  ses règles.
- [Interface d'exécution externe](./external-execution.md) : frontière produit
  indépendante du transporteur que ce transporteur implémente.
- [Gestionnaire d'activité PHP invocable](./invocable-php-handler.md) : outil
  PHP utilisé par un point de terminaison HTTPS pour analyser les enveloppes
  d'entrée, distribuer les appels d'activité et émettre les enveloppes
  structurées de résultat attendues par un transporteur.
- [Stockage externe des charges utiles](../features/external-payload-storage.md) :
  délégation des charges utiles de requête ou résultat trop volumineuses à un
  pilote configuré, puis représentation sous forme d'enveloppe de référence
  vérifiable dans les mêmes schémas d'entrée et de résultat que le transporteur invocable.
