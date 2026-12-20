---
title: Avro Value protocol
sidebar_label: Avro Value protocol
---

# Avro Value protocol

Durable Workflow uses one fixed recursive
[`durable_workflow.protocol.Value`](/schemas/v2/durable_workflow.protocol.Value.v1.avsc)
schema for every Avro payload. Workflow inputs and results, activity values and
failure details, signals, queries, updates, replay history, and externally
stored payloads all use the same schema. Applications do not publish their own
Avro schemas, and the platform does not require a network schema registry.

The value union has distinct named branches for null, boolean, signed 64-bit
integer, finite double, bytes, UTF-8 string, list, and string-keyed map. That
keeps `7` distinct from `7.0`, text distinct from bytes, and lists distinct from
maps in Go, PHP, Python, Rust, and TypeScript.

## Wire frame

The `blob` field is base64 around standard Avro single-object bytes:

```text
C3 01 || 8-byte little-endian CRC-64-AVRO fingerprint || Avro datum
```

Schema v1 has fingerprint `e2a33dff55802237`. That hex string is the eight
fingerprint bytes in the order they appear in the frame, so every v1 frame
starts with the bytes `c3 01 e2 a3 3d ff 55 80 22 37`. Read as a 64-bit number,
the CRC-64-AVRO of the schema's Parsing Canonical Form is `0x37228055ff3da3e2`;
the frame writes it least significant byte first. Compare the eight bytes, not
a number formatted from them. SDKs bundle the immutable schema
for each supported fingerprint, select the writer schema from the frame, and
resolve it against the current reader. An unknown fingerprint or incompatible
new branch fails as `unsupported_payload_schema`; decoders do not guess or
fall back to JSON.

A frame holds exactly one datum. The `blob` is canonical base64, with
padding and without whitespace, and the frame ends where the datum ends.
Decoders refuse leftover bytes, a datum cut short, and any other base64
spelling with `invalid_payload_framing`, and never return the part they could
read. Otherwise a string written with a length prefix that is too short, for
example, would decode to a shorter string without an error.

Future value kinds are new uniquely named record branches appended to the
union. Released branches are never reordered or reused.

## Value policy

- Map keys must be strings. SDKs reject other keys instead of stringifying
  them.
- A map holds each key once. See [Map keys](#map-keys) for how decoders treat
  a repeated key.
- Integers must fit the signed 64-bit Avro `long` range.
- Doubles must be finite; NaN and infinities are rejected.
- Python `bytes` and Rust `AvroValue::Bytes` select Avro `bytes`. PHP callers
  use `AvroBinaryValue::fromBytes()` because a PHP string alone cannot declare
  whether it is text or binary.
- Decimal, arbitrary-precision integer, date/time, UUID, enum, dataclass,
  Pydantic, and domain objects require explicit adapters to a canonical value
  kind.

Avro is the only Durable Workflow payload codec. HTTP request and response
documents remain JSON transport, but every durable value inside those
documents uses this fixed schema and single-object frame. A `json` codec tag,
an unknown codec, or an untagged raw durable blob fails closed with
`unsupported_payload_codec`; runtimes never transcode or guess.

### Map keys {#map-keys}

An encoder never writes a key twice in one map. Decoders accept map entries
in any wire order.

A binary Avro map that repeats a key still decodes. The decoded map keeps the
key's last value, as every SDK decoder and Native Server do. The
[codec differential check](https://github.com/durable-workflow/.github/blob/main/conformance/codec-differential/README.md)
compares decoded maps by key under that rule. Avro JSON is stricter: a JSON map that
repeats a key, even through an escape such as `"\u0078"` for `"x"`, is refused
with `duplicate_map_key` (the `duplicate-map-key` vector). Building a map with
a repeated key, for example with PHP `AvroMapValue::fromPairs()`, is refused
with `duplicate_map_key` too.

An empty list, an empty map and null have distinct Avro encodings. PHP sends
an ordinary empty array (`[]`) as a list. A declared map decoder may accept
that empty list as an empty map. Rust does this even inside a typed field.
Nonempty lists still fail for map targets, and untyped reads retain the
original value kind.

To send an explicit empty map from PHP, use `AvroMapValue::fromPairs([])`. A
managed PHP handler with an `array` parameter receives a native array. PHP
then applies its usual key rules. `"42"` becomes integer key `42` and `"042"`
stays a string. Keep the decoded `AvroMapValue` when the original string keys
or the empty map encoding must survive forwarding.

## JSON inspection projection

Run descriptions retain `input_envelope`, `output_envelope`, and result
envelopes as the lossless payload authority. JSON-facing inspection surfaces
such as the CLI and Waterline render values that JSON cannot represent with a
typed projection:

```json
{"$type":"bytes","base64":"AP8="}
{"$type":"map","entries":[{"key":"0","value":"zero"}]}
```

The map projection is used for empty maps and numeric-looking string keys that
PHP arrays cannot retain without changing their type. Ordinary scalars, lists,
and unambiguous string-keyed maps remain ordinary JSON values. Consumers that
need the original typed value decode the accompanying envelope rather than the
display projection.

This projection is for display. A worker that cannot decode binary Avro uses
the lossless Avro JSON encoding of the same Value instead,
`{"codec":"avro-json","value":…}`. See
[Avro JSON and strict JSON-only workers](/docs/polyglot/avro-json-workers/).

## Repeatable benchmark

Each SDK ships the same representative-value benchmark and enforces a budget
for its selected production path:

```bash
# PHP SDK checkout
composer benchmark-avro-value

# Python SDK checkout
python benchmarks/avro_value.py --enforce

# Rust SDK checkout
cargo run --release --example avro_value_benchmark -- --enforce
```

The JSON output compares compact JSON, the removed JSON-in-Avro wrapper, and
the fixed typed schema. It reports raw datum, framed payload, and actual
`{codec, blob}` HTTP-envelope sizes together with end-to-end adapter,
encode, and decode latency. `AVRO_VALUE_ENCODE_BUDGET_US` and
`AVRO_VALUE_DECODE_BUDGET_US` can tighten the defaults on a qualification
runner. Release CI executes these commands with budget enforcement; a
production-path regression must be explained or corrected before release.
The old wrapper implementation exists only inside the benchmark, not as a
runtime compatibility path.

## Deployment preflight

Server bootstrap inventories every persisted `payload_codec` and verifies the
single-object magic and fixed-schema fingerprint of inline frames,
nested-history envelopes, and external payload references. Deployment stops
before the new runtime starts if any active or replay-relevant non-Avro payload,
untagged payload, corrupt reference, or obsolete frame exists. Active runs may
drain on the current prerelease; retained terminal and replay-relevant state
must follow the backup-first
[prerelease history migration](/docs/polyglot/prerelease-history-migration).
Exporting a run does not alter the rejected database state. Never delete
history to bypass the preflight.
