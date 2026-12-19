---
sidebar_position: 4
title: 将 Laravel 应用迁移到服务模式
description: 使用 PHP SDK 的 Laravel 桥接和自托管 Server，将 Laravel 应用从 Workflow v1 或嵌入式 2.0 库迁移到服务模式，包括排空、切换和回滚。
tags:
  - laravel
  - migration
  - service-mode
keywords:
  - Laravel Durable Workflow 迁移
  - Laravel 服务模式
  - v1 到服务模式
  - 嵌入模式到服务模式
  - durable-workflow/sdk Laravel 桥接
---

# 将 Laravel 应用迁移到服务模式 {#move-a-laravel-app-to-service-mode}

Laravel 应用以服务模式运行 Durable Workflow。自托管 Server 管理持久状态、定时器和任务交付。你的 Laravel 应用保留其依赖注入、配置、Artisan、日志、事件和测试 fake，并使用 PHP SDK 的 Laravel 桥接启动工作流和运行 Worker。

嵌入式 Laravel 库（`durable-workflow/workflow`）在应用内部运行引擎。该库已冻结：只获得安全修复，不再增加新功能，也不会为现有用户移除任何内容。本页介绍如何将现有应用从该库（Workflow v1 或嵌入式 2.0 发布系列）迁移到服务模式。要开始新项目？请按照[快速入门](/docs/quickstart/)和 [PHP SDK 指南](/docs/polyglot/php/)操作。

## 确定起点 {#starting-point}

