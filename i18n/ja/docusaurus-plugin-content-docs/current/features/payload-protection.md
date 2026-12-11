---
sidebar_position: 22
tags:
  - payloads
  - encryption
---

# ワークフローのペイロードを保護する

:::caution Laravel 組み込みライブラリ

このページでは Laravel 組み込みライブラリ（`durable-workflow/workflow`）について説明します。このライブラリは凍結されており、セキュリティ修正は提供されますが、新機能は追加されません。新しいプロジェクトではサービスモードを使います。[Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)を参照してください。

:::

Laravel の組み込みモードでは、`withPayloadProtection()` でワークフローごとに保護を有効にします。アプリケーションは永続化する Avro 値を、保存前に認証付き暗号化で保護します。各フレームには鍵 ID が入ります。呼び出し元とキューワーカーは、名前空間ごとのアプリケーションの鍵プロバイダーから鍵を取得します。

Workflow 2.46.0 以降の V2、`ext-sodium` を有効にした PHP、[Laravel クイックスタート](../quickstart.md)で設定したキューとデータベースを使います。

## アプリケーションの鍵を設定する

この例では `default` 名前空間を使います。ローカルのシェルで最初の鍵を生成し、Tinker とキューワーカーが同じ環境変数を使うようにします。本番環境ではシークレットストアを使って鍵を配布してください。この例では Laravel の設定キャッシュを使わず、新しいプロセスが環境変数の変更を読み込めるようにします。

```bash
export WORKFLOW_DEMO_KEY_V1="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v1
```

次の内容を `config/payload-protection.php` に保存します。

```php
<?php

return [
    'active' => env('WORKFLOW_DEMO_ACTIVE_KEY', 'v1'),
    'keys' => [
        'v1' => env('WORKFLOW_DEMO_KEY_V1'),
        'v2' => env('WORKFLOW_DEMO_KEY_V2'),
    ],
];
```

次のインポートとバインディングを `app/Providers/AppServiceProvider.php` に追加します。すでに `register` メソッドがある場合は、その中にバインディングを追加します。

```php
<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;
use InvalidArgumentException;
use Workflow\Serializers\PayloadProtection;
use Workflow\V2\Contracts\PayloadProtectionKeys;

final class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(PayloadProtectionKeys::class, function ($app) {
            $settings = $app['config']->get('payload-protection');
            $keys = [];
            foreach ($settings['keys'] as $id => $encoded) {
                if ($encoded === null) {
                    continue;
                }
                $key = base64_decode($encoded, true);
                if ($key === false || strlen($key) !== 32) {
                    throw new InvalidArgumentException('Invalid workflow protection key.');
                }
                $keys[$id] = $key;
            }
            $protection = new PayloadProtection($keys, $settings['active']);

            return new class($protection) implements PayloadProtectionKeys {
                public function __construct(private readonly PayloadProtection $protection)
                {
                }

                public function forNamespace(string $namespace): ?PayloadProtection
                {
                    return $namespace === 'default' ? $this->protection : null;
                }
            };
        });
    }
}
```

## 保護されたワークフローを開始する

次のクラスを `app/Workflows/ProtectedOrder.php` に保存します。このワークフローは、整数を 1 個受け取るアプリケーションシグナルを待ちます。

```php
<?php

namespace App\Workflows;

use Workflow\V2\Attributes\Signal;
use Workflow\V2\Workflow;
use function Workflow\V2\await;

#[Signal('approve', [['name' => 'quantity', 'type' => 'int', 'allows_null' => false]])]
final class ProtectedOrder extends Workflow
{
    public function handle(string $order): array
    {
        $quantity = await('approve');

        return ['order' => $order, 'quantity' => $quantity];
    }
}
```

`v1` を有効にした状態で `php artisan queue:work` を起動します。同じ鍵設定の別プロセスで `php artisan tinker` を開き、次のコードを入力します。鍵を切り替える前に、実行が `waiting` になるまで待ちます。例を再実行する場合は、新しいワークフロー ID を使用します。

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default')
    ->withPayloadProtection();
$workflow->start('private order λ');
```

## 鍵をローテーションして実行を再開する

この例のワーカーを停止します。`WORKFLOW_DEMO_KEY_V1` を残したまま 2 番目の鍵を追加し、`v2` を有効にして新しいワーカーを起動します。本番環境では、書き込みに使う鍵を切り替える前に、名前空間のすべての呼び出し元とワーカーへ両方の鍵を配布します。切り替え後に常駐プロセスを再起動します。

```bash
export WORKFLOW_DEMO_KEY_V2="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v2
php artisan queue:work
```

新しい設定で Tinker を開き直し、シグナルを送信します。ワーカーは古いワークフロー入力を `v1` で開き、新しい結果を `v2` で書き込みます。

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default');
$workflow->withRequestId('approve-once')->signal('approve', 7);
```

実行が完了したら、同じ Tinker セッションで結果を読み取ります。

```php
$workflow->refresh()->output();
// ['order' => 'private order λ', 'quantity' => 7]
```

## 保護範囲と保持期間

保護の対象は、永続化されるワークフローと通常のアクティビティの引数・結果、記録済みの副作用の結果、およびアプリケーションのシグナルと更新の値です。子ワークフローや continue-as-new は保護を引き継ぎます。[外部ペイロードストレージ](./external-payload-storage.md)のドライバーには暗号化されたバイト列が渡ります。アプリケーションのクエリーは鍵を使い、メモリ内で状態を再現します。Webhook からの受け付けとコントロールプレーンのクエリーは、保護された実行を拒否します。

ID、名前、キュー、検索属性、メモ欄、アプリケーションのエラーテキストは参照できます。これらの項目やログに機密データを入れないでください。アクティビティのハートビート詳細、チェックポイント、ホスト型のアクティビティタスクブリッジは保護の対象外です。運用画面では、内容を開かずに保護済みのマーカーを表示できます。

古い鍵は、それを必要とする履歴、外部オブジェクト、復元用のコピーが期限切れになるか削除されるまで保持します。必要な鍵がない場合は `payload_key_unavailable` となり、保護された値は読み取れません。ローテーション後も保持中の履歴には元の暗号文が残ります。
