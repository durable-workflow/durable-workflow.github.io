---
sidebar_position: 4
title: Den eigenen HTTPS-Endpunkt aufrufen
description: Einen HTTP-Dienst oder eine Serverless-Funktion aus einem Workflow verwenden, über eine Aktivität oder mit einer Anfrage, die der Server selbst sendet.
tags:
  - serverless
  - http
keywords:
  - aufrufbarer Transportadapter
  - Webhook
  - Lambda
  - DW_INVOCABLE_CARRIERS_PATH
  - HTTP-Handler für Aktivitäten
---

# Den eigenen HTTPS-Endpunkt aufrufen {#invocable-http-carrier}

**Normalerweise rufen Sie ihn aus einer
[Aktivität](../defining-workflows/activities.md) auf.** Ihr Worker sendet die
Anfrage mit dem HTTP-Client, den Sie kennen, und behält die Zugangsdaten bei
sich. Wiederholungen und Zeitlimits kommen aus den Optionen der Aktivität. Dafür
brauchen Sie nichts von dieser Seite.

Im Rest dieser Seite geht es um einen anderen Fall: **Sie möchten dafür keinen
Worker betreiben,** zum Beispiel weil der Code eine Serverless-Funktion ist.
Dann sendet der Server die Anfrage selbst.

## So funktioniert es {#service-call-invocable-carriers}

1. Wer den Server betreibt, listet die Adressen auf, die er aufrufen darf.
2. Sie registrieren den Endpunkt als
   [Service-Operation](./service-operations.md).
3. Ein Workflow ruft die Operation auf und wartet wie bei jedem anderen Schritt
   auf das Ergebnis.

Ein Workflow kann die Adresse nie selbst wählen. Er nennt nur die Operation.

### 1. Die Adresse erlauben {#allow-the-address}

Schreiben Sie eine Datei, und setzen Sie `DW_INVOCABLE_CARRIERS_PATH` auf dem
Server auf ihren Pfad:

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

Der Server sendet den Wert von `DW_BILLING_CARRIER_TOKEN` als Bearer-Token.
`namespaces` listet auf, wer den Endpunkt verwenden darf. Die Adresse muss
öffentlich sein und ein gültiges Zertifikat haben. Die Einstellungen für private
Adressen, Signaturen und Größenlimits stehen in der
[Server-Referenz](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers).

### 2. Die Operation registrieren {#register-the-operation}

Folgen Sie dem Abschnitt [Die Zieloperation
veröffentlichen](./service-operations.md#publish-the-target-operation), und
verwenden Sie in der letzten Anfrage diese Werte:

```json
{
  "operation_name": "charge",
  "operation_mode": "sync",
  "handler_binding_kind": "invocable_http",
  "handler_binding": {"carrier": "billing-http", "handler": "billing.charge-card"},
  "deadline_policy": {"timeout_seconds": 60}
}
```

Schlägt der Aufruf mit `invocable_carrier_unavailable` fehl, steht der Name aus
`carrier` nicht in der Datei des Servers, oder der Namespace fehlt in der Liste
dort.

### 3. Die Anfrage beantworten {#answer-the-request}

Anfrage und Antwort haben eine feste Form und enthalten
[Avro](./avro-value-protocol.md)-Werte. Das Python SDK hat dafür eine Funktion:

```python
from durable_workflow import lambda_invocable_activity_handler


def charge_card(order: str, cents: int) -> str:
    return f"charged {cents} for {order}"


# AWS Lambda calls this for each request.
handler = lambda_invocable_activity_handler({"billing.charge-card": charge_card})
```

Für ein anderes Web-Framework gibt es `handle_invocable_http_request`. Die
Funktion nimmt den Body der Anfrage entgegen und gibt Status, Header und Body
der Antwort zurück. Siehe [ihre
Referenz](https://python.durable-workflow.com/reference/invocable/).

- **Prüfen Sie das Token,** bevor Sie die Funktion aufrufen. Sie selbst tut das
  nicht.
- **Dieselbe Anfrage kann zweimal kommen,** wenn eine Antwort verloren geht.
  Daran, dass `task.idempotency_key` in der Anfrage gleich ist, erkennen Sie
  das.

Für andere Sprachen beschreiben die
[JSON-Schemas](../platform-protocol-specs.md) beide Formen.

## Siehe auch {#related-surfaces}

- [Einen Workflow in einem anderen Namespace aufrufen](./service-operations.md)
- [Große Werte](../features/external-payload-storage.md)
