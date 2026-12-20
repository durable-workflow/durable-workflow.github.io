---
title: Avro-Value-Protokoll
sidebar_label: Avro-Value-Protokoll
---

# Avro-Value-Protokoll {#avro-value-protocol}

Durable Workflow verwendet für jede Avro-Nutzlast ein festes rekursives
[`durable_workflow.protocol.Value`](/schemas/v2/durable_workflow.protocol.Value.v1.avsc)-Schema.
Workflow-Eingaben und -Ergebnisse, Aktivitätswerte und Fehlerdetails, Signale,
Abfragen, Updates, der Replay-Verlauf und extern gespeicherte Nutzlasten nutzen
alle dasselbe Schema. Anwendungen veröffentlichen keine eigenen Avro-Schemas,
und die Plattform benötigt keine Schema-Registry im Netzwerk.

Die Value-Union hat eigene benannte Zweige für null, boolesche Werte,
vorzeichenbehaftete 64-Bit-Ganzzahlen, endliche Double-Werte, Bytes,
UTF-8-Zeichenfolgen, Listen und Maps mit Zeichenfolgeschlüsseln. So bleiben `7`
und `7.0`, Text und Bytes sowie Listen und Maps in Go, PHP, Python, Rust und TypeScript verschieden.

## Übertragungsrahmen {#wire-frame}

Das Feld `blob` enthält die Standardbytes eines einzelnen Avro-Objekts in Base64:

```text
C3 01 || 8-byte little-endian CRC-64-AVRO fingerprint || Avro datum
```

Schema v1 hat den Fingerabdruck `e2a33dff55802237`. Diese Hex-Zeichenfolge
gibt die acht Bytes des Fingerabdrucks in der Reihenfolge wieder, in der sie im
Rahmen stehen, daher beginnt jeder v1-Rahmen mit den Bytes
`c3 01 e2 a3 3d ff 55 80 22 37`. Als 64-Bit-Zahl gelesen ist der CRC-64-AVRO
der Parsing Canonical Form des Schemas `0x37228055ff3da3e2`; der Rahmen schreibt
ihn mit dem niedrigstwertigen Byte zuerst. Vergleichen Sie die acht Bytes, nicht
eine daraus formatierte Zahl. SDKs liefern das unveränderliche
Schema für jeden unterstützten Fingerabdruck mit, wählen das Writer-Schema aus
dem Rahmen und gleichen es mit dem aktuellen Reader ab. Ein unbekannter
Fingerabdruck oder ein inkompatibler neuer Zweig schlägt mit
`unsupported_payload_schema` fehl. Decoder raten nicht und fallen nicht auf JSON zurück.

Ein Rahmen enthält genau ein Datum. Der `blob` ist kanonisches Base64 mit
Padding und ohne Leerraum, und der Rahmen endet dort, wo das Datum endet.
Decoder lehnen übrig gebliebene Bytes, ein abgeschnittenes Datum und jede andere
Base64-Schreibweise mit `invalid_payload_framing` ab und geben nie den Teil
zurück, den sie lesen konnten. Sonst würde zum Beispiel ein String mit zu kurzem
Längenpräfix ohne Fehler als kürzerer String dekodiert.

Künftige Wertarten werden als neue, eindeutig benannte Record-Zweige an die Union
angehängt. Veröffentlichte Zweige werden niemals umgeordnet oder wiederverwendet.

## Regeln für Werte {#value-policy}

- Map-Schlüssel müssen Zeichenfolgen sein. SDKs lehnen andere Schlüssel ab,
  statt sie in Zeichenfolgen umzuwandeln.
