---
sidebar_position: 4
title: Appeler votre propre point de terminaison HTTPS
description: Utilisez un service HTTP ou une fonction serverless depuis un workflow, par une activité ou par une requête que le Server envoie lui-même.
tags:
  - serverless
  - http
keywords:
  - transporteur invocable
  - webhook
  - lambda
  - DW_INVOCABLE_CARRIERS_PATH
  - gestionnaire HTTP d’activité
---

# Appeler votre propre point de terminaison HTTPS {#invocable-http-carrier}

**En général, appelez-le depuis une
[activité](../defining-workflows/activities.md).** Votre worker envoie la
requête avec le client HTTP que vous connaissez et garde les identifiants. Les
relances et les délais viennent des options de l’activité. Pour cela, rien n’est
nécessaire sur cette page.

Le reste de cette page concerne un autre cas : **vous ne voulez pas exécuter de
worker pour cela,** par exemple parce que le code est une fonction serverless.
C’est alors le Server qui envoie la requête.

## Fonctionnement {#service-call-invocable-carriers}

1. L’opérateur du Server liste les adresses que celui-ci peut appeler.
2. Vous enregistrez le point de terminaison comme [opération de
   service](./service-operations.md).
3. Un workflow appelle l’opération et attend le résultat, comme pour toute autre
   étape.

Un workflow ne peut jamais choisir l’adresse. Il nomme seulement l’opération.

### 1. Autoriser l’adresse {#allow-the-address}

Écrivez un fichier et donnez son chemin à `DW_INVOCABLE_CARRIERS_PATH` sur le
Server :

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

Le Server envoie la valeur de `DW_BILLING_CARRIER_TOKEN` comme jeton bearer.
`namespaces` liste qui peut utiliser le point de terminaison. L’adresse doit
être publique et avoir un certificat valide. La [référence du
Server](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
présente les réglages pour les adresses privées, les signatures et les limites
de taille.

### 2. Enregistrer l’opération {#register-the-operation}

Suivez la section [Publier l’opération
cible](./service-operations.md#publish-the-target-operation), avec ces valeurs
dans la dernière requête :

```json
{
  "operation_name": "charge",
  "operation_mode": "sync",
  "handler_binding_kind": "invocable_http",
  "handler_binding": {"carrier": "billing-http", "handler": "billing.charge-card"},
  "deadline_policy": {"timeout_seconds": 60}
}
```

Si l’appel échoue avec `invocable_carrier_unavailable`, le nom indiqué dans
`carrier` ne figure pas dans le fichier du Server, ou l’espace de noms ne figure
pas dans sa liste.

### 3. Répondre à la requête {#answer-the-request}

La requête et la réponse ont une forme fixe et contiennent des valeurs
[Avro](./avro-value-protocol.md). Le SDK Python a une fonction pour cela :

```python
from durable_workflow import lambda_invocable_activity_handler


def charge_card(order: str, cents: int) -> str:
    return f"charged {cents} for {order}"


# AWS Lambda calls this for each request.
handler = lambda_invocable_activity_handler({"billing.charge-card": charge_card})
```

Pour un autre framework web, `handle_invocable_http_request` prend le corps de
la requête et renvoie le statut, les en-têtes et le corps de la réponse.
Consultez [sa
référence](https://python.durable-workflow.com/reference/invocable/).

- **Vérifiez le jeton** avant d’appeler la fonction. Elle ne le fait pas.
- **La même requête peut arriver deux fois** quand une réponse se perd. Utilisez
  `task.idempotency_key` dans la requête pour vous en apercevoir.

Pour les autres langages, les [schémas JSON](../platform-protocol-specs.md)
décrivent les deux formes.

## Voir aussi {#related-surfaces}

- [Appeler un workflow dans un autre espace de noms](./service-operations.md)
- [Grandes valeurs](../features/external-payload-storage.md)