| 起点 | 如何识别 | 正在进行的运行 | 详情 |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x。工作流继承 `Workflow\Workflow`，并在 `execute()` 生成器中使用 `yield`。 | 在 v1 上运行完毕。v1 历史无法导入 Server。 | [从 Workflow v1 迁移](#from-v1) |
| 嵌入式 2.0 | `durable-workflow/workflow` 2.x。工作流继承 `Workflow\V2\Workflow` 并实现 `handle()`。 | 在原处运行完毕，或将符合条件的运行导入 Server。 | [从嵌入式 2.0 迁移](#from-embedded-v2) |

两条路径的终点相同，并共享下面的步骤。只有代码改动和正在进行的运行的处理方式不同。

## 变化内容 {#what-changes}

| 关注点 | 迁移前：v1 或嵌入式 2.0 | 迁移后：服务模式 |
| --- | --- | --- |
| 运行时负责方 | Laravel 应用运行引擎、历史、定时器和重放。 | 你的团队运维自托管 Server。Laravel 运行客户端和 Worker，而不是运行时。 |
| Composer 软件包 | `durable-workflow/workflow` | `durable-workflow/sdk`。它不依赖 `durable-workflow/workflow`。 |
| 进程 | Web 和 CLI 进程，加 Laravel 队列 Worker 或 Horizon。 | Web 和 CLI 进程，加 `php artisan durable-workflow:worker`，以及 Server。 |
| 状态与队列 | 工作流行位于应用数据库；工作流、活动和定时器 job 位于 Laravel 队列。 | 历史和任务状态位于 Server 持久化存储。`DURABLE_WORKFLOW_TASK_QUEUE` 指定的是 Server 任务队列，而不是 Laravel 队列连接。你的数据库不需要工作流表。 |
| 工作流和活动标识 | PHP 类名（v1），或 `workflows.v2.types` 下的别名（嵌入式 2.0）。 | 字符串类型键，例如 `#[Workflow('orders.fulfill')]`，任何语言的 Worker 都可以处理。 |
| 运维界面 | 应用内的 Waterline Composer 软件包。 | 自 3.52.1 起[内置于 Server 的 Waterline](/docs/monitoring/#built-in-waterline)，在你启用之前保持关闭。 |

## 要求 {#requirements}

PHP SDK 3.51.0 及更高版本中的 Laravel 桥接要求 12.x 系列的 Laravel 12.77.0 或更高版本并搭配 PHP 8.2 或更高版本，或 13.x 系列的 Laravel 13.46.0 或更高版本并搭配 PHP 8.3 或更高版本。参见 [PHP SDK 要求](/docs/polyglot/php/#requirements)和[已发布的 Laravel 支持范围](/docs/compatibility/#laravel-support)。较旧的 v1 应用可能需要先升级框架。升级期间须保持其 v1 运行时和未完成的运行完好无损。

## 1. 启动 Server {#start-a-server}

开发环境可启动[快速入门中的本地 Server](/docs/quickstart/#2-start-the-local-server)。共享环境请部署配置了角色凭据、TLS 和备份的[自托管 Server](/docs/polyglot/server/)，并创建应用将使用的命名空间，例如使用 `dw namespace:create production`。在现有应用旁运行 Server：此时应用本身无需任何改动。

## 2. 安装 PHP SDK 和 Laravel 桥接 {#install-the-sdk}

在同一个应用中安装 SDK。它使用 `DurableWorkflow\` 命名空间，因此可以与 `durable-workflow/workflow` 并存安装，迁移期间两个运行时可以各自处理自己的运行：

<!-- docs-example id="laravel.adoption.service.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

受支持的 Laravel 版本会自动发现 provider。在不受支持或未知的 Laravel 或 PHP 版本上，provider 会在注册任何配置、客户端或 Worker 之前拒绝运行。使用 `php artisan vendor:publish --tag=durable-workflow-config` 发布软件包配置，然后列出带属性标记的处理器类：

<!-- docs-example id="laravel.adoption.service.config" -->
```php
<?php

return [
    'runtime_url' => env('DURABLE_WORKFLOW_SERVER_URL', 'http://localhost:8080'),
    'namespace' => env('DURABLE_WORKFLOW_NAMESPACE', 'production'),
    'task_queue' => env('DURABLE_WORKFLOW_TASK_QUEUE', 'orders'),
    'handlers' => [
        App\Workflows\FulfillOrderWorkflow::class,
        App\Activities\ReserveInventoryActivity::class,
    ],
    'poll_timeout_seconds' => 5,
];
```

桥接读取[所有 SDK 共用的环境变量](/docs/polyglot/sdk-environment/)：

| 变量 | 设置为 |
| --- | --- |
| `DURABLE_WORKFLOW_SERVER_URL` | Server 的基础 URL，例如 `https://workflow.example.com`。 |
| `DURABLE_WORKFLOW_NAMESPACE` | 你创建的命名空间。 |
| `DURABLE_WORKFLOW_TASK_QUEUE` | Worker 和新启动使用的默认任务队列。 |
| `DURABLE_WORKFLOW_CLIENT_TOKEN` | 供启动和检查工作流的 Web、CLI 和队列进程使用的凭据。 |
| `DURABLE_WORKFLOW_WORKER_TOKEN` | 供 `durable-workflow:worker` 进程使用的凭据。 |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | 有意授权同时承担两种角色时，两种角色共用的单一凭据。 |

对于本地 Server，设置 `DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080` 和 `DURABLE_WORKFLOW_AUTH_TOKEN=dev-token` 即可。如果应用的 `config/durable-workflow.php` 是由较早的 SDK 版本发布的，它会继续读取发布时使用的变量名；请重新发布该文件。

## 3. 移植工作流和活动代码 {#port-the-code}

在旧类旁编写服务模式类，例如放在新的 `App\Durable` 命名空间下。在旧运行时上启动的每个运行都完成之前，请保留旧类，因为这些运行仍会重放它们。

| 迁移前 | 迁移后：PHP SDK |
| --- | --- |
| 工作流类继承 `Workflow\Workflow`（v1）或 `Workflow\V2\Workflow`（嵌入式 2.0）。 | 一个普通类，其 `#[Workflow('type.key')]` 方法接收 `WorkflowContext`。 |
| `yield activity(ReserveInventoryActivity::class, $id)`（v1）或 `activity(...)`（嵌入式 2.0）。 | `$context->activity('orders.reserve', [$id])`，按类型键寻址。 |
| 活动继承 `Activity`，实现 `execute()`（v1）或 `handle()`（嵌入式 2.0）。 | 一个普通类，其 `#[Activity('type.key')]` 方法接收 `ActivityContext`。该类由 Laravel 构造，因此依赖通过构造函数注入。 |
| `WorkflowStub::make(...)->start(...)` | 注入 `LaravelWorkflowClientInterface` 并调用 `start()`。 |
| `$connection`、`$queue` 或 `WorkflowOptions` 选择 Laravel 队列。 | `task_queue` 设置或 `DURABLE_WORKFLOW_TASK_QUEUE` 选择 Server 任务队列。 |
| `timer()` 和 `await()` 中的 `'30 minutes'` 字符串。 | 从 PHP SDK 3.9.0 起，支持相同的字符串以及 `DateInterval` 和 `CarbonInterval`。请将 ISO 8601 字符串改写为 `new DateInterval(...)`。参见[时长](/docs/polyglot/php/#durations)。 |
| `WorkflowStub::fake()` | 应用代码使用 `DurableWorkflow::fake()`，处理器使用 SDK 的 Worker 测试工具。 |

请慎重选择类型键。从 v1 迁移时，为每个工作流和活动类选定一个稳定的字符串。从嵌入式 2.0 迁移时，沿用 `workflows.v2.types` 下的别名，使类型键保持不变。信号、查询、更新、子工作流、副作用和 Saga 的用法请参阅 [PHP SDK 指南](/docs/polyglot/php/)。

下面的示例为 `orders.fulfill` 预留库存。库存预留和所有业务事件使用方都必须幂等，因为重试或完成确认丢失后，活动可能执行多次。展开你的起点代码，与服务模式版本进行比较。

<details>
<summary>迁移前：Workflow v1 代码</summary>

<!-- docs-example id="laravel.adoption.v1.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;
use Workflow\Activity;
use Workflow\Workflow;
use Workflow\WorkflowOptions;
use Workflow\WorkflowStub;
use function Workflow\activity;

final class FulfillOrderWorkflow extends Workflow
{
    public function execute(string $orderId): \Generator
    {
        return yield activity(ReserveInventoryActivity::class, $orderId);
    }
}

final class ReserveInventoryActivity extends Activity
{
    public function execute(
        OrderPolicy $orders,
        InventoryGateway $inventory,
        LoggerInterface $logger,
        Dispatcher $events,
        string $orderId,
    ): array {
        $orders->assertFulfillable($orderId);
        $reservation = $inventory->reserve($orderId);
        $logger->info('Inventory reserved', ['order_id' => $orderId]);
        $events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}

final class StartOrderFulfillment
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function start(string $orderId): void
    {
        $workflow = WorkflowStub::make(FulfillOrderWorkflow::class);
        $workflow->start($orderId, new WorkflowOptions('redis', 'orders'));
        $this->logger->info('Order workflow started', ['order_id' => $orderId]);
    }
}
```

</details>

<details>
<summary>迁移前：嵌入式 2.0 代码</summary>

<!-- docs-example id="laravel.adoption.v2-embedded.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;
use Workflow\V2\Activity;
use Workflow\V2\Workflow;
use Workflow\V2\WorkflowStub;
use function Workflow\V2\activity;

final class FulfillOrderWorkflow extends Workflow
{
    public ?string $connection = 'redis';
    public ?string $queue = 'orders';

    public function __construct(private readonly OrderPolicy $orders)
    {
    }

    public function handle(string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);

        return activity(ReserveInventoryActivity::class, $orderId);
    }
}

final class ReserveInventoryActivity extends Activity
{
    public ?string $connection = 'redis';
    public ?string $queue = 'orders';

    public function __construct(
        private readonly OrderPolicy $orders,
        private readonly InventoryGateway $inventory,
        private readonly LoggerInterface $logger,
        private readonly Dispatcher $events,
    ) {
    }

    public function handle(string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);
        $reservation = $this->inventory->reserve($orderId);
        $this->logger->info('Inventory reserved', ['order_id' => $orderId]);
        $this->events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}

final class StartOrderFulfillment
{
    public function __construct(private readonly LoggerInterface $logger)
    {
    }

    public function start(string $orderId): void
    {
        WorkflowStub::make(FulfillOrderWorkflow::class, "order-{$orderId}")
            ->start($orderId);
        $this->logger->info('Order workflow started', ['order_id' => $orderId]);
    }
}
```

</details>

服务模式的工作流和活动使用字符串类型键。两个类都由 Laravel 构造，因此其依赖使用普通构造函数。重放工作流读取的内容应保持确定性并基于配置；数据库、网络、时钟和其他副作用应放在活动中：

<!-- docs-example id="laravel.adoption.service.handlers" -->
```php
<?php

use App\Contracts\InventoryGateway;
use App\Contracts\OrderPolicy;
use App\Events\InventoryReserved;
use DurableWorkflow\Attribute\Activity;
use DurableWorkflow\Attribute\Workflow;
use DurableWorkflow\Worker\ActivityContext;
use DurableWorkflow\Worker\WorkflowContext;
use Illuminate\Contracts\Events\Dispatcher;
use Psr\Log\LoggerInterface;

final class FulfillOrderWorkflow
{
    public function __construct(private readonly OrderPolicy $orders)
    {
    }

    #[Workflow('orders.fulfill')]
    public function run(WorkflowContext $context, string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);

        return $context->activity('orders.reserve', [$orderId]);
    }
}

final class ReserveInventoryActivity
{
    public function __construct(
        private readonly OrderPolicy $orders,
        private readonly InventoryGateway $inventory,
        private readonly LoggerInterface $logger,
        private readonly Dispatcher $events,
    ) {
    }

    #[Activity('orders.reserve')]
    public function run(ActivityContext $context, string $orderId): array
    {
        $this->orders->assertFulfillable($orderId);
        $reservation = $this->inventory->reserve($orderId);
        $this->logger->info('Inventory reserved', ['order_id' => $orderId]);
        $this->events->dispatch(new InventoryReserved($orderId));

        return $reservation;
    }
}
```

应用代码注入 Laravel 原生 SDK 接口，无需通过 facade 间接访问或自行组装传输客户端。带属性标记的类提供工作流类型，已发布配置提供默认任务队列：

<!-- docs-example id="laravel.adoption.service.client" -->
```php
<?php

use DurableWorkflow\Bridge\Laravel\LaravelWorkflowClientInterface;
use DurableWorkflow\WorkflowHandleInterface;

final class StartOrderFulfillment
{
    public function __construct(
        private readonly LaravelWorkflowClientInterface $workflows,
    ) {
    }

    public function start(string $orderId): WorkflowHandleInterface
    {
        return $this->workflows->start(
            FulfillOrderWorkflow::class,
            [$orderId],
            workflowId: "order-{$orderId}",
        );
    }

    public function handle(string $orderId): WorkflowHandleInterface
    {
        return $this->workflows->handle(
            FulfillOrderWorkflow::class,
            "order-{$orderId}",
        );
    }
}
```

随包提供的 facade fake 替换应用代码使用的同一个注入接口：

<!-- docs-example id="laravel.adoption.service.fake" -->
```php
<?php

use DurableWorkflow\Bridge\Laravel\Facades\DurableWorkflow;

$workflows = DurableWorkflow::fake()
    ->setWorkflowResult('order-1001', ['status' => 'fulfilled']);

app(StartOrderFulfillment::class)->start('1001');
$result = app(StartOrderFulfillment::class)->handle('1001')->result();

$this->assertSame(['status' => 'fulfilled'], $result);
$workflows->assertWorkflowStarted(
    FulfillOrderWorkflow::class,
    ['1001'],
    workflowId: 'order-1001',
);
$workflows->assertResultRequested('order-1001');
```

测试工作流和活动处理器的命令时，请使用 SDK 的 Worker 测试工具；客户端 fake 不会执行远程 Worker 代码。

## 4. 运行服务模式 Worker {#run-workers}

发布配置后，只缓存非机密设置。启动 Worker 时只向其提供 Worker 角色凭据：

<!-- docs-example id="laravel.adoption.service.worker" -->
```bash
php artisan vendor:publish --tag=durable-workflow-config
env -u DURABLE_WORKFLOW_AUTH_TOKEN \
  -u DURABLE_WORKFLOW_CLIENT_TOKEN \
  -u DURABLE_WORKFLOW_WORKER_TOKEN \
  DURABLE_WORKFLOW_SERVER_URL="$SERVER_URL" \
  DURABLE_WORKFLOW_NAMESPACE=production \
  DURABLE_WORKFLOW_TASK_QUEUE=orders \
  php artisan config:cache
env -u DURABLE_WORKFLOW_CLIENT_TOKEN \
  DURABLE_WORKFLOW_WORKER_TOKEN="$WORKER_SECRET" \
  php artisan durable-workflow:worker
```

没有 `--queue` 覆盖时，Artisan Worker 轮询配置的 `orders` 任务队列。其“已注册并开始轮询”诊断会在正常轮询开始前列出运行时、命名空间、队列、带属性标记的工作流和活动类型，以及 Worker 凭据角色。请确认应用需要的每种类型都已列出。

Worker 通过 Laravel 的 PSR logger 输出生命周期、重试、处理器失败和关闭诊断，并通过 Laravel 事件分发 `DurableWorkflow\Bridge\Event\WorkerDiagnosticEvent`。

请让旧的 Laravel 队列 Worker 在旁边继续运行：在旧运行时上启动的每个运行仍归它们所有。

## 5. 排空、切换与回滚 {#drain-cut-over-roll-back}

修改 Composer 依赖要求不会移动正在进行的工作流、其历史、延迟定时器、活动重试或就绪/已保留的队列 job。整个迁移期间，应将旧运行时和 Server 视为彼此独立的持久系统。

### 1. 建立恢复切点 {#1-establish-the-recovery-cut}

改变流量前：

- 盘点 v1 或嵌入式数据库连接、所有配置的工作流和活动队列、队列后端账号/区域/前缀、缓存锁，以及原始 `APP_KEY` 的密钥管理器引用。
- 阻止新启动和消息入口足够长时间，使源端静止。每个 Worker 完成当前 job 后停止它；若 supervisor 立即替换进程，单独执行 `queue:restart` 不构成静止状态。
- 排空全部源端运行，或捕获应用一致的恢复切点，包含 SQL 及全部就绪、延迟和已保留的队列 job。仅备份数据库无法重建由队列承载的定时器、重试或活动。
- 记录每个非终态工作流 ID 归哪个运行时所有。信号、查询、更新、取消、终止、修复和结果读取必须继续遵循该归属记录。

### 2. 应用与起点对应的规则 {#2-apply-the-rule-for-your-starting-point}

#### 从 Workflow v1 迁移 {#from-v1}

- **正在进行的运行**在 v1 上运行完毕。在每个 v1 运行进入终态之前，请保留 v1 软件包、其数据表、Laravel 队列使用方和队列状态，以及原始 `APP_KEY`。Server 无法导入 v1 历史，非 PHP Worker 也无法重放它。
- **新运行**在金丝雀验证通过后，通过 PHP SDK 客户端启动。
- **回滚**时，将新启动重新指向 v1 启动器：v1 运行时仍然完好。已经在 Server 上启动的运行留在 Server 上；让其 Worker 完成它们，或取消它们。不要将 SQL 恢复到更新的队列状态之上。

#### 从嵌入式 2.0 迁移 {#from-embedded-v2}

- **正在进行的运行**在嵌入式运行时上原地运行完毕，或对符合条件且已静止的运行执行受支持的导出、试运行和原子导入，将其迁移到 Server。请按照[导入符合条件的嵌入式运行](/docs/polyglot/embedded-to-server/#phase-e-import-eligible-embedded-v2-runs)操作。导入会拒绝脱敏历史、已租出的任务、正在运行的活动尝试及其他不安全快照。单独的历史导出只是审计数据；只有经过验证的导入才会创建由 Server 管理的状态。
- **新运行**在 Server 发现、命名空间、Worker 注册和任务队列检查都通过后，通过 PHP SDK 客户端启动。
- **回滚**时，将新启动重新指向嵌入式启动器。导入失败不会写入部分运行。导入提交后，该运行归 Server 所有；不要恢复嵌入式副本。

### 3. 切换流量前验证服务模式 {#3-prove-service-mode-before-switching-traffic}

1. 配置一个命名空间、任务队列和稳定的工作流/活动类型集。
2. 在旧运行时旁启动 Server 及其 SDK Worker。
3. 验证 Server 发现、角色凭据、Worker 注册、公布的类型键、任务队列可见性和 Laravel 诊断。
4. 发送一个有唯一标识的影子/金丝雀订单，等待其在目标运维界面中得到终态结果。
5. 每次切换一个工作流族的新启动。防止同一业务键在两个运行时中都启动。
6. 保留源 Worker、队列状态、凭据、日志/事件和旧运维界面，直到全部源端运行都进入终态，或已完成受支持的自托管导入。

### 4. 退役旧运行时 {#4-retire-the-old-runtime}

当旧运行时拥有的每个运行都已进入终态或已被导入后，停止其队列 Worker，然后移除 `durable-workflow/workflow`、旧的工作流和活动类，以及 Waterline Composer 软件包。在删除旧工作流表之前，请按审计策略要求的期限保留其备份。退役软件包、队列、数据表、密钥或 Waterline 部署是最后一步，绝不是切换机制。

## 其他语言的 Worker {#other-languages}

工作流族在 Server 上运行后，Go、Python、Rust 或 TypeScript Worker 可以与你的 Laravel Worker 处理相同的命名空间、任务队列和类型键。活动输入和输出应保持语言中立：数组、对象、字符串、数字、布尔值和 null。Laravel for Go 和 Laravel for Rust 应用有各自的集成：参见 [Laravel Go 集成](/docs/polyglot/go/#laravel-go)和[从 Laravel workflows 迁移（Rust）](/docs/polyglot/rust-coming-from-laravel-workflows/)。

## 相关指南 {#related-guides}

- [PHP SDK](/docs/polyglot/php/) 及其 [Laravel 桥接处理器](/docs/polyglot/php/#laravel-bridge-handlers)
- [自托管 Server](/docs/polyglot/server/)
- [SDK 环境变量](/docs/polyglot/sdk-environment/)
- [从嵌入式迁移到 Server](/docs/polyglot/embedded-to-server/)：Server 端运维手册，包括导入符合条件的嵌入式运行
- [在服务模式运行时之间迁移](/docs/polyglot/runtime-migration/)
- [Workflow v1 文档](https://github.com/durable-workflow/workflow/tree/1.x)，即你要迁移的旧代码所对应的文档
