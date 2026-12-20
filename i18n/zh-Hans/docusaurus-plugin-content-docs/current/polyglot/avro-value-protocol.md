---
title: Avro Value 协议
sidebar_label: Avro Value 协议
---

# Avro Value 协议 {#avro-value-protocol}

Durable Workflow 对所有 Avro 负载使用同一个固定的递归 [`durable_workflow.protocol.Value`](/schemas/v2/durable_workflow.protocol.Value.v1.avsc) schema。工作流输入和结果、活动值和失败详情、信号、查询、更新、重放历史，以及外部存储的负载都使用该 schema。应用无需发布自己的 Avro schema，平台也不需要网络 schema 注册服务。

Value 联合类型为 null、布尔值、有符号 64 位整数、有限双精度浮点数、字节、UTF-8 字符串、列表和字符串键映射分别定义了具名分支。因此，Go、PHP、Python、Rust 和 TypeScript 中的 `7` 与 `7.0`、文本与字节、列表与映射都能保持区别。

## 线格式帧 {#wire-frame}

`blob` 字段是标准 Avro 单对象字节的 base64 编码：

```text
C3 01 || 8-byte little-endian CRC-64-AVRO fingerprint || Avro datum
```

schema v1 的指纹为 `e2a33dff55802237`。该十六进制字符串是 8 个指纹字节按其在帧中出现的顺序排列的结果，因此每个 v1 帧都以字节 `c3 01 e2 a3 3d ff 55 80 22 37` 开头。作为 64 位数读取时，schema 解析规范形式（Parsing Canonical Form）的 CRC-64-AVRO 为 `0x37228055ff3da3e2`；帧按最低有效字节在前的顺序写入它。请比较这 8 个字节，而不是比较由它们格式化出的数字。SDK 内置各个受支持指纹对应的不可变 schema，根据帧选择写入方 schema，并与当前读取方 schema 进行解析匹配。未知指纹或不兼容的新分支会以 `unsupported_payload_schema` 失败；解码器不会猜测，也不会回退到 JSON。

一个帧只包含一个数据。`blob` 是带填充、不含空白字符的规范 base64，帧在数据结束处结束。解码器会以 `invalid_payload_framing` 拒绝多余的字节、被截断的数据以及任何其他 base64 写法，且绝不返回已读取的部分。否则，例如长度前缀过短的字符串会被无错误地解码成更短的字符串。

未来新增的值种类将作为具有唯一名称的记录分支追加到联合类型。已发布的分支永不重新排序或复用。

## 值策略 {#value-policy}

