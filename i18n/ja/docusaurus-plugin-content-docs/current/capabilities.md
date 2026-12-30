---
sidebar_position: 2
title: 各 SDK が対応する機能
description: Durable Workflow の五つの SDK に共通する機能、SDK によって異なる機能、各 SDK に必要な言語のバージョンをまとめています。
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - Durable Workflow の機能
  - Go PHP Python Rust TypeScript SDK
  - ワークフローエンジン機能比較表
---

import SdkSupport from '@site/src/components/SdkSupport';

# 各 SDK が対応する機能 {#capability-index}

五つの SDK は同じ Server を使います。ある言語のワークフローから、別の言語のアクティビティやワークフローを呼び出せます。ほとんどの機能は、すべての SDK にあります。

## 必要なもの {#supported-installable-channels}

| SDK | 動作環境 |
| --- | --- |
| [Go](./polyglot/go.md) | Go 1.26 以降 |
| [PHP](./polyglot/php.md) | PHP 8.1 以降。Laravel 12 では PHP 8.2 以降、Laravel 13 では PHP 8.3 以降 |
| [Python](./polyglot/python.md) | Python 3.10 以降 |
| [Rust](./polyglot/rust.md) | Rust 1.89 以降 |
| [TypeScript](./polyglot/typescript.md) | Node.js 22.18 以降、Bun、または Deno。クライアントは Cloudflare Workers とブラウザーでも動作します |

それぞれの現在のバージョンは、[組み合わせて使えるバージョン](./compatibility.md)に記載しています。

## 五つの SDK すべてにある機能 {#capability-and-sdk-floors}

| | |
| --- | --- |
| **ステップ** | リトライとタイムアウトを備えた[アクティビティ](./defining-workflows/activities.md)、[子ワークフロー](./features/child-workflows.md)、[複数ステップの同時実行や二つの競争](./features/concurrency.md)、[副作用](./features/side-effects.md) |
| **待機** | [タイマー](./features/timers.md)、[条件](./features/condition-waits.md)、[スケジュール](./features/schedules.md) |
| **メッセージ** | [シグナル](./features/signals.md)、[クエリ](./features/queries.md)、[更新](./features/updates.md)、[メッセージストリーム](./features/message-streams.md) |
| **問題が起きたとき** | 後始末を伴う[キャンセル](./features/cancel-and-terminate.md)、[Saga](./features/sagas.md)、[修復と redrive](./failures-and-recovery.md) |
| **長期間動くワークフロー** | [バージョンマーカー](./features/versioning.md)、[新しい実行への継続](./features/continue-as-new.md)、[ビルド ID](./polyglot/worker-build-id-rollout.md#build-ids) |
| **データ** | [検索属性](./features/search-attributes.md)、[メモ](./features/memo.md)、[大きな値](./features/external-payload-storage.md)、[暗号化](./polyglot/payload-protection.md) |
| **テスト** | [記録した実行のリプレイ](./testing.md#service-sdk-replay)と、`dw server:start-dev` を使ったテスト |

## SDK によって異なる機能 {#differences}

次の機能は、後から追加されたか、有効にする必要があるものです。

<SdkSupport features="local_activities worker_sessions sticky_execution update_validators service_calls timeout_cleanup_on_start" />

| | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| [ワークフローストリーム](./polyglot/workflow-streams.md) | 対応 | 対応 | 対応 | 対応 | 対応 |
| [Server を使わないテスト](./testing.md)でのワークフローの実行 | 対応 | 対応 | 対応 | 対応 | 対応 |
| ワークフロー内での時刻の取得 | 対応 | 対応 | 対応 | 対応 | 対応 |
| [検索属性](./features/search-attributes.md)の登録 | `dw` で可能 | 対応 | 対応 | `dw` で可能 | `dw` で可能 |

新しいバージョンが必要な機能では、そのページに必要なバージョンを記載しています。プログラムから、対応している機能を [Server に問い合わせる](./compatibility.md#ask-the-server)こともできます。
