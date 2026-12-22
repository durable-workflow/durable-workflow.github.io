---
sidebar_position: 4
title: Aufrufbarer HTTP-Transportadapter
description: Der auf Aktivitäten begrenzte invocable_http-Transportadapter war eine Handler-Zuordnung von PHP Server 2.x, die der native Server ablehnt. Verwenden Sie stattdessen aufrufbare Transportadapter für Service-Aufrufe oder einen gewöhnlichen Aktivitäts-Worker.
tags:
  - external-execution
  - invocable-carrier
  - worker-protocol
keywords:
  - aufrufbarer Transportadapter
  - invocable_http
  - externe Executor-Konfiguration
  - DW_INVOCABLE_CARRIERS_PATH
  - HTTP-Aktivitäts-Handler
  - externe Task-Eingabe-Envelope
  - externe Task-Ergebnis-Envelope
---

# Aufrufbarer HTTP-Transportadapter {#invocable-http-carrier}

## Aufrufbare Transportadapter für Service-Aufrufe {#service-call-invocable-carriers}

Ab Release 3.68.0 sendet der native Server selbst Anfragen an aufrufbare
Transportadapter, und zwar für **Service-Aufrufe**: Namespace-übergreifende
Service-Operationen, deren Katalogbindung `handler_binding_kind: invocable_http`
lautet. Der Betreiber führt die einzigen Endpunkte, die der Server erreichen
darf, in einer Datei `durable-workflow.invocable-carriers.config` auf, die
`DW_INVOCABLE_CARRIERS_PATH` benennt. Jeder Transportadapter führt die
Ziel-Namespaces auf, die ihn nutzen dürfen:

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

Der Ziel-Namespace veröffentlicht eine Operation, deren `handler_binding` den
Transportadapter benennt, zum Beispiel
`{"carrier": "billing-http", "handler": "billing.reconcile-ledger"}`.
Workflow-Code oder ein Client ruft dann diese Operation auf. Nachdem der Aufruf
zugelassen ist, sendet der Server dem Transportadapter einen `POST` mit einer
`external-task-input`-Envelope für `activity_task`, und die
`external-task-result`-Envelope des Transportadapters schließt den Aufruf ab
oder lässt ihn fehlschlagen. Workflow-Eingaben liefern nie einen Endpunkt.

Auf Releases vor 3.68.0 oder wenn die Bindung keinen konfigurierten
Transportadapter benennt, schlägt ein Aufruf aus Workflow-Code mit
`invocable_carrier_unavailable` fehl, und ein Client-Aufruf bleibt `accepted`.
Die Regeln für Ziele, TLS, Geheimnisse, Zustellung und Grenzen beschreibt der
Abschnitt
[Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
in der Server-Referenz. Wie Sie eine Operation veröffentlichen und sie aus
Workflow-Code in Go, PHP, Python oder Rust aufrufen, steht unter
[Namespace-übergreifende Service-Aufrufe](./service-operations.md).

## Ein Aktivitäts-Worker, der Ihren HTTP-Dienst aufruft {#activity-worker-that-calls-your-http-service}

Soll die Arbeit ein Aktivitätsschritt im Workflow bleiben, betreiben Sie einen
gewöhnlichen Aktivitäts-Worker mit dem Go-, PHP-, Python-, Rust- oder TypeScript-SDK.
Registrieren Sie eine Aktivität, deren Code Ihren HTTP-Dienst aufruft, und
betreiben Sie den Worker auf der Task-Queue, auf der der Workflow die Aktivität
plant. Der Worker pollt den Server wie jeder andere Worker, die eigene
Wiederholungsrichtlinie und die Timeouts der Aktivität gelten, und die
Zugangsdaten des Dienstes bleiben beim Worker. Siehe
[Aktivitätsoptionen in den SDKs](./activity-options.md).

## Verwandte Oberflächen {#related-surfaces}

- [Namespace-übergreifende Service-Aufrufe](./service-operations.md): wie Sie
  die Service-Operationen veröffentlichen und aufrufen, die native
  Transportadapter für Service-Aufrufe ausführen.
- [Invocable carriers](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)
  in der Server-Referenz: die native Datei `DW_INVOCABLE_CARRIERS_PATH` und
  ihre Regeln.
- [Oberfläche für externe Ausführung](./external-execution.md): die
  transportneutrale Produktgrenze, die dieser Transportadapter implementiert.
- [Aufrufbarer PHP-Aktivitäts-Handler](./invocable-php-handler.md): die PHP-Hilfe,
  mit der ein HTTPS-Endpunkt Eingabe-Envelopes liest, Aktivitäts-Callables
  aufruft und die strukturierten Ergebnis-Envelopes ausgibt, die ein
  Transportadapter erwartet.
- [Externer Nutzlastspeicher](../features/external-payload-storage.md): wie zu
  große Anfrage- oder Ergebnisnutzlasten an einen konfigurierten Treiber
  ausgelagert und als prüfbare Referenz-Envelope in denselben Eingabe- und
  Ergebnisschemas dargestellt werden.
