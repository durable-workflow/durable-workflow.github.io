---
sidebar_position: 5
description: Die Grenzen pro Lauf, die der Durable Workflow Server für ausstehende Arbeit, Payloads, Memo, Suchattribute, Historientransaktionen und Anfragegröße durchsetzt, ihre Einstellungen und wie jede Ablehnung gemeldet wird.
---

# Strukturelle Grenzen {#structural-limits}

Strukturelle Grenzen beschränken, was ein einzelner Workflow-Lauf auf einmal
halten oder schreiben kann. Sie schützen den Server vor unbegrenztem Fan-out,
übergroßen Payloads und aufgeblähten Metadaten. Der Server prüft jede Grenze
dort, wo die Arbeit eintrifft, bevor er etwas aufzeichnet, und meldet eine
Ablehnung mit einer maschinenlesbaren Grenzart, dem aktuellen Wert und der
konfigurierten Grenze.

## Grenzen und Einstellungen {#limits-and-settings}

| Grenzart | Standard | Einstellung | Was sie begrenzt |
| --- | --- | --- | --- |
| `pending_activity_count` | 2.000 | `DW_V2_LIMIT_PENDING_ACTIVITIES` | Ausstehende oder laufende Aktivitäten eines Laufs |
| `pending_child_count` | 1.000 | `DW_V2_LIMIT_PENDING_CHILDREN` | Offene Kind-Workflows eines Laufs |
| `pending_timer_count` | 2.000 | `DW_V2_LIMIT_PENDING_TIMERS` | Ausstehende Timer eines Laufs |
| `pending_signal_count` | 5.000 | `DW_V2_LIMIT_PENDING_SIGNALS` | Empfangene Signale, die der Lauf noch nicht angewendet hat |
| `pending_update_count` | 500 | `DW_V2_LIMIT_PENDING_UPDATES` | Angenommene Updates, die der Lauf noch nicht abgeschlossen hat |
| `payload_size` | 2 MiB | `DW_V2_LIMIT_PAYLOAD_SIZE_BYTES` | Einen serialisierten Payload |
| Verschachtelung eines Payloads | 1.024 Ebenen | Fest | Ineinander liegende Listen und Maps in einem Payload |
| `memo_size` | 256 KiB | `DW_V2_LIMIT_MEMO_SIZE_BYTES` | Die kodierte Memo-Map eines Laufs |
| `history_transaction_size` | 5.000 Ereignisse | `DW_V2_LIMIT_HISTORY_TRANSACTION_SIZE` | Historienereignisse, die ein Workflow-Task-Abschluss schreibt |
| `history_transaction_bytes` | 128 MiB | `DW_V2_LIMIT_HISTORY_TRANSACTION_BYTES` | Historien-Bytes, die ein Workflow-Task-Abschluss schreibt; der Standard ist das Vierfache der Größengrenze für Abschlüsse |
| `history_transaction_rows` | 20.000 | `DW_V2_LIMIT_HISTORY_TRANSACTION_ROWS` | Zeilen, die ein Workflow-Task-Abschluss schreibt |
| Größe einer Parallelgruppe | 1.000 | Fest | Mitglieder einer Parallelgruppe |

Ein Wert von `0` oder darunter schaltet die jeweilige Grenze ab. Memo und Suchattribute haben außerdem die unten
beschriebenen festen Obergrenzen.

