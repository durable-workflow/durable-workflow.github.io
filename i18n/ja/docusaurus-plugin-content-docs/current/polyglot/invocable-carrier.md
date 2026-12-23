---
sidebar_position: 4
title: 独自の HTTPS エンドポイントを呼び出す
description: ワークフローから HTTP サービスやサーバーレス関数を利用します。アクティビティから呼び出す方法と、Server 自身がリクエストを送る方法があります。
tags:
  - serverless
  - http
keywords:
  - 呼び出し可能なキャリア
  - Webhook
  - Lambda
  - DW_INVOCABLE_CARRIERS_PATH
  - アクティビティ HTTP ハンドラー
---

# 独自の HTTPS エンドポイントを呼び出す {#invocable-http-carrier}

**通常は、[アクティビティ](../defining-workflows/activities.md)から呼び出してください。** Worker が、使い慣れた HTTP クライアントでリクエストを送り、認証情報も Worker が保持します。リトライとタイムアウトは、アクティビティのオプションで設定できます。この方法なら、このページの内容は必要ありません。

ここから先は、別の場合の説明です。**そのための Worker を動かしたくない場合**、たとえばコードがサーバーレス関数である場合には、Server 自身がリクエストを送ります。

## 仕組み {#service-call-invocable-carriers}

1. Server の運用者が、呼び出してよいアドレスを列挙します。
2. エンドポイントを[サービス操作](./service-operations.md)として登録します。
3. ワークフローがその操作を呼び出し、ほかのステップと同じように結果を待ちます。

ワークフローがアドレスを選ぶことはできません。指定するのは操作の名前だけです。

### 1. アドレスを許可する {#allow-the-address}

次のファイルを作成し、Server の `DW_INVOCABLE_CARRIERS_PATH` にそのパスを設定します。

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

Server は `DW_BILLING_CARRIER_TOKEN` の値を Bearer トークンとして送ります。`namespaces` には、このエンドポイントを使える名前空間を列挙します。アドレスは公開されていて、有効な証明書を備えている必要があります。プライベートアドレス、署名、サイズ制限の設定は、[Server リファレンス](https://github.com/durable-workflow/server/blob/main/docs/server-reference.md#invocable-carriers)にあります。

### 2. 操作を登録する {#register-the-operation}

[対象操作を公開する](./service-operations.md#publish-the-target-operation)の手順に従い、最後のリクエストでは次の値を使います。

```json
{
  "operation_name": "charge",
  "operation_mode": "sync",
  "handler_binding_kind": "invocable_http",
  "handler_binding": {"carrier": "billing-http", "handler": "billing.charge-card"},
  "deadline_policy": {"timeout_seconds": 60}
}
```

呼び出しが `invocable_carrier_unavailable` で失敗する場合は、`carrier` の名前が Server のファイルにないか、名前空間がその一覧に入っていません。

### 3. リクエストに応答する {#answer-the-request}

リクエストと応答の形式は決まっていて、中に [Avro](./avro-value-protocol.md) の値が入ります。Python SDK には、このための関数があります。

```python
from durable_workflow import lambda_invocable_activity_handler


def charge_card(order: str, cents: int) -> str:
    return f"charged {cents} for {order}"


# AWS Lambda calls this for each request.
handler = lambda_invocable_activity_handler({"billing.charge-card": charge_card})
```

ほかの Web フレームワークでは、`handle_invocable_http_request` を使います。リクエストの本文を受け取り、応答のステータス、ヘッダー、本文を返す関数です。[リファレンス](https://python.durable-workflow.com/reference/invocable/)を参照してください。

- **トークンの確認：** 関数を呼び出す前に、トークンを確認してください。関数自体は確認しません。
- **リクエストの重複：** 応答が失われると、同じリクエストが 2 回届くことがあります。リクエストの `task.idempotency_key` で判別してください。

ほかの言語では、両方の形式を説明している [JSON スキーマ](../platform-protocol-specs.md)を参照してください。

## 関連項目 {#related-surfaces}

- [別の名前空間のワークフローを呼び出す](./service-operations.md)
- [大きな値](../features/external-payload-storage.md)
