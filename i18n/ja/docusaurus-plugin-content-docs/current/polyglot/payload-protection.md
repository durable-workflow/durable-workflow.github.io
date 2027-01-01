---
tags:
  - payloads
  - encryption
---

# ペイロードを保護する

ワークフローの業務データをランタイムやその運用者から読み取れないようにするには、ペイロード保護を使います。設定済みの SDK クライアントは、対応する値を暗号化してからネイティブ Server に送ります。ワーカーはアプリケーションが保管する鍵で入力を復号し、新しい値を暗号化します。対象の処理を担当するクライアントとワーカーにだけ保護を有効にします。

サンプルでは、最初の鍵で保護したワークフローを開始し、ワーカーを停止してから、両方の鍵を持つ別のワーカーを起動し、新しい書き込み鍵でシグナルを送信します。

## 鍵ローテーションのサンプルを実行する {#run-a-key-rotation-example}

- [Go SDK](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring)（`payloadcrypto` を使用。[以下](#configure-the-go-sdk)を参照）
- [PHP SDK](https://php.durable-workflow.com/build/payload-protection/)
- [Python SDK](https://python.durable-workflow.com/guides/payload-protection/)
- [Rust SDK](https://rust.durable-workflow.com/durable_workflow/payload_protection/index.html#protect-workflow-payloads-and-rotate-keys)

## Go SDK を設定する {#configure-the-go-sdk}

Go SDK は `client.Config` と `worker.Config` で `payload.Codec` を受け取ります。任意の `go.durable-workflow.com/sdk/payloadcrypto` モジュールが鍵リングを提供します。ローテーションでは、置き換え後のプロセスが両方の鍵を持つ鍵リングを作成し、新しい鍵を書き込み用に指定します。

```go
keyring, err := payloadcrypto.NewKeyring("orders-2026-12", []payloadcrypto.Key{
	{ID: "orders-2026-06", Bytes: oldKey},
	{ID: "orders-2026-12", Bytes: newKey},
})
if err != nil {
	return err
}
codec := payload.Codec{Protector: keyring}
clientConfig.PayloadCodec = codec
workerConfig.PayloadCodec = codec
```

両方の設定の `Namespace` には、Server に登録されているとおりの名前空間を正確に指定します。各鍵はシークレットストレージから取得した 32 バイトです。書き込み用 ID を空にすると読み取り専用の鍵リングになり、たとえば `worker.ReplayOptions.PayloadCodec` と `PayloadNamespace` を使ったオフラインリプレイに使えます。キー付きのシグナルとすべての更新は、リトライで元の暗号文を送るように、`client.PrepareSignal` または `client.PrepareUpdate` で準備する必要があります。[Go ドキュメント](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring)を参照してください。

## リプレイのための鍵を残してローテーションする {#rotate-without-losing-replay-access}

新しい鍵を生成し、名前空間内のすべてのクライアントとワーカーに両方の鍵を配布します。すべてのプロセスで両方の鍵を読み込めるようになってから、書き込みに使用する鍵を切り替えます。起動時に鍵を読み込むプロセスは再起動します。新しいワーカーは古い鍵で保存済みの入力を復号してリプレイし、新しい鍵で結果を暗号化します。

保存された履歴、外部オブジェクト、復元に必要なバックアップのいずれかが古い鍵を使っている間は、その鍵を保管してください。鍵がない場合は `payload_key_unavailable` が発生します。保存済みペイロードの暗号文と鍵 ID は変わりません。

## 保護の範囲 {#know-what-is-protected}

保護対象には、ワークフローと通常のアクティビティの永続化される入力と結果、記録された副作用の結果、アプリケーションのシグナル、アップデート、ワーカーが処理するクエリの値が含まれます。子の実行と Continue-as-New は保護を引き継ぎます。外部ペイロードストレージには暗号文が渡されます。運用ツールは値が保護されていることを示せます。

ID、名前、名前空間、キュー、検索対象フィールド、メモは表示されます。Go と PHP では、アプリケーションのエラーテキストはワーカーに残り、ワーカーがログに記録します。Server に届くのはエラーの型と固定の文だけなので、ワークフローとクライアントはエラーの型で判断してください。Python と Rust はテキストを読める形で送信するため、エラーメッセージに機密の値を含めないでください。エラーやハートビートの詳細は送信されず、ワーカーはそのことを一度だけログに記録します。マネージドの取り込みは保護の範囲に含まれません。これらのフィールドやログに機密データを書き込まないでください。

一部のステップは保護の対象外です。ワークフローのコードが書き込む値が、読める状態で残るためです。保護を有効にすると、ローカルアクティビティの実行、別のワークフローへのシグナル送信、Nexus オペレーションの呼び出し、ワークフローストリームへの書き込み、メッセージストリームからの読み取りを行った時点でワークフローは失敗します。エラーにはそのステップが示されます。ワークフローのコードはこのエラーを捕捉できないため、サーガはそれ以前のステップを取り消しません。ワークフローが自身のスコープをキャンセルするとき、ワーカーは理由を送信せず、そのことを一度だけログに記録します。

クライアントがワークフローをキャンセルするときに指定する理由は暗号化されません。運用担当者が Waterline と `dw` で確認するためです。

保護を有効にする時点で実行中のワークフローがある場合は、それらが終了するまで、ワーカーに平文のペイロードの読み取りを許可してください。オプション名は各 SDK のガイドに記載されています。それ以前に実行したステップは有効なままで、すでに読み取ったメッセージストリームも継続します。