Ein Lauf hat keine feste Obergrenze für Ereignisse in der Historie, aber jeder Schritt
eines langen Laufs dauert länger. Der Server empfiehlt
[Continue-as-new](../features/continue-as-new.md) bei 5.000 Ereignissen
(`DW_V2_CONTINUE_AS_NEW_EVENT_THRESHOLD`) oder bei 5 MiB Historie
(`DW_V2_CONTINUE_AS_NEW_SIZE_BYTES_THRESHOLD`). Am besten setzen Sie nach einer
festen Zahl von Schritten fort; siehe
[Historienbudget](../features/continue-as-new.md#history-budget).

## Durchsetzung {#enforcement}

### Ausstehende Aktivitäten, Kind-Workflows und Timer {#pending-activities-children-and-timers}

Wenn ein Workflow-Task-Abschluss eine Aktivität, einen Kind-Workflow oder einen
Timer planen würde, während der Lauf die Grenze bereits erreicht hat, lehnt der
Server den gesamten Abschluss mit `422`, `reason: "structural_limit_exceeded"`,
`limit_kind`, `current_value` und `configured_limit` ab. Nichts aus diesem
Abschluss wird aufgezeichnet. Ein erneutes Abspielen des Tasks erzeugt dieselben
Befehle, daher wiederholt sich die Ablehnung: Halten Sie den Fan-out begrenzt,
zum Beispiel indem Sie Elemente in Stapeln verarbeiten und auf jeden Stapel
warten, bevor Sie den nächsten planen, oder indem Sie Arbeit in Kind-Workflows
verlagern.

### Ausstehende Signale und Updates {#pending-signals-and-updates}

Ein Signal an einen Lauf, der bereits `pending_signal_count` empfangene Signale
hält, wird mit `409` und `reason: "structural_limit_exceeded"` abgelehnt. Ein
Update an einen Lauf, der `pending_update_count` angenommene Updates hält, wird
mit `structural_limit_exceeded`, `structural_limit_kind`,
`structural_limit_value` und `structural_limit_configured` abgewiesen. Der Lauf
bleibt offen, und der Aufrufer kann es erneut versuchen, sobald der Workflow
aufgeholt hat.

Ein abgelehntes Signal oder Update, das mit einer `request_id` gesendet wurde,
behält diese Ablehnung: Die Wiederverwendung des Schlüssels liefert die
ursprüngliche Ablehnung, auch wenn inzwischen wieder Kapazität frei ist.
Verwenden Sie für einen neuen Versuch einen neuen Schlüssel. Siehe
[Befehlsschlüssel](../polyglot/server-api-reference.md#command-keys).

Lassen Sie weniger als etwa 4.900 [Nachrichten eines Nachrichtenstroms](../features/message-streams.md) auf
einen Lauf warten. Ein Go-Workflow kann alle in einem Task lesen und schreibt für jede ein
Ereignis, und ein Abschluss kann höchstens 5.000 Ereignisse schreiben
(`history_transaction_size`).

### Payload-Größe {#payload-size}

`payload_size` begrenzt einen serialisierten Payload, standardmäßig auf 2 MiB:

- Ein Signal, dessen Argumente über der Grenze liegen, wird mit `409` und
  `structural_limit_exceeded` abgelehnt, und ein Update wird mit
  `structural_limit_exceeded` abgewiesen.
- Ein Aktivitätsergebnis über der Grenze lässt die Aktivität ohne Wiederholung
  fehlschlagen, mit `failure_category = structural_limit`.
- Jeder Anfragetext ist zusätzlich durch `DW_MAX_PAYLOAD_BYTES` begrenzt, daher
  wird ein Start oder ein Befehlsargument, das größer ist, an der
  [Anfragegrenze](#server-request-boundary-limits) abgelehnt.

Um innerhalb der Grenze zu bleiben, speichern Sie große Daten an anderer Stelle
und übergeben eine Referenz, wie es
[Daten übergeben](../defining-workflows/passing-data.md#keep-payloads-small)
beschreibt, oder aktivieren Sie den
[externen Nutzlastspeicher](../features/external-payload-storage.md) für den
Namespace. Das SDK lädt dann Payloads oberhalb des Schwellenwerts des Namespace
hoch und zeichnet einen überprüfbaren Referenzumschlag in der Historie auf,
sodass die Grenze die Referenz misst, nicht die Bytes.

### Memo-Größe {#memo-size}

Das Memo eines Laufs hat feste Obergrenzen: höchstens 100 Schlüssel, jeder Wert
kodiert bis zu 10.240 Bytes und insgesamt 65.536 Bytes. `memo_size` misst die
kodierte Map einschließlich der Schlüssel und kann die Gesamtgrenze nur
verschärfen. Beim Standardwert von 256 KiB greift zuerst die feste
Gesamtgrenze.
Ein Wert darf höchstens 24 Listen und Maps ineinander enthalten.

Ein Start oder ein `upsert_memo`-Befehl aus Workflow-Code wird gegen das Memo
geprüft, das der Schreibvorgang am Lauf hinterlassen würde, bevor etwas
geschrieben wird. Ein Memo über `memo_size` wird mit `422`,
`reason: "structural_limit_exceeded"` und `limit_kind: "memo_size"` abgelehnt;
eines, das eine feste Obergrenze verletzt, wird mit `422` und
`workflow_memo_validation_failed` abgelehnt. Siehe [Memo](../features/memo.md).

### Größe einer Historientransaktion {#history-transaction-size}

Ein Workflow-Task-Abschluss schreibt die Historienereignisse, Bytes und Zeilen
aller seiner Befehle in einer Transaktion. Ein Abschluss, der eine der Grenzen
für Historientransaktionen überschreitet, wird mit `409`,
`reason: "history_transaction_limit_exceeded"`, `limit_kind`, `current_value`
und `configured_limit` abgelehnt, und nichts daraus wird aufgezeichnet.
Ereignisse, die beim Replay gelesen werden, zählen nicht; nur neue Ereignisse
zählen.

Das fängt einen Workflow ab, der Tausende Operationen in einem Task plant.
Verarbeiten Sie große Stapel in begrenzten Teilen, sodass jeder Teil von einem
eigenen Workflow-Task aufgezeichnet wird.

### Größe von Suchattributen {#search-attribute-size}

Suchattribute haben feste Obergrenzen: höchstens 100 Attribute pro Lauf,
String-Werte bis 2.048 Zeichen, Keyword- und Keyword-Listen-Werte bis 255
Zeichen und insgesamt 65.536 Bytes. Beim Start ist jeder Schlüssel auf
`DW_MAX_SEARCH_ATTRIBUTE_KEY_LENGTH` Bytes (128) und jeder String-Wert auf
`DW_MAX_SEARCH_ATTRIBUTE_VALUE_BYTES` (2.048) begrenzt. Ein Namespace kann
höchstens `DW_MAX_SEARCH_ATTRIBUTES` benutzerdefinierte Attribute (100)
registrieren.

Ein Start oder ein `upsert_search_attributes`-Befehl wird geprüft, bevor etwas
geschrieben wird, und ein ungültiger Wert wird mit `422` und den fehlerhaften
Feldern abgelehnt. Siehe [Suchattribute](../features/search-attributes.md).

## Was an einer Grenze mit einem Lauf passiert {#failure-taxonomy}

Der Lauf bleibt offen. Lehnt der Server die Schritte eines Workflow-Tasks wegen einer
Grenze ab, meldet der Worker den Task als fehlgeschlagen und nennt die Grenze und das, was
der Task gebraucht hätte. Der Server versucht es von selbst erneut, und
[der Lauf sagt, was nicht stimmt](../monitoring.md#invalid-step). Jeder Versuch braucht
genauso viel. Korrigieren Sie deshalb den Workflow-Code, zum Beispiel mit kleineren
Stapeln. Der Lauf geht dann von dort weiter, wo er steht.

Anders ist es bei einem Aktivitätsergebnis über der Payload-Grenze: Es lässt die Aktivität
mit `failure_category = structural_limit` fehlschlagen, und der Workflow erhält das wie
jeden anderen Aktivitätsfehlschlag.

## Grenzen an der Server-Anfragegrenze {#server-request-boundary-limits}

Der Server begrenzt außerdem jede HTTP-Anfrage vor allen oben genannten
Prüfungen. Ein Anfragetext über `DW_MAX_PAYLOAD_BYTES` (2 MiB) wird mit `413`
und `reason: "payload_too_large"` abgelehnt, und Feldgrenzen wie die
[Workflow-ID mit 128 Zeichen](../defining-workflows/starting-workflows.md#choosing-a-caller-supplied-id)
werden mit `422` abgelehnt. Die aktuellen Werte werden unter `limits` in
`GET /api/cluster/info` veröffentlicht. Siehe die
[Server-Anfragereferenz](../polyglot/server-config-reference.md#server-request-boundary-limits)
und die [Feldgrenzen für Worker-Befehle](../polyglot/server-config-reference.md#native-worker-command-name-limits).

### Größe eines Workflow-Task-Abschlusses {#workflow-task-completion-size}

Ein Workflow-Task-Abschluss darf das 16-Fache von `DW_MAX_PAYLOAD_BYTES` groß
sein, standardmäßig 32 MiB, und der Server veröffentlicht den genauen Wert als
`limits.max_workflow_task_completion_bytes`. Ein größerer Abschluss wird mit
`413` und `limit_kind: "workflow_task_completion_bytes"` abgelehnt, bevor etwas
aufgezeichnet wird. Die Argumente jedes Befehls müssen weiterhin die
Payload-Grenze einhalten. Wie ein Abschluss innerhalb der Grenze bleibt, beschreibt
[Größe eines Workflow-Task-Abschlusses](../polyglot/server-config-reference.md#workflow-task-completion-size).
