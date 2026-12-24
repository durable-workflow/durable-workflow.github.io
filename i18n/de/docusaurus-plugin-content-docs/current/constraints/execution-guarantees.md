---
sidebar_position: 4
title: Ausführungsgarantien
description: Was der Server genau einmal aufzeichnet, welche Arbeit zweimal laufen kann, was beim Verlust eines Workers geschieht und welche ID sich als Idempotenzschlüssel eignet.
tags:
  - idempotency
  - retries
  - leases
keywords:
  - genau einmal
  - mindestens einmal
  - Idempotenzschlüssel
  - Ablauf der Lease
---

# Ausführungsgarantien {#execution-guarantees-and-idempotency}

- **Die Historie ist exakt.** Jedes Ergebnis wird einmal aufgezeichnet. Eine
  zweite Meldung für denselben Schritt lehnt der Server ab.
- **Eine Aktivität kann mehrmals laufen.** Ein Worker kann die Arbeit erledigen
  und verloren gehen, bevor er das Ergebnis meldet. Der nächste Versuch macht
  die Arbeit dann noch einmal.

Ihre Aktivitäten müssen also eine Wiederholung vertragen. Um den Rest kümmert
sich der Server.

## Wenn ein Worker verloren geht {#lease-expiry-and-redelivery}

Ein Worker hält einen Task nur für begrenzte Zeit und verlängert diese Zeit,
während er arbeitet. Tut er das nicht mehr, greift der Server ein:

| Der verlorene Worker hatte | Was geschieht |
| --- | --- |
| Einen Workflow-Task | Ein anderer Worker übernimmt ihn und baut den Workflow aus seiner Historie wieder auf. Das verbraucht keine Wiederholungen. |
| Eine Aktivität mit verbleibenden Versuchen | Nach dem Wiederholungsabstand beginnt ein neuer Versuch. |
| Eine Aktivität ohne verbleibende Versuche | Die Aktivität schlägt mit `lease_expired` fehl. Der Workflow erhält den Fehler und schlägt selbst fehl, wenn er ihn nicht behandelt. |

Ohne Wiederholungsrichtlinie hat eine Aktivität [einen
Versuch](../defining-workflows/activities.md#options). Geht ihr Worker verloren,
schlägt sie also fehl. Meldet sich ein Worker ab, während er eine Aktivität
hält, hat das dieselbe Wirkung, mit `worker_deregistered`.

Geben Sie jedem laufenden Worker eine eigene `worker_id`. Registriert
ein zweiter Prozess dieselbe ID, verliert der erste seine Workflow-Tasks, und
der Worker eines SDK beendet sich mit einem Fehler.

## Eine Aktivität gefahrlos wiederholbar machen {#activity-execution-is-at-least-once}

- Übergeben Sie dem anderen System einen Idempotenzschlüssel.
- Schreiben Sie an einen Ort mit festem Namen, etwa in eine Datei, die nach der
  Bestellung benannt ist.
- Verwenden Sie ein Upsert oder eine Tabelle, die sich die erledigten IDs merkt.
- Besser „auf 5 setzen“ als „1 addieren“.

Manches lässt sich nicht gefahrlos wiederholen, eine E-Mail zum Beispiel.
Entscheiden Sie dann, was schlimmer ist: sie zweimal zu senden oder gar nicht.
Soll sie nie zweimal hinausgehen, erlauben Sie nur einen Versuch und behandeln
Sie den Fehler im Workflow.

**Ein Fehler heißt nicht, dass nichts passiert ist.** Ein Worker kann eine Karte
belasten und abstürzen, bevor er das Ergebnis meldet. Der Workflow sieht eine
fehlgeschlagene Aktivität, und die Karte ist belastet.

## Welche ID Sie verwenden {#default-idempotency-surfaces}

| ID | Bezeichnet | Verwendung |
| --- | --- | --- |
| Ausführungs-ID der Aktivität | Eine Aktivität, gleich für alle ihre Versuche | Der übliche Idempotenzschlüssel für ein anderes System |
| Versuchs-ID der Aktivität | Einen Versuch | Nur wenn das andere System die Versuche unterscheiden muss |
| Ein eigener Schlüssel, etwa eine Bestellnummer | Eine Sache in Ihrem Geschäft | Wenn die Arbeit auch dann nicht wiederholt werden darf, wenn Sie einen fehlgeschlagenen Lauf per [Redrive](../failures-and-recovery.md#redrive) fortsetzen, denn dabei bekommt die Aktivität eine neue Ausführungs-ID |
| Workflow-ID | Einen Workflow | [Denselben Workflow nicht zweimal starten](../defining-workflows/starting-workflows.md) |
| Request-ID eines Signals oder Updates | Eine Nachricht | [Erneut senden](../polyglot/server-api-reference.md#command-keys), wenn die Antwort unklar ist |

Wie Sie die IDs in jedem SDK auslesen, steht unter
[Aktivitäten](../defining-workflows/activities.md#idempotency-and-durable-identity).

[Lokale Aktivitäten](../features/local-activities.md) können unabhängig von
ihrer Wiederholungsrichtlinie erneut laufen, wenn der Worker verloren geht,
bevor der Server sie aufgezeichnet hat.