- 映射键必须为字符串。SDK 拒绝其他键，不会将其转换为字符串。
- 一个映射中每个键只出现一次。解码器如何处理重复键，见[映射键](#map-keys)。
- 整数必须在 Avro `long` 的有符号 64 位范围内。
- 双精度浮点数必须有限；NaN 和无穷大均被拒绝。
- Python `bytes` 和 Rust `AvroValue::Bytes` 选择 Avro `bytes`。PHP 调用方使用 `AvroBinaryValue::fromBytes()`，因为仅凭 PHP 字符串无法声明内容是文本还是二进制。
- 十进制数、任意精度整数、日期时间、UUID、枚举、dataclass、Pydantic 对象和领域对象，需要通过显式适配器转换为规范的值种类。

Avro 是 Durable Workflow 唯一的负载编解码器。HTTP 请求和响应文档仍以 JSON 传输，但其中的每个持久值都使用该固定 schema 和单对象帧。`json` 编解码器标签、未知编解码器或未标记的原始持久 blob，都会以 `unsupported_payload_codec` 拒绝处理。运行时绝不转码或猜测。

### 映射键 {#map-keys}

编码器绝不会在同一个映射中写入同一个键两次。解码器接受任意线上顺序的映射条目。

重复某个键的二进制 Avro 映射仍可解码。解码后的映射保留该键的最后一个值，所有 SDK 解码器和 Native Server 都是如此。[编解码器差分检查](https://github.com/durable-workflow/.github/blob/main/conformance/codec-differential/README.md)按此规则逐键比较解码后的映射。Avro JSON 更严格：重复某个键的 JSON 映射（即使是通过转义写法重复，例如用 `"x"` 表示 `"x"`）会以 `duplicate_map_key` 拒绝（对应 `duplicate-map-key` 测试向量）。构建带重复键的映射（例如使用 PHP `AvroMapValue::fromPairs()`）同样会以 `duplicate_map_key` 拒绝。

空列表、空映射和 null 具有各自独立的 Avro 编码。PHP 会将普通空数组（`[]`）作为列表发送。如果声明的解码目标是映射，解码器可以将该空列表读为空映射。Rust 在类型化字段中也支持这种转换。非空列表仍不能解码到映射类型，非类型化读取会保留原有值类别。

要从 PHP 发送显式空映射，请使用 `AvroMapValue::fromPairs([])`。声明了 `array` 参数的托管 PHP 处理器会收到原生数组。PHP 会应用自身的键规则，`"42"` 会变成整数键 `42`，而 `"042"` 仍是字符串。转发时若需保留原有字符串键或空映射编码，请保留已解码的 `AvroMapValue`。

## 用于检查的 JSON 投影 {#json-inspection-projection}

运行详情保留 `input_envelope`、`output_envelope` 和结果封装，作为无损负载的权威来源。CLI 和 Waterline 等面向 JSON 的检查接口，使用类型化投影显示 JSON 无法表示的值：

```json
{"$type":"bytes","base64":"AP8="}
{"$type":"map","entries":[{"key":"0","value":"zero"}]}
```

空映射以及看起来像数字的字符串键使用映射投影，因为 PHP 数组无法在保持其类型的情况下保留这些形式。普通标量、列表和无歧义的字符串键映射仍显示为普通 JSON 值。需要原始类型化值的使用方应解码附带的封装，而非显示投影。

此投影仅用于显示。无法解码二进制 Avro 的 Worker 应改用同一 Value 的无损 Avro JSON 编码 `{"codec":"avro-json","value":…}`。参见 [Avro JSON 与仅限严格 JSON 的 Worker](/docs/polyglot/avro-json-workers/)。

## 可重复的基准测试 {#repeatable-benchmark}

每个 SDK 都附带相同的代表性值基准测试，并对其选定的生产执行路径实施性能预算：

```bash
# PHP SDK checkout
composer benchmark-avro-value

# Python SDK checkout
python benchmarks/avro_value.py --enforce

# Rust SDK checkout
cargo run --release --example avro_value_benchmark -- --enforce
```

JSON 输出比较紧凑 JSON、已移除的 JSON-in-Avro 包装和固定类型化 schema。它报告原始数据、带帧负载和实际 `{codec, blob}` HTTP 封装的大小，以及端到端适配、编码和解码延迟。验证运行器可通过 `AVRO_VALUE_ENCODE_BUDGET_US` 和 `AVRO_VALUE_DECODE_BUDGET_US` 收紧默认预算。发布 CI 执行这些命令并强制检查预算；生产执行路径出现回归时，必须在发布前解释或修正。旧包装实现仅保留在基准测试中，不是运行时兼容路径。

## 部署预检 {#deployment-preflight}

Server 引导过程清点每个已持久化的 `payload_codec`，并检查内联帧、嵌套历史封装和外部负载引用的单对象魔数及固定 schema 指纹。只要存在与活动运行或重放相关的非 Avro 负载、未标记负载、损坏引用或过时帧，部署就会在新运行时启动前停止。活动运行可以在当前预发布版上完成；保留的终态和重放相关状态必须遵循先备份的[预发布历史迁移](/docs/polyglot/prerelease-history-migration)流程。导出运行不会改变数据库中被拒绝的状态。绝不能删除历史来绕过预检。
