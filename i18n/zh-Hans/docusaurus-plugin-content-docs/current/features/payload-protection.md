---
sidebar_position: 22
tags:
  - payloads
  - encryption
---

# 保护工作流载荷

:::caution 嵌入式 Laravel 库

本页介绍嵌入式 Laravel 库（`durable-workflow/workflow`），该库已冻结：只获得安全修复，不再增加新功能。新项目请使用服务模式，参见[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)。

:::

在 Laravel 嵌入模式下，用 `withPayloadProtection()` 按工作流启用载荷保护。应用在记录持久化 Avro 值之前对其进行认证加密。每个数据帧都包含所用密钥的 ID。调用方和队列工作进程从应用为对应命名空间配置的提供程序获取密钥。

请使用Workflow 2.46.0 或更高版本的 V2、启用了 `ext-sodium` 的 PHP，以及 [Laravel 快速入门](../quickstart.md) 中的队列和数据库。

## 配置应用密钥

本示例使用 `default` 命名空间。在本地 shell 中生成第一把密钥，并将其保存在 Tinker 会话和队列工作进程共享的环境中。生产环境应通过密钥管理服务分发密钥。运行本示例时请关闭 Laravel 配置缓存，以便新进程读取更新后的环境变量。

```bash
export WORKFLOW_DEMO_KEY_V1="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v1
```

将以下内容保存为 `config/payload-protection.php`。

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

将以下绑定和导入语句添加到 `app/Providers/AppServiceProvider.php`。如果提供程序已有 `register` 方法，请将绑定添加到该方法中。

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

## 启动受保护的工作流

将此类保存为 `app/Workflows/ProtectedOrder.php`。该工作流会等待一个带有单个整数参数的应用信号。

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

以 `v1` 为当前密钥运行 `php artisan queue:work`。在使用相同密钥配置的另一个进程中运行 `php artisan tinker`，并输入以下代码。待运行进入 `waiting` 状态后再轮换密钥。重复运行示例时，请使用新的工作流 ID。

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default')
    ->withPayloadProtection();
$workflow->start('private order λ');
```

## 轮换密钥并恢复运行

停止示例中的工作进程。保留 `WORKFLOW_DEMO_KEY_V1`，添加第二把密钥，然后以 `v2` 为当前密钥启动新的工作进程。在生产环境中，应先将两把密钥分发给同一命名空间中的所有调用方和工作进程，再切换用于写入的密钥。切换后重启长期运行的进程。

```bash
export WORKFLOW_DEMO_KEY_V2="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v2
php artisan queue:work
```

使用新配置打开一个 Tinker 会话并发送信号。工作进程用 `v1` 解密原来的工作流输入，再用 `v2` 写入新结果。

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default');
$workflow->withRequestId('approve-once')->signal('approve', 7);
```

运行完成后，在同一个 Tinker 会话中读取输出。

```php
$workflow->refresh()->output();
// ['order' => 'private order λ', 'quantity' => 7]
```

## 保护范围与保留

保护范围包括工作流和普通活动的持久化参数与结果、已记录的副作用结果，以及应用信号和更新的值。子工作流和继续为新运行会继承保护。使用[外部载荷存储](./external-payload-storage.md)时，存储驱动程序收到的是加密后的字节。应用查询使用密钥在内存中重放状态。Webhook 入口和控制平面查询会拒绝受保护的运行。

ID、名称、队列、搜索属性、备注字段和应用错误文本仍然可见。请勿将敏感数据写入这些字段或日志。保护范围不包括活动心跳详情、检查点和托管活动任务桥接。运维界面可以用受保护标记表示不透明的值。

请保留每把旧密钥，直到依赖它的历史记录、外部对象及用于恢复的副本均已过期或移除。缺少密钥会产生 `payload_key_unavailable`，此时无法读取受保护的值。轮换密钥会保留已保存历史记录中的原始密文。
