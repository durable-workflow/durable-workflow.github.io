---
title: Rust SDK 4 から 5 への移行
description: Rust SDK 5 でリプレイクロック、アクティビティのハートビート、キャンセルのタイムスタンプを更新します。
---

`durable-workflow` をメジャーバージョン 5 に更新します。SDK とやり取りするコードでは、`chrono::DateTime<chrono::Utc>` を `durable_workflow::jiff::Timestamp` に置き換えます。この再エクスポートを使うと、SDK と同じバージョンの Jiff を利用できます。

| API | バージョン 5 の型 |
| --- | --- |
| `WorkflowContext::replay_now()`, `QueryContext::replay_now()` | `Result<Timestamp>` |
| `ActivityHeartbeatCheckpoint::acknowledged_at()` | `&Timestamp` |
| `ActivityContext::last_heartbeat_at()` | `Result<Option<&Timestamp>, ActivityHeartbeatResumeUnavailable>` |
| `CancellationContext::requested_at()`, `deadline()` | `Timestamp` |
| `ScopedCancellationLineage::deadline()` | `Timestamp` |
| `ScopedCancellationContext::requested_at()`, `root_deadline()`, `deadline()` | `Timestamp` |
| `CancellationScopeDeliveryBudget::restrict(deadline)` | `Timestamp` 型の引数 |
| `CancellationScopeDeliveryReceipt::authority_deadline()` | `Timestamp` |

`later.duration_since(earlier)` は `jiff::SignedDuration` を返します。小数部が 6 桁の UTC 文字列を出力するには `format!("{timestamp:.6}")` を使います。

SDK は記録されたうるう秒を次の秒として読み取ります。`2016-12-31T23:59:60.5Z` は `2017-01-01T00:00:00.5Z` になります。`9999-12-30T22:00:00.999999999Z` より後の時刻は範囲外です。

既定の文字列表現は `2026-11-18 09:15:42.123400 UTC` から `2026-11-18T09:15:42.1234Z` に変わります。ワークフローで `replay_now()` の結果を整形またはシリアライズして永続化する場合は、形式を明示し、Worker を置き換える前に記録済みの履歴とバイト列を照合してください。

Server の正規形式のタイムスタンプ（`YYYY-MM-DDTHH:MM:SS.ffffffZ`）では、`text.parse::<Timestamp>()` は SDK と同じ時刻を返します。うるう秒や正規形式以外の表記では結果が異なる場合があります。Jiff は `:60` を `:59` として読み取り、`+05` のような短いオフセット、`,5` のようなコンマ区切りの小数部、秒を省いた時刻、角括弧内のタイムゾーン指定も受け付けます。Jiff は小数部が 9 桁を超える値と、オフセットに Unicode のマイナス記号 U+2212 を含む値を拒否します。SDK の通信形式パーサーは両方を受け付けます。

アプリケーションで `chrono` をこれらの SDK API にだけ使っていた場合は、マニフェストから削除できます。
