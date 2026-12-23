---
sidebar_position: 4
title: 从 Laravel 包迁移
description: 使用 PHP SDK 的 Laravel 桥接，将 Laravel 应用从 Workflow v1 或嵌入式 2.0 库逐步迁移到 Server。
tags:
  - laravel
  - migration
keywords:
  - Laravel Durable Workflow 迁移
  - v1 到 Server
  - 嵌入式库到 Server
  - durable-workflow/sdk Laravel 桥接
---

# 从 Laravel 包迁移

自托管 Server 管理持久状态、定时器和任务交付。你的 Laravel 应用保留其依赖注入、配置、Artisan、日志、事件和测试 fake，并使用 PHP SDK 的 Laravel 桥接启动工作流和运行 Worker。

嵌入式 Laravel 库（`durable-workflow/workflow`）在应用内部运行引擎。该库已冻结：只获得安全修复，不再增加新功能，也不会为现有用户移除任何内容。本页介绍如何将现有应用从该库（Workflow v1 或嵌入式 2.0 发布系列）迁移到 Server。要开始新项目？请按照[快速入门](/docs/quickstart/)和 [PHP SDK 指南](/docs/polyglot/php/)操作。

## 确定起点 {#starting-point}

| 起点 | 如何识别 | 正在进行的运行 | 详情 |
| --- | --- | --- | --- |
| Workflow v1 | `durable-workflow/workflow` 1.x。工作流继承 `Workflow\Workflow`，并在 `execute()` 生成器中使用 `yield`。 | 在 v1 上运行完毕。v1 历史无法导入 Server。 | [从 Workflow v1 迁移](#from-v1) |
| 嵌入式 2.0 | `durable-workflow/workflow` 2.x。工作流继承 `Workflow\V2\Workflow` 并实现 `handle()`。 | 在原处运行完毕，或将符合条件的运行导入 Server。 | [从嵌入式 2.0 迁移](#from-embedded-v2) |

两条路径的终点相同，并共享下面的步骤。只有代码改动和正在进行的运行的处理方式不同。

## 变化内容 {#what-changes}

| 关注点 | 迁移前：v1 或嵌入式 2.0 | 迁移后：Server |
| --- | --- | --- |
| 运行时负责方 | Laravel 应用运行引擎、历史、定时器和重放。 | 你的团队运维自托管 Server。Laravel 运行客户端和 Worker，而不是运行时。 |
| Composer 软件包 | `durable-workflow/workflow` | `durable-workflow/sdk`。它不依赖 `durable-workflow/workflow`。 |
| 进程 | Web 和 CLI 进程，加 Laravel 队列 Worker 或 Horizon。 | Web 和 CLI 进程，加 `php artisan durable-workflow:work`，以及 Server。 |
| 状态与队列 | 工作流行位于应用数据库；工作流、活动和定时器 job 位于 Laravel 队列。 | 历史和任务状态位于 Server 持久化存储。`DURABLE_WORKFLOW_TASK_QUEUE` 指定的是 Server 任务队列，而不是 Laravel 队列连接。你的数据库不需要工作流表。 |
| 工作流和活动标识 | PHP 类名（v1），或 `workflows.v2.types` 下的别名（嵌入式 2.0）。 | 字符串类型键，例如 `#[Workflow('orders.fulfill')]`，任何语言的 Worker 都可以处理。 |
| 运维界面 | 应用内的 Waterline Composer 软件包。 | 自 3.52.1 起[内置于 Server 的 Waterline](/docs/monitoring/#built-in-waterline)，在你启用之前保持关闭。 |

## 要求 {#requirements}

PHP SDK 3.51.0 及更高版本中的 Laravel 桥接要求 12.x 系列的 Laravel 12.77.0 或更高版本并搭配 PHP 8.2 或更高版本，或 13.x 系列的 Laravel 13.46.0 或更高版本并搭配 PHP 8.3 或更高版本。参见 [PHP SDK 要求](/docs/polyglot/php/#install)。较旧的 v1 应用可能需要先升级框架。升级期间须保持其 v1 运行时和未完成的运行完好无损。

## 1. 启动 Server {#start-a-server}

开发环境可启动[快速入门中的本地 Server](/docs/quickstart/#start-the-local-server)。共享环境请部署配置了角色凭据、TLS 和备份的[自托管 Server](/docs/polyglot/server/)，并创建应用将使用的命名空间，例如使用 `dw namespace:create production`。在现有应用旁运行 Server：此时应用本身无需任何改动。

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
| `DURABLE_WORKFLOW_WORKER_TOKEN` | 供 `durable-workflow:work` 进程使用的凭据。 |
| `DURABLE_WORKFLOW_AUTH_TOKEN` | 有意授权同时承担两种角色时，两种角色共用的单一凭据。 |

对于本地 Server，设置 `DURABLE_WORKFLOW_SERVER_URL=http://localhost:8080` 和 `DURABLE_WORKFLOW_AUTH_TOKEN=dev-token` 即可。如果应用的 `config/durable-workflow.php` 是由较早的 SDK 版本发布的，它会继续读取发布时使用的变量名；请重新发布该文件。

## 3. 移植工作流和活动代码 {#port-the-code}

在旧类旁编写新类，例如放在新的 `App\Durable` 命名空间下。在旧运行时上启动的每个运行都完成之前，请保留旧类，因为这些运行仍会重放它们。

| 迁移前 | 迁移后：PHP SDK |
| --- | --- |
| 工作流类继承 `Workflow\Workflow`（v1）或 `Workflow\V2\Workflow`（嵌入式 2.0）。 | 一个普通类，其 `#[Workflow('type.key')]` 方法接收 `WorkflowContext`。 |
| `yield activity(ReserveInventoryActivity::class, $id)`（v1）或 `activity(...)`（嵌入式 2.0）。 | `$context->activity('orders.reserve', [$id])`，按类型键寻址。 |
| 活动继承 `Activity`，实现 `execute()`（v1）或 `handle()`（嵌入式 2.0）。 | 一个普通类，其 `#[Activity('type.key')]` 方法接收 `ActivityContext`。该类由 Laravel 构造，因此依赖通过构造函数注入。 |
| `WorkflowStub::make(...)->start(...)` | 注入 `LaravelWorkflowClientInterface` 并调用 `start()`。 |
| `$connection`、`$queue` 或 `WorkflowOptions` 选择 Laravel 队列。 | `task_queue` 设置或 `DURABLE_WORKFLOW_TASK_QUEUE` 选择 Server 任务队列。 |
| `timer()` 和 `await()` 中的 `'30 minutes'` 字符串。 | 从 PHP SDK 3.9.0 起，支持相同的字符串以及 `DateInterval` 和 `CarbonInterval`。请将 ISO 8601 字符串改写为 `new DateInterval(...)`。参见[时长](https://php.durable-workflow.com/build/workflows-activities/#durations)。 |
| `WorkflowStub::fake()` | 应用代码使用 `DurableWorkflow::fake()`，处理器使用 SDK 的 Worker 测试工具。 |

请慎重选择类型键。从 v1 迁移时，为每个工作流和活动类选定一个稳定的字符串。从嵌入式 2.0 迁移时，沿用 `workflows.v2.types` 下的别名，使类型键保持不变。信号、查询、更新、子工作流、副作用和 Saga 的用法请参阅 [PHP SDK 指南](/docs/polyglot/php/)。

下面的示例为 `orders.fulfill` 预留库存。库存预留和所有业务事件使用方都必须幂等，因为重试或完成确认丢失后，活动可能执行多次。展开你的起点代码，与新版本进行比较。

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

新的工作流和活动使用字符串类型键。两个类都由 Laravel 构造，因此其依赖使用普通构造函数。重放工作流读取的内容应保持确定性并基于配置；数据库、网络、时钟和其他副作用应放在活动中：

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

## 4. 运行 Worker {#run-workers}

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
  php artisan durable-workflow:work
```

没有 `--queue` 覆盖时，Artisan Worker 轮询配置的 `orders` 任务队列。其“已注册并开始轮询”诊断会在正常轮询开始前列出运行时、命名空间、队列、带属性标记的工作流和活动类型，以及 Worker 凭据角色。请确认应用需要的每种类型都已列出。

Worker 通过 Laravel 的 PSR logger 输出生命周期、重试、处理器失败和关闭诊断，并通过 Laravel 事件分发 `DurableWorkflow\Bridge\Event\WorkerDiagnosticEvent`。

请让旧的 Laravel 队列 Worker 在旁边继续运行：在旧运行时上启动的每个运行仍归它们所有。

## 5. 逐步迁移 {#drain-cut-over-roll-back}

旧软件包和 Server 是两个独立的系统。运行在哪里启动，就留在哪里；修改 Composer 依赖不会迁移任何内容。

1. **先用一个订单试一试**。用一个你认得出的工作流 ID 启动运行，并等待结果。`dw workflow:describe <workflow-id>` 和 Waterline 会显示每个步骤。
2. **切换新的启动，每次只切换一种工作流**。确保同一个订单不会在两个系统中都启动。
3. **把信号、查询和取消发送到启动该运行的系统**。你的应用必须记住是哪一个系统。
4. **让旧的运行执行完毕**。在最后一个运行结束之前，请保留旧的类、Laravel 队列 Worker、队列数据、工作流数据表和原始的 `APP_KEY`。
5. **不再有未结束的运行时，移除旧软件包**。先停止它的队列 Worker，再移除 `durable-workflow/workflow`、旧的类和 Waterline 软件包。只要还需要这些记录，就保留旧数据表的备份。

**如需退回**，请将新的启动重新指向旧代码。已在 Server 上启动的运行会留在那里。让它们执行完毕，或者取消它们。

### 从 Workflow v1 迁移 {#from-v1}

这些运行只能在 v1 上结束。Server 无法导入它们，用其他语言编写的 Worker 也无法读取它们。

### 从嵌入式 2.0 迁移 {#from-embedded-v2}

很快就会结束的运行可以留在原处。其他运行可以在未结束时迁移：正在等待信号、定时器或活动的运行会在 Server 上继续，工作流 ID 和历史保持不变。这需要 Server 3.75.0 或更高版本。

Server 会先检查能否继续该运行。如果不能，它会说明原因，并且不保存任何内容。已经结束的运行也可以导入，以便把所有记录集中在一处。这些运行只需要第 2 步中的导出，以及第 3 步和第 4 步。

1. **准备好一个 Worker**。它包含[移植后的工作流和活动](#port-the-code)，使用相同的类型键，并按与旧代码相同的顺序执行相同的步骤。如果某个运行启动时，其工作流还没有类型键，那么该运行记录的是类名，因此请用这个名称注册工作流：

   ```php
   #[Workflow('App\\Workflows\\ProcessOrderWorkflow')]
   ```

2. **停止队列 Worker 并导出运行**。让 Worker 完成手头的工作。从现在起，不要再向该运行发送信号、更新或取消，否则它们会丢失。

   ```bash
   php artisan workflow:v2:history-export order-201 \
     --output=storage/workflow-history/order-201.json
   ```

   不要对导出内容脱敏。Server 需要真实的输入和结果。

3. **试运行导入**。这不会改变任何内容。`SERVER` 是 Server 的地址，`ADMIN_TOKEN` 是管理员令牌，`import_id` 是你自选的名称：

   ```bash
   curl -X POST "$SERVER/api/workflows/import/embedded-v2?dry_run=true&import_id=orders-cutover" \
     -H "Authorization: Bearer $ADMIN_TOKEN" \
     -H "X-Namespace: production" \
     -H "X-Durable-Workflow-Control-Plane-Version: 2" \
     -H "Content-Type: application/json" \
     --data-binary @storage/workflow-history/order-201.json
   ```

   响应为 `200` 并包含 `"eligible": true`，或者为 `422`，其中每个原因都有一个 `rule` 和一条消息。

4. **导入运行**。发送相同的请求，但去掉 `dry_run=true&`。响应为 `201`。如果再次发送，响应为 `200` 并包含 `already_imported`，不会有任何变化。

5. **终止旧副本**。请在重新启动队列 Worker 之前完成这一步。否则两边都会继续该运行，并重复调用它的活动：

   ```php
   use Workflow\V2\WorkflowStub;

   WorkflowStub::load('order-201')->terminate('Imported into the Server');
   ```

6. **检查运行是否继续**，使用 `dw workflow:describe order-201`。从现在起，信号、查询、更新和取消都发送到 Server。定时器保持原定时间。如果该时间在迁移期间已过，工作流会立即继续。

#### Server 不接管的运行 {#open-runs-not-imported}

让这些运行在你的应用中结束：

| 未结束的运行 | 响应中的 `rule` |
| --- | --- |
| 正在等待或曾经等待过条件（带闭包的 `await`） | `open_run.condition_wait` |
| 启动过子工作流，或者本身就是子工作流 | `open_run.child_workflow`, `open_run.child_of_parent` |
| 正在等待带超时的信号，或者曾等待但没有等到 | `open_run.signal_timeout` |
| 使用 `select()` 等待多个结果中的第一个 | `open_run.selection` |
| 有包含活动和定时器以外成员的并行组，或者组中嵌套了组 | `open_run.group_member`, `open_run.nested_group` |
| 为整个工作流设置了超时 | `open_run.workflow_timeout` |
| 取消后已经在执行清理 | `open_run.cancellation_delivered` |
| 有已取消的定时器 | `open_run.timer_cancelled` |
| 使用消息流 | `open_run.message_stream` |
| 已接受某个更新，但工作流尚未应用 | `open_run.update_not_applied` |
| 有失败的工作流任务或活动任务 | `open_run.task_failed` |
| 固定到某个 Worker 兼容性标记 | `open_run.compatibility` |

以下情况你可以自行解决：

| 响应中的 `rule` | 处理方法 |
| --- | --- |
| `tasks.leased_task_present` | 仍有队列 Worker 持有任务。停止 Worker，等待任务完成，然后重新导出 |
| `bundle.redacted_payloads` | 重新导出，不要脱敏 |
| `bundle.integrity_failed` | 文件在导出后被修改过。请重新导出 |
| `workflow.non_terminal_not_current` | 该工作流有更新的运行。请导出那一个 |
| `workflow.source_runtime_unsupported` | 只能导入嵌入式 2.0 软件包的运行，不能导入 Workflow v1 或 Server 的运行 |

## 其他语言的 Worker {#other-languages}

工作流族在 Server 上运行后，Go、Python、Rust 或 TypeScript Worker 可以与你的 Laravel Worker 处理相同的命名空间、任务队列和类型键。活动输入和输出应保持语言中立：数组、对象、字符串、数字、布尔值和 null。Laravel for Go 和 Laravel for Rust 应用有各自的集成：参见 [Laravel Go 集成](/docs/polyglot/go/#laravel-go)和[从 Laravel workflows 迁移（Rust）](/docs/polyglot/rust-coming-from-laravel-workflows/)。

## 另请参阅 {#related-guides}

- [PHP SDK](/docs/polyglot/php/) 及其 [Laravel 桥接处理器](https://php.durable-workflow.com/frameworks/laravel/#choose-an-explicit-list-of-classes)
- [在生产环境中运行 Server](/docs/deployment/)
- [Workflow v1 文档](https://github.com/durable-workflow/workflow/tree/1.x)，即你要迁移的旧代码所对应的文档