- Eine Map enthält jeden Schlüssel nur einmal. Unter [Map-Schlüssel](#map-keys)
  steht, wie Decoder einen wiederholten Schlüssel behandeln.
- Ganzzahlen müssen in den vorzeichenbehafteten 64-Bit-Bereich von Avro `long` passen.
- Double-Werte müssen endlich sein. NaN und Unendlichkeiten werden abgelehnt.
- Python `bytes` und Rust `AvroValue::Bytes` wählen Avro `bytes`. PHP-Aufrufer
  verwenden `AvroBinaryValue::fromBytes()`, da eine PHP-Zeichenfolge allein nicht
  festlegen kann, ob sie Text oder Binärdaten enthält.
- Dezimalzahlen, Ganzzahlen beliebiger Genauigkeit, Datum/Uhrzeit, UUIDs,
  Enums, Dataclasses, Pydantic- und Domänenobjekte benötigen explizite Adapter
  auf eine kanonische Wertart.

Avro ist der einzige Nutzlast-Codec in Durable Workflow. HTTP-Anfragen und
-Antworten verwenden weiterhin JSON als Transportformat, aber jeder dauerhafte
Wert in diesen Dokumenten nutzt dieses feste Schema und den Einzelobjektrahmen.
Ein `json`-Codec-Tag, ein unbekannter Codec oder ein roher dauerhafter Blob ohne
Tag wird mit `unsupported_payload_codec` strikt abgelehnt. Runtimes konvertieren
nicht zwischen Codecs und raten nicht.

### Map-Schlüssel {#map-keys}

Ein Encoder schreibt einen Schlüssel nie zweimal in dieselbe Map. Decoder
akzeptieren Map-Einträge in beliebiger Reihenfolge auf der Leitung.

Eine binäre Avro-Map, die einen Schlüssel wiederholt, wird trotzdem dekodiert.
Die dekodierte Map behält den letzten Wert des Schlüssels, so wie es jeder
SDK-Decoder und Native Server tun. Die
[Codec-Differenzialprüfung](https://github.com/durable-workflow/.github/blob/main/conformance/codec-differential/README.md)
vergleicht dekodierte Maps schlüsselweise nach dieser Regel. Avro JSON ist
strenger: Eine JSON-Map, die einen Schlüssel wiederholt, auch über ein Escape
wie `"x"` für `"x"`, wird mit `duplicate_map_key` abgelehnt (der Vektor
`duplicate-map-key`). Auch das Erstellen einer Map mit einem wiederholten
Schlüssel, zum Beispiel mit PHP `AvroMapValue::fromPairs()`, wird mit
`duplicate_map_key` abgelehnt.

Eine leere Liste, eine leere Map und null haben unterschiedliche Avro-Kodierungen. PHP sendet ein gewöhnliches leeres Array (`[]`) als Liste. Ein Decoder mit deklariertem Map-Ziel darf diese leere Liste als leere Map lesen. Rust unterstützt dies auch in typisierten Feldern. Nichtleere Listen schlagen bei Map-Zielen weiterhin fehl, und untypisierte Lesevorgänge behalten die ursprüngliche Wertart bei.

Um in PHP eine explizite leere Map zu senden, verwende `AvroMapValue::fromPairs([])`. Ein verwalteter PHP-Handler mit einem `array`-Parameter erhält ein natives Array. PHP wendet seine üblichen Schlüsselregeln an. Aus `"42"` wird der ganzzahlige Schlüssel `42`, und `"042"` bleibt ein String. Behalte den dekodierten `AvroMapValue`, wenn die ursprünglichen String-Schlüssel oder die Kodierung als leere Map beim Weitergeben erhalten bleiben sollen.

## JSON-Projektion zur Inspektion {#json-inspection-projection}

Laufbeschreibungen behalten `input_envelope`, `output_envelope` und
Ergebnis-Envelopes als maßgebliche verlustfreie Nutzlastdarstellung bei.
JSON-basierte Inspektionsoberflächen wie CLI und Waterline stellen Werte, die
JSON nicht ausdrücken kann, durch eine typisierte Projektion dar:

```json
{"$type":"bytes","base64":"AP8="}
{"$type":"map","entries":[{"key":"0","value":"zero"}]}
```

Die Map-Projektion wird für leere Maps und numerisch aussehende
Zeichenfolgeschlüssel verwendet, die PHP-Arrays nicht ohne Typänderung erhalten
können. Gewöhnliche Skalare, Listen und eindeutige Maps mit Zeichenfolgeschlüsseln
bleiben gewöhnliche JSON-Werte. Verbraucher, die den ursprünglichen typisierten
Wert benötigen, decodieren die zugehörige Envelope statt der Anzeigeprojektion.

Diese Projektion dient der Anzeige. Ein Worker, der kein binäres Avro
decodieren kann, verwendet stattdessen die verlustfreie Avro-JSON-Codierung
desselben Values, `{"codec":"avro-json","value":…}`. Siehe
[Avro-JSON- und strikte reine JSON-Worker](/docs/polyglot/avro-json-workers/).

## Wiederholbarer Benchmark {#repeatable-benchmark}

Jedes SDK liefert denselben Benchmark mit repräsentativen Werten und erzwingt
ein Budget für seinen ausgewählten Produktionspfad:

```bash
# PHP SDK checkout
composer benchmark-avro-value

# Python SDK checkout
python benchmarks/avro_value.py --enforce

# Rust SDK checkout
cargo run --release --example avro_value_benchmark -- --enforce
```

Die JSON-Ausgabe vergleicht kompaktes JSON, den entfernten JSON-in-Avro-Wrapper
und das feste typisierte Schema. Sie nennt die Größen des Rohwerts, der
gerahmten Nutzlast und der tatsächlichen `{codec, blob}`-HTTP-Envelope sowie die
gesamte Adapter-, Codierungs- und Decodierungslatenz. `AVRO_VALUE_ENCODE_BUDGET_US`
und `AVRO_VALUE_DECODE_BUDGET_US` können die Standardgrenzen auf einem
Qualifizierungs-Runner verschärfen. Die Release-CI führt diese Befehle mit
Budgetprüfung aus. Eine Regression im Produktionspfad muss vor der
Veröffentlichung erklärt oder korrigiert werden. Die alte Wrapper-Implementierung
existiert nur im Benchmark, nicht als Kompatibilitätspfad zur Laufzeit.

## Vorabprüfung der Bereitstellung {#deployment-preflight}

Beim Bootstrap inventarisiert Server jeden gespeicherten `payload_codec` und
prüft die Einzelobjekt-Kennung und den Fingerabdruck des festen Schemas für
Inline-Rahmen, verschachtelte Verlaufs-Envelopes und externe Nutzlastreferenzen.
Die Bereitstellung stoppt vor dem Start der neuen Runtime, wenn aktive oder
Replay-relevante Nicht-Avro-Nutzlasten, Nutzlasten ohne Tag, beschädigte Referenzen
oder veraltete Rahmen vorhanden sind. Aktive Läufe können auf der aktuellen
Vorabversion auslaufen. Aufbewahrter terminaler und Replay-relevanter Zustand
muss der [Migration des Vorabversionsverlaufs](/docs/polyglot/prerelease-history-migration)
mit vorheriger Sicherung folgen. Der Export eines Laufs ändert den abgelehnten
Datenbankzustand nicht. Löschen Sie niemals Verlauf, um die Vorabprüfung zu umgehen.
