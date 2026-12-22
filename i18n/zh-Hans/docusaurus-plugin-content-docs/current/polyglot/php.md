---
sidebar_position: 9
title: PHP SDK
tags:
  - php
  - sdk
  - workers
  - polyglot
keywords:
  - sample-app
  - Durable Workflow PHP SDK
  - PHP 远程 Worker
  - PHP 独立 Server 客户端
---

# PHP SDK {#php-sdk}

## 试用 Sample App {#try-the-sample-app}

Sample App 中的 [`php-laravel`](https://github.com/durable-workflow/sample-app/tree/main/apps/php-laravel) 应用是一个标准 Laravel 应用，它通过 PHP SDK 以服务模式运行工作流。克隆 Sample App，或[在 GitHub Codespaces 中打开它](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)，然后运行：

<!-- docs-example id="sdk.php.sample-app-php-laravel" -->
```bash
scripts/dev php-laravel
```

该命令先启动本地 Server 和 Waterline，再启动应用及其 Worker。应用的 README 列出了应先阅读的文件，`scripts/dev test php-laravel` 会针对该应用运行共享的订单审批场景。

对于希望不通过 Sample App、直接将 SDK 添加到现有项目的用户，下方由包维护的快速入门和 API 参考仍是直接路径。

分步入门、框架路径、测试、部署及故障排查请使用编写的 [PHP 开发者门户](https://php.durable-workflow.com/)。精确的构造函数签名、返回类型和异常类请查看单独的[生成 API 参考](https://php.durable-workflow.com/api/)。门户的[机器可读契约](https://php.durable-workflow.com/quickstart-contract.json) 将包、运行时形式、角色凭据、随包源码文件、预期结果及已发布制品冒烟测试定义为一条经过测试的路径。

要将应用从嵌入式 Laravel 库（`durable-workflow/workflow`）或 Workflow v1 迁移出来？请按照[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)操作。

## 要求 {#requirements}

- 框架无关的 SDK 需要 PHP 8.1 或更高版本
- PHP SDK 3.51.0 及更高版本中的 Laravel 服务模式桥接：需要 PHP 8.2 或更高版本，以及 12.x 中的 Laravel 12.77.0 或更高版本，或 13.x 中的 Laravel 13.46.0 或更高版本（需 PHP 8.3 或更高版本）

## 安装 {#install}

安装当前已发布的 PHP SDK。下方精确依赖约束由根据注册表刷新的已发布制品权威数据生成，Composer 将解析后的包记录在 `composer.lock` 中：

<!-- docs-example id="php.sdk.install" -->
```bash
composer require %%artifact.publishedPhpSdkComposerPackage%%
```

SDK 使用官方 `apache/avro` Composer 包处理公开负载封装。其生产依赖图不包含 Laravel、Illuminate、`durable-workflow/workflow` 和 `durable-workflow/server`。

从 3.61.0 起，二进制 Avro 解码器执行所有 Durable Workflow SDK 共享的限制。一个负载最多解码出 1,048,576 个值，每个值和每个映射键各计一次；超出时以 `avro_value_limit_exceeded` 拒绝。数组或映射块声明的条目数多于负载中剩余字节数时，会在分配任何内存之前以 `avro_block_count_exceeds_input` 拒绝；嵌套上限仍为 1,024 层。每次拒绝都是 `CodecException`，其消息以对应的代码开头。`new AvroPayloadCodec(maxValues: ..., maxDepth: ...)` 以 `Client(codec: ...)` 传入，用于设置限制。`maxDepth` 只能降低嵌套上限，例如降到 64，而更低的限制也会拒绝工作流历史中已记录的负载。

## 启动并检查工作流 {#start-and-inspect-a-workflow}

SDK 维护的快速入门创建干净的 Composer 项目，定义带特性的工作流和活动，启动 Worker，启动唯一工作流，并等待结果。随包提供的同一套 `bootstrap.php`、`worker.php` 和 `client.php` 从包中安装，并由受保护的已发布制品冒烟测试执行，因此本页不维护另一套代码清单。

只需选择运行时连接值：

| 运行时 | 传给 `Client` 的值 | SDK 请求路径行为 |
| --- | --- | --- |
| 自托管 Server | 不带路径的源地址，如 `http://localhost:8080` | 添加一个 `/api` 段；调用方不追加 `/api`。 |

打开[经过测试的 PHP 路径](https://php.durable-workflow.com/) 查看精确命令及可见源码。客户端操作读取 `DURABLE_WORKFLOW_CLIENT_TOKEN`；Worker 轮询读取 `DURABLE_WORKFLOW_WORKER_TOKEN`。指南将凭据保存在独立进程中，不回显或提交任何一个值。

`Worker::register()` 发现同一源码文件中的 `#[Workflow]` 和 `#[Activity]` 处理器。指南也记录面向可调用对象的直接 `registerWorkflow()`/`registerActivity()` 替代方式。随包文件在独立项目、SDK 检出、已安装包，或将其放在 Composer `vendor/` 目录旁的试验环境/容器中运行时，引导文件让用户无需选择自动加载器路径。

发生 Continue-As-New 转换后，`WorkflowHandle` 跟随当前运行。如果某操作必须限定在某个特定运行，请使用其选定运行方法。

## 生命周期、更新、计划与可见性 {#lifecycle-updates-schedules-and-visibility}

当前公开客户端不限于处理选定运行的结果：

- `WorkflowHandle` 提供 `describe`、`result`、`signal`、`query`、`cancel` 和 `terminate`，并有选定运行变体保障特定运行操作的安全性。
- `Client` 提供带 Server 过滤和分页的 `listWorkflows`，以及 `workflowHistory`、`updateWorkflow`、`cancelWorkflow` 和 `terminateWorkflow`。
- `requestCancellation()` 向协作 Worker 请求有时限的清理。现有的 `cancel()` 和 `cancelWorkflow()` 立即关闭运行。编写及恢复契约见[协作式取消](/docs/polyglot/cancellation)。工作流代码可以通过[取消作用域](/docs/polyglot/cancellation#cancellation-scopes)取消自身的一部分。
- 计划方法覆盖创建、描述、列出、更新、暂停、恢复、触发、补跑及删除。
- 运维可见性包括 `listNamespaces`、`listWorkers` 和 `listTaskQueues`，以及对应的描述方法。

远程 Worker 通过 `registerWorkflow`、`registerActivity`、`registerQuery` 和 `registerUpdate` 注册工作流、活动、查询及更新处理器。完整参数及返回类型见生成的 [PHP SDK API 参考](https://php.durable-workflow.com/api/)。

## 更新验证器 {#update-validators}

从 PHP SDK 3.32.0 起，工作流可以在接受更新之前拒绝它。在工作流类的方法上、紧挨其 `#[Update]` 处理程序添加 `#[UpdateValidator]`。底层形式是 `Worker::registerUpdateValidator($workflowType, $updateName, $callable)`，需在 `registerUpdate()` 之后调用。

```php
use DurableWorkflow\Attribute\Update;
use DurableWorkflow\Attribute\UpdateValidator;
use DurableWorkflow\Worker\QueryContext;

final class OrderWorkflow
{
    #[Update('approve')]
    public function approve(QueryContext $context, int $amount): int
    {
        return $amount;
    }

    #[UpdateValidator('approve')]
    public function validateApprove(QueryContext $context, int $amount): void
    {
        if ($amount <= 0) {
            throw new \DomainException('The amount must be positive.');
        }
    }
}
```

验证器接收一个包含运行已提交历史的 `QueryContext`，后面跟着更新的参数。Worker 会向 Server 声明验证器，并同时轮询工作流任务和更新验证任务。如果 Server 没有声明同步更新验证，注册会以 `update_validation_tasks_unavailable` 被拒绝。对每个验证任务，Worker 只运行验证器：

- 正常返回即批准更新，Server 随后接受它。
- 抛出异常或返回 `false` 时，会以 `update_validator_rejected`、异常消息和类名，以及异常 `errors()` 方法返回的字段错误拒绝更新。更新永远不会被接受，其处理程序也永远不会运行。Server 只把拒绝记录为审计事件 `UpdateRejected`。
- 尝试调度持久工作会被 `UpdateValidatorCommandRefused` 拒绝，从而拒绝该更新。

在客户端，`updateWorkflow()` 会抛出 `UpdateFailed`。`rejectedByValidator()` 用于识别验证器拒绝，`validationErrors()` 返回其字段错误。当 Server 未能及时得到决定时，`validationFailed()` 为 true；此时没有任何内容被接受，请使用同一个请求 ID 重试。

验证器从不在重放期间运行。每次验证只能看到在其自身任务之前提交的历史，因此两个同时进行的验证可能都通过一项本应只有一个通过的检查。带验证器的 Worker 不使用携带的工作流轮询。Worker 拦截器通过 `executeUpdateValidation()` 包裹更新验证任务，能看到验证器的决定，但无法更改。

## 感知重放的工作流日志 {#workflow-logging}

Worker 在每个工作流任务中都会从历史重放工作流，因此工作流代码中的普通日志调用会为每个已完成的步骤重复一次。PHP SDK 3.32.0 及更高版本提供 `$context->logger()`。它返回一个 PSR-3 日志记录器，通过你传给 `Worker` 的日志记录器（命名参数 `logger`）写入，并且只在代码运行到运行的已提交历史之外时写入：

```php
use DurableWorkflow\Worker\WorkflowContext;

function approve(WorkflowContext $context, string $orderId): string
{
    $context->logger()->info('Approval started', ['order_id' => $orderId]);
    $decision = $context->activity('review', [$orderId]);
    $context->logger()->info('Review finished', ['decision' => $decision]);

    return $decision;
}
```

每一行都包含 `namespace`、`workflow_type`、`workflow_id` 和 `workflow_run_id`。`$context->replayState()` 返回 `WorkflowReplayState::Replaying`、`Executing` 或 `Unavailable`，`isReplaying()` 是其布尔形式。它们仅用于诊断；切勿据此选择工作流命令。

只有在 Worker 提交运行该代码的工作流任务并且 Server 接受之后，才会写入日志行。被取代的重放、被 Server 拒绝的推测性重放以及被拒绝的完成都不会写入任何内容。在未记录步骤的情况下等待挂起的子工作流或操作句柄的代码只记录一次，由越过该等待的任务写入。在 side effect 闭包内调用 `logger()` 不会写入任何内容。

如果 Worker 在 Server 接受与写入之间终止，这些日志行会丢失。这是一个进程日志记录器，而不是用于业务效果的 outbox。请让日志处理程序保持快速且非阻塞：等待网络的处理程序会阻塞 Worker，并可能使其丢失任务租约。日志记录器的失败会被捕获，绝不会改变工作流的命令。

## 活动重试上下文与所属运行 {#activity-retry-context}

从 Native Server 3.35.0 开始，未设置 start-to-close、schedule-to-close 或心跳超时的新远程活动，每次尝试的默认期限为一小时。请参阅[命名空间设置和期限规则](./activity-options.md#default-remote-activity-deadline)。没有重试策略时，活动只有[一次尝试](./activity-options.md#default-attempts)。

PHP SDK **3.6.1 及以上版本**在服务模式活动中提供 `$context->retryInfo`、`$context->workflowId` 和 `$context->runId`。对于有次数上限的策略，使用 `$context->retryInfo->isLastConfiguredAttempt() === true` 判断是否已到达配置的最后一次尝试。`attemptNumber` 保留最初收到的尝试编号。

重试快照区分三种状态：`policyProvided === false` 表示领取的任务未提供策略；提供的根值 `null` 表示未知的旧版策略；对象中显式设置的 `max_attempts: null` 才表示无限次尝试。仅凭 `maxAttempts()` 返回 `null` 不能认定重试次数无限。SDK 不会自行补充默认次数上限。取消、不可重试的失败、工作流关闭和期限届满都可能在次数用尽之前终止执行。

工作流 ID 和运行 ID 标识活动最初所属的运行。旧版任务中缺失的身份仍为 `null`。本地活动保留已知的父级 ID，但不会继承远程活动的重试策略。向所属工作流发送信号时，必须具备这两个 ID，用 `runId` 固定目标运行，并在各次重试中复用同一个业务事件的稳定请求 ID。

业务事件的信号处理必须保持幂等。仅有稳定的请求 ID 并不能保证信号只被接收一次。

请参阅 PHP SDK 指南中的[最后一次尝试检查与向自身运行发送信号的完整示例](https://php.durable-workflow.com/build/workflows-activities/)。

## 活动的逻辑执行标识 {#activity-identity}

PHP SDK **3.10.0 或更新版本**提供从活动领取中收到的只读可空 `ActivityContext::activityExecutionId`。它标识跨重试的逻辑活动。`workflowId` 和 `runId` 标识所属工作流实例和运行；`activityAttemptId` 标识一次尝试。不要用任务、尝试或会话 ID 替代缺失的逻辑执行 ID。

SDK 原样保留收到的非空字符串。省略、null、空字符串或非字符串标识值会产生 `null`。不可用时请使用应用自有的业务键。[SDK 服务键示例](https://php.durable-workflow.com/build/workflows-activities/#inspect-retry-budget-and-the-owning-workflow)展示了回退方式；[属性参考](https://php.durable-workflow.com/api/classes/DurableWorkflow-Worker-ActivityContext.html#property_activityExecutionId)定义了公开 API。按应用和副作用限定键，为不同副作用使用不同键，并与目标系统核对不确定结果。标识是公开元数据，不是领取权限，也不保证外部副作用恰好执行一次。

普通远程回调和协作式监督远程回调读取实际领取字段。会话回调仅在其领取包含该字段时提供它。没有 Server 准入的 inline-local 和 Server-free 回调具有 `null` 执行标识，即使已知父工作流/run ID。历史 prepared-local 源码传递经过验证的准入 ID；这种源码行为不代表支持原生 prepared-local。这些是源码和数据流边界，不是所有执行模式下已安装环境的重试观察结果。

## 活动心跳 {#activity-heartbeats}

对于远程活动，在有界工作期间调用 `ActivityContext::heartbeat($details)`，并在配置的心跳超时到期前留足时间。第一个窗口从运行时领取任务开始，而不是 PHP 收到任务时开始。请求延迟、暂停和传输重试都会消耗该窗口。请遵循[发送节奏建议](../features/heartbeats.md#heartbeat-cadence-and-receipts)。

该方法返回 `void`。在直接处理器路径中，停止响应会抛出 `ActivityCancelled`。`Client::heartbeatActivityTask()` 的 HTTP 和传输故障表现为 `ServerException`。协作监督下的 Worker 在心跳或所有权检查失败时，可能停止或放弃回调，而不是向活动代码返回正常响应。不要假定清理代码总会执行，不要忽略权限丢失错误，也不要在失去权限后提交成功结果。

### 从已确认的心跳恢复 {#resume-activity-checkpoint}

当工作进程和 Server 都支持第 1 版心跳恢复协议时，带有应用详情的心跳可以为逻辑活动执行提交检查点。重试开始时，用 `$context->lastHeartbeatCheckpoint()` 读取固定的快照及原始确认时间。支持该协议但没有已记录详情的尝试返回 `null`。不支持的上下文报告 `ActivityHeartbeatResumeUnavailable`。

如果心跳确认丢失，请从 Server 实际提交的状态恢复。活动的重试策略和截止时间仍然适用。重复外部操作前，请使用稳定的幂等键并核对服务提供方的回执。外部操作有独立的提交边界。 [活动重试与幂等性](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [SDK 检查点示例](https://github.com/durable-workflow/sdk-php/blob/3.33.0/docs/sdk-reference.md#resume-an-activity-from-its-last-acknowledged-heartbeat).

如果外部操作要求独占所有权，请让服务提供方拒绝过期的隔离令牌（fencing token）。

## 运行远程 PHP Worker {#run-a-remote-php-worker}

工作流处理器是普通可调用对象，以直线代码在受管理的 Fiber 中运行。直接调用 `WorkflowContext::activity()` 等操作；SDK 在持久化决策处暂停 Fiber，在重放时返回已记录结果，不重复外部活动。不要将工作流声明为 Generator，也不要 yield `WorkflowContext` 命令：Generator 结果会被拒绝。受管理的 Worker 注册其工作流和活动类型名，轮询公开 Worker 协议，发送心跳，完成或标记任务失败，并在 `pcntl` 可用时处理优雅关闭。

### 首次完成选择 {#first-completion-selection}

使用 `WorkflowContext::select()` 启动两个独立的成员，例如活动、子工作流、定时器、条件等待或一组子工作流，并在首个持久化提交的胜出项处恢复。Native Server 只接纳它在 `selection_member_pairs` 中列出的组合，并拒绝其他形态；参见[选择组合](../features/concurrency.md#selection-pairs)。返回的 `SelectionResult` 包含稳定的成员键和标识，以及每个成员的一个句柄：

```php
$selected = $ctx->select([
    'resolver' => fn () => $ctx->activity('resolve-request', [$requestId]),
    'deadline' => fn () => $ctx->sleep(2),
]);

if ($selected->key === 'deadline') {
    $selected->handles['resolver']->cancel();
}
```

选择不会取消未胜出的操作。在句柄上调用 `await()` 消费其最终结果，或调用 `cancel()` 记录显式取消。即使重复或后来的输入和终态事件以不同顺序交付，冷启动 Worker 或完整历史重放仍消费已记录的胜出项。`cancel()` 返回 void，不报告其终态结果。只有 `SelectionOperationCancelled` 历史能证明取消胜出；重放会越过未有对应记录的取消请求，如果操作先完成，`await()` 仍返回该结果。

### 时长 {#durations}

从 PHP SDK 3.9.0 起，工作流定时器和超时接受时长字符串和时间间隔。
`sleep()`、`deferTimer()`、`waitCondition()` 和 `deferCondition()` 的 `timeout`、活动超时选项、
子工作流的 `execution_timeout_seconds` 和 `run_timeout_seconds` 选项，以及服务操作的
`wait_timeout_seconds` 选项，均接受 int 或 float 秒数、`'30 minutes'` 之类的字符串，
或 `DateInterval`、`CarbonInterval`：

```php
use Carbon\CarbonInterval;

$verified = $ctx->waitCondition(
    static fn (): bool => $ctx->signals('verify') !== [],
    key: 'email-verified',
    timeout: '30 minutes',
);

$ctx->sleep(CarbonInterval::hours(2));

$receipt = $ctx->activity('payments.capture', [$orderId], [
    'start_to_close_timeout' => '30 seconds',
    'schedule_to_close_timeout' => '10 minutes',
]);
```

每个值只转换一次，向上取整为整秒，因此 `'30 minutes'`、`1800` 和
`CarbonInterval::minutes(30)` 记录的历史相同。字符串的转换方式与嵌入式 Laravel 库中的 `timer()` 和
`await()` 完全相同，因此迁移到服务模式时，时长无需修改即可沿用。SDK 会拒绝 `'PT30M'` 之类的 ISO 8601 字符串（请改为传入
`new DateInterval('PT30M')`）、负值、月或更长日历单位的小数部分、超过 15 位整数数字的部分，
以及无法解析的文本。`'30'` 之类的数字字符串保持原有含义：定时器和条件超时会将其向上取整为
整秒，而活动和子工作流选项会原样传递。零时长对定时器、条件等待和 `wait_timeout_seconds` 有效；活动和子工作流超时
至少需要一秒。更早的 SDK 版本只接受秒数。PHP SDK 3.9.0 将 `nesbot/carbon` 添加为必需依赖，用于解析时长。
PHP SDK 3.52.0 及更高版本要求 Carbon 3.15.2 或更高版本（`^3.15.2`），并不再支持 Carbon 2，因为 Carbon 2 没有修复
[GHSA-5m4p-gmwq-gpww](https://github.com/advisories/GHSA-5m4p-gmwq-gpww) 和
[GHSA-2v85-79j8-g549](https://github.com/advisories/GHSA-2v85-79j8-g549)。
如果你的应用的其他依赖把 Carbon 锁定在 2.x，请先迁移到 Carbon 3，再更新 SDK。包含毫秒或微秒部分的超大时长字符串在
Carbon 3 上转换出的整秒数可能与 Carbon 2 不同。在使用 Carbon 3 的 Worker 重放 Carbon 2 上记录的历史之前，请检查这些时长，
或改用整数秒。
[PHP SDK 时长参考](https://php.durable-workflow.com/build/workflows-activities/#durations)列出了所有单位。

## 对重放安全的工作流时间 {#replay-safe-workflow-time}

`WorkflowContext::replayNow()` 以 `DateTimeImmutable` 返回对重放安全的 UTC
业务时间。在普通入口处，它是任务 `replay_clock`（Server 3.6.0 及更高版本）中的运行开始时间（对重新驱动的后继运行而言，是原始运行的开始时间）。在每个受支持的已消费持久步骤（活动、定时器、子工作流、
经过验证的组）之后，它是该步骤的记录时间。标记为使用 v1 解析
时钟的条件等待在被信号满足时，返回其记录的解析时刻（PHP SDK 3.39.0 及更高版本，
并搭配原生 Server 3.34.0 或 Workflow 2.48.0）。其他任何已满足的条件等待都会保留
之前的值，超时的条件等待返回其超时定时器的记录时间（PHP SDK 3.37.0 及更高版本）。
参见[条件等待](./python.md#condition-wait-clock)。在持久步骤之间重复读取会返回同一个
值，每次重放都会返回相同的值。在 `select()` 之后，时钟返回已记录的选择决定时间（PHP SDK 3.36.0 及更高版本），即使落选成员稍后才完成也是如此。请按流偏移量、发件箱序列或工作流本地计数器排列发出的事件，而不要按此时间戳排序。

当 SDK 无法证明时间时，它会抛出 `DurableWorkflow\Exception\ReplayClockUnavailable`。
这包括副作用、版本标记和本地活动，在 Core 为其定义持久化时间之前，它们保持
不可用。紧接在这类步骤之后的时钟读取在不同运行器之间或混合集群中不可移植；参见
[内联步骤之后的时钟读取不可移植](./python.md#inline-step-clock-reads)。查询处理器和更新处理器读取历史快照，从不重建工作流主体。完整列表、发布
状态以及升级说明，请参见[跨 SDK 的时钟语义](./python.md#advancing-replay-clock)。

## 超时清理与历史预算 {#timeout-cleanup-and-history-budget}

PHP SDK 3.63.0 及更高版本在启动时设置
[截止时间触发的清理](../features/timeouts.md#timeout-cleanup)。
`Client::startWorkflow()`、`signalWithStart()` 和 `prepareSignalWithStart()`
接受 `timeoutCleanupSeconds`，仅在设置时才发送。子工作流接受
`timeout_cleanup_seconds` 选项，可以用秒数或任意时长形式表示。如果清理时限超出
1 到 86,400 秒的范围，或者不短于你设置的每个超时，SDK 会在发送请求之前拒绝它。
当队列上没有任何存活的 Worker 声明超时清理时，启动会抛出
`DurableWorkflow\Exception\TimeoutCleanupNotSupported`。这对应 Server 的
`422 timeout_cleanup_not_supported`，队列位于 `$taskQueue` 中。PHP Worker 在以
`enableCooperativeCancellation: true` 运行时声明超时清理。

```php
$client->startWorkflow('orders.process', $orderId, 'orders',
    executionTimeoutSeconds: 3600,
    timeoutCleanupSeconds: 120,
);
```

`WorkflowContext::historyBudget()` 返回 Server 针对当前工作流任务的
[历史预算](../features/continue-as-new.md#history-budget)：`eventCount`、
`sizeBytes`、`fanOut`、`pressure`、`pressureDimensions` 和
`continueAsNewRecommended`。首次执行会把读取到的值作为副作用记录到历史中，
之后每次重放都返回记录的值。因此，根据建议继续为新运行的循环在每次重放时
都会在同一次迭代处继续。每次调用会记录一个事件。

## 入口兼容性与恢复 {#entry-compatibility-and-recovery}

**已发布支持。** PHP SDK 2.5.4 引入了下述入口保护，Server 2.9.9 提供了配套的路由和恢复支持。这些是相应功能的最低支持版本；请安装当前稳定版本以获取安全修复。

托管 Worker 会在进入处理器的 Fiber 前检查已记录的位置参数。缺少必需参数或声明的 PHP 类型不兼容时，会抛出 `DurableWorkflow\Exception\WorkflowEntryArgumentsMismatch` 并报告任务原因 `workflow_entry_arguments_mismatch`。可选参数的默认值只用于省略的输入，绝不会替换不兼容的已记录值。成功进入后抛出的 `TypeError` 仍属于应用失败。

Worker 会自动声明 `workflow_entry_arguments_validation`。在配套 Server 支持下，被拒绝的任务会阻止重放，原运行则保持非终态。较旧的运行时可能改为重试失败任务，因此仅升级 SDK 并不能确立完整的恢复契约。

使用 `Client::describeWorkflow($workflowId, $runId)` 和指定运行的调试端点检查原运行。先恢复兼容代码，再调用 `Client::repairWorkflow($workflowId, $runId)`，然后确认同一个运行在不改变输入、历史、路由标识和截止时间的情况下继续执行。不要在工作流方法体中捕获此失败，也不要反复修复不兼容代码。请参阅[服务模式恢复流程](../failures-and-recovery.md#service-entry-recovery)和[定义路由](./worker-compatibility-routing.md#definition-fingerprint-evolution)。

## Laravel 和 Symfony 桥接 {#laravel-and-symfony-bridges}

从 PHP SDK 3.51.0 起，Laravel 桥接通过[所有 SDK 共用的环境变量](./sdk-environment.md)读取 Server URL、凭据、命名空间和任务队列。

要将现有 Laravel 应用从 Workflow v1 或嵌入式库迁移到此桥接（包括排空和回滚），请按照[将 Laravel 应用迁移到服务模式](/docs/laravel-adoption/)操作。

### 注册 Laravel 桥接的处理器 {#laravel-bridge-handlers}

Laravel 服务模式 Worker 只处理 `config/durable-workflow.php` 中 `handlers` 列出的类。它从容器中解析每个列出的类，并注册其 `#[Workflow]` 和 `#[Activity]` 方法。它不会在应用中查找带属性的类，因此未列出的类永远不会被处理，Worker 也不会发出警告。新增工作流类或活动类时，请在同一次变更中把它加入列表：

```php
// config/durable-workflow.php
'handlers' => [
    App\Workflows\OrderWorkflow::class,
    App\Activities\OrderActivities::class,
],
```

`php artisan durable-workflow:worker` 在 Server 上完成注册后，会输出它处理的工作流类型和活动类型：

```text
Registered and polling: runtime=localhost:8080 namespace=default queue=php-workers workflows=[orders.process] activities=[orders.charge, orders.refund] credential_role=worker.
```

请确认部署所需的每个类型都出现在 `workflows=[...]` 或 `activities=[...]` 中，包括 Rust 或 Python 工作流调用的活动。Worker 还会以 `worker.registered_and_polling` 记录相同的值，并在日志上下文中包含 `workflow_types` 和 `activity_types`，以便部署检查从日志中读取。`handlers` 列表为空时，Worker 会拒绝启动。PHP、Python 和 Rust 工作流传给同一活动的选项如何对应，见[各 SDK 的活动选项](./activity-options.md)。

## Worker 拦截器 {#worker-interceptors}

Worker 拦截器从 PHP SDK 3.32.0 开始提供。向 `Worker::create()`（或 `Worker` 构造函数）传入有序的 `interceptors`，即可围绕每个任务统一添加审计日志、指标标签、租户上下文或追踪，而无需在每个处理器中分别实现。每个拦截器都实现 `DurableWorkflow\Worker\Interceptor\WorkerInterceptor`；继承 `PassthroughWorkerInterceptor` 即可只实现所需的钩子。钩子的形式与 [Python](./python.md#worker-interceptors) 和 [Rust](./rust.md#worker-interceptors) SDK 拦截器一致。

下面的审计拦截器会记录每个工作流任务的结果和每次活动尝试：

```php
use DurableWorkflow\Worker;
use DurableWorkflow\Worker\Interceptor\ActivityInterceptorContext;
use DurableWorkflow\Worker\Interceptor\PassthroughWorkerInterceptor;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskInterceptorContext;
use DurableWorkflow\Worker\Interceptor\WorkflowTaskOutcome;
use Psr\Log\LoggerInterface;

final class AuditInterceptor extends PassthroughWorkerInterceptor
{
    public function __construct(private readonly LoggerInterface $audit)
    {
    }

    public function executeWorkflowTask(WorkflowTaskInterceptorContext $context, callable $next): WorkflowTaskOutcome
    {
        $outcome = $next($context);
        $this->audit->info('workflow task', [
            'workflow_id' => $context->workflowId,
            'workflow_type' => $context->workflowType,
            'attempt' => $context->workflowTaskAttempt,
            'replayed_history' => $context->replaying,
            'commands' => $outcome->commandTypes(),
        ]);

        return $outcome;
    }

    public function executeActivity(ActivityInterceptorContext $context, callable $next): mixed
    {
        $this->audit->info('activity started', [
            'activity_type' => $context->activityType,
            'attempt' => $context->attemptNumber,
            'workflow_id' => $context->workflowId,
        ]);
        try {
            return $next($context);
        } finally {
            $this->audit->info('activity finished', ['activity_type' => $context->activityType]);
        }
    }
}

$worker = Worker::create($client, 'orders', container: $container,
    interceptors: [AuditInterceptor::class]);
```

| 钩子 | 上下文 | `$next` 返回 |
| --- | --- | --- |
| `executeWorkflowTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `workflowId`, `runId`, `workflowTaskAttempt`, `historyLength`, `replaying`（另有 `replayState()`）, `updateId`, `observabilitySupported` | 包含命令副本的 `WorkflowTaskOutcome` |
| `executeActivity($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `activityType`, `arguments`, `attemptNumber`, `taskId`, `activityAttemptId`, `workflowId`, `runId`, `local`, `activityContext`, `observabilitySupported` | 活动结果 |
| `executeQueryTask($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `queryName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | 查询结果 |
| `executeUpdateValidation($context, $next)` | `workerId`, `taskQueue`, `namespace`, `task`, `taskId`, `workflowType`, `updateName`, `workflowId`, `runId`, `arguments`, `queryContext`, `observabilitySupported` | 包含 `approved`、`reason`、`message`、`failureType`、`validationErrors` 的 `UpdateValidationOutcome` |

拦截器按列出的顺序运行。首个拦截器是最外层包装：它在任务之前最先运行，在任务之后最后运行。每个钩子调用 `$next($context)` 继续链。配置追踪后，内置 Worker span 始终位于最外层，因此拦截器在当前活动的任务 span 内运行。

工作流任务拦截器不会破坏确定性：

- `executeWorkflowTask` 包裹生成一个工作流任务命令的工作流代码，每次任务尝试运行一次。当之前的工作流任务已记录命令时，`replaying` 为 `true`，此时工作流代码会先重新运行这段已提交的前缀。结果只包含本任务新增的命令；重放的命令绝不会被重新提交。
- `replayState()` 以 `WorkflowContext::replayState()` 所用的 `WorkflowReplayState` 报告同样的信息：`Replaying` 或 `Executing`。
- 重试的尝试（`workflowTaskAttempt > 1`）可能重复一个任务失败的结果，因此外部审计写入应保持幂等。
- 更新任务（设置了 `updateId`）针对已提交状态运行更新处理器，不会重新运行工作流主体；对于这类任务，`replaying` 只表示之前已有命令。
- Worker 准确提交工作流代码生成的命令。结果是一个副本；返回不同的结果，或向 `$next` 传入不同的上下文，都不会产生任何改变。
- 工作流代码产生的失败会原样到达 Worker，即使拦截器捕获了它并正常返回。
- 拦截器抛出的异常会使工作流任务失败。不会记录任何内容，Server 会重试该任务。跳过 `$next` 或多次调用它，会使任务以 `WorkflowTaskInterceptorViolation` 失败。

更新验证拦截器（`executeUpdateValidation()`）包裹在 Server 接受更新之前运行的更新验证器。它们以只读的 `UpdateValidationOutcome` 查看判定结果，但无法改变判定、更新的参数或验证器读取的历史：验证器始终使用 Worker 持有的任务副本，在自己的 Fiber 中以只读方式运行，Worker 以验证器自身的判定作答。拦截器抛出异常，或跳过 `$next`、多次调用它（`UpdateValidationInterceptorViolation`），都会以 `update_validation_worker_failed` 应答该任务，因此更新不会被接受，调用方可以重试。

活动拦截器和查询拦截器可以通过 `$context->withArguments(...)` 修改参数，也可以修改返回值，因为活动结果只记录一次，而查询不记录任何内容。活动异常会穿过所有拦截器，除非某个拦截器处理了它。活动拦截器包裹远程活动和本地活动；`local` 用于区分二者。启用协作式取消时，远程活动、协作式本地活动和预备本地活动的回调及其拦截器在活动的子进程中运行，因此那里的内存变更不会传回 Worker 进程。

### 容器与框架配置 {#worker-interceptor-configuration}

可以传入拦截器实例或类名。类名通过传给 Worker 的 PSR-11 容器解析，方式与带属性的处理器相同。没有容器时，类名对应的类不能有必需的构造函数参数。

在 Laravel 和 Symfony 服务模式中，在 `worker.interceptors` 下列出拦截器类。它们会按该顺序从框架容器中解析：

```php
// config/durable-workflow.php
'worker' => [
    'interceptors' => [App\Durable\AuditInterceptor::class],
],
```

```yaml
# config/packages/durable_workflow.yaml
durable_workflow:
  worker:
    interceptors:
      - App\Durable\AuditInterceptor
```

完整的拦截器契约见 [PHP SDK 参考](https://github.com/durable-workflow/sdk-php/blob/main/docs/sdk-reference.md#worker-interceptors)。

## 含二进制值的查询结果 {#query-binary-results}

PHP SDK 3.18.2 修复了包含嵌套 `AvroBinaryValue` 字节的有效 Avro 结果在查询完成时的问题。`result_envelope` 仍是权威表示。SDK 仅在无法编码为 JSON 时省略可选的普通 `result` 投影；普通 JSON 兼容结果保留该投影。

[已发布 PHP 3.18.2 / 原生 Server 3.9.1 的安装后验证](https://github.com/durable-workflow/sdk-php/pull/415#issuecomment-6858062312)（PHP 8.3.36、linux/amd64、SQLite）确认实际 Worker 对嵌套二进制字节、普通 JSON、有符号零和 `null` 的往返处理，以及 workflow 完成和 Worker 正常注销。这是兼容的查询修复，不会添加 capability，也不代表完整请求键或超时清理支持。参见 [PHP 查询指南](https://php.durable-workflow.com/build/messages/#register-a-read-only-query)。

## 稍后读取已接受的更新 {#read-an-update-outcome}

所选 PHP SDK %%artifact.publishedPhpSdkVersion%% 可通过稳定 ID 读取保留的更新，无需再次受理。`Client::updateOutcome($workflowId, $updateId)` 默认使用 `waitFor: 'completed'`：仍在等待时抛出 `UpdateStillPending`；已完成的结果可以合法地为 `null`。`updateOutcomeReceipt()` 默认使用 `waitFor: 'accepted'`，返回 Server 回执，以便将 `update_status`、`wait_timed_out` 与已完成结果分开检查。

这些 GET 读取要求 `update_outcome_reads` capability（原生 Server 3.6.0 及以上）。不支持时 SDK 抛出 `LogicException`，不会重新提交更新。首次 `updateWorkflow()` 的等待异常保留调用方请求 ID。待完成的 GET 读取保留 `updateId`，但原始请求键可能不可用：此时 `$pending->requestId` 为 `''`，表示未知。请继续使用该更新 ID 读取；切勿将空键、推测键或内部哈希键当作原始请求 ID 提交。

[已发布的 PHP 指南](https://php.durable-workflow.com/build/messages/#apply-a-tracked-update)展示处理器和客户端流程。[已安装 PHP 3.18.1 / 原生 Server 3.9.1 的验证](https://github.com/durable-workflow/sdk-php/pull/411#issuecomment-6855609359)确认从待完成到完成 null 的读取没有第二次更新受理，并验证了[完成请求大小处理](./server-config-reference.md#workflow-task-completion-size)。这些证据不代表共享 #216 的完整请求键验收或原生超时清理支持。

### 更新输入和重放失败 {#update-input-and-replay-failures}

从 PHP SDK 3.44.0 开始，如果 Worker 无法解码或绑定已领取更新的参数，它会在调用处理器之前报告 `update_argument_decode_failed` 和固定消息。该更新会失败，运行会继续。重放时，如果无法读取已持久化更新的参数，工作流任务会以 `payload_type_mismatch` 失败，并报告历史事件的序列号。兼容的 Worker 可以恢复同一次运行。PHP 使用 `updates()` 读取已记录的更新，而不会重新运行更新处理器。

未启用载荷保护时，如果参数不符合该次运行的处理器约定，Native Server 会在提交时以 `invalid_update_arguments` 拒绝这些参数。Worker 不会领取该更新。启用载荷保护时，由 Worker 检查参数。

在 Native Server 3.35.0 中，调用方收到的更新失败回执包含失败消息和 ID。异常类型只出现在未受保护的 `UpdateCompleted` 历史事件中。启用载荷保护后，Native 会记录 `ProtectedUpdateFailed`，并返回通用消息“Protected update execution failed.”。[Server #1508](https://github.com/durable-workflow/server/issues/1508) 跟踪为受保护的失败保留固定代码的工作。

## 升级到 PHP SDK 3.12 至 3.14 {#upgrade-to-3-12-through-3-14}

PHP `^8.1`、Laravel 桥接的下限、worker 协议 `1.20` 和控制平面 `2` 与 3.11 相同。部署前请检查以下行为变化：

- **超出等待时间的 update。** 自 3.13 起，当 `waitFor: 'completed'` 的等待在 update 完成前结束时，`Client::updateWorkflow()` 和 `WorkflowHandle::update()` 会抛出 `UpdateStillPending`。之前的版本会把 Server 回执当作 update 的结果返回。如需继续等待，请使用 `$pending->requestId` 再次调用该 update，这不会重复应用 update。
- **过期的 worker 注册。** 自 3.13 起，`Worker::run()` 在遇到 `stale_worker_registration` 后会重新注册，而不是停止。被隔离的 worker 持有的任务会被丢弃且不完成。Server 会再次提供工作流任务；对于活动，只有其[重试策略](./activity-options.md#default-attempts)允许时，才会给予另一次尝试。每次恢复都会记录 `worker.reregistered` 日志并递增 `durable_workflow_worker_reregistrations`。传入 `stopOnStaleRegistration: true` 可保留旧行为。
- **本地活动的退避。** 自 3.13 起，重试次数多于 `backoff_seconds` 条目的本地活动会重复最后一个延迟，而不是立即重试，与 Server 调度的活动一致。
- **原生 Server 上分组内的条件等待。** 原生 Server 目前还不接受 `all()` 或 `parallel()` 中的条件或信号等待。自 3.13.1 起，worker 会以 `grouped_condition_wait_unsupported` 使该工作流任务失败并继续运行，而不是退出。请在分组之外等待条件。

这些版本的新功能：

- **Sticky 历史后缀（3.14）。** Worker 声明 `sticky_history_suffix`。在 Server 3.5.0 或更高版本上，已持有某个运行历史的 worker 只接收其缓存序列之后的事件。不能精确接续缓存历史的后缀会被丢弃，并重新获取完整历史。旧版 Server 仍发送完整历史。
- **计划来源（3.13）。** `WorkflowContext::scheduleOrigin()` 返回启动该运行的计划触发的计划 id、发生时间和触发编号；普通启动返回 `null`。重放时该值相同。自 Server 3.5.0 起，以 continue-as-new 继续的运行会保留其计划来源。
- **活动续接（3.12）。** 当 Server 声明 `activity_workflow_continuation`（原生 Server 3.4.0 或更高版本）时，向 `Worker` 构造函数传入 `enableActivityContinuation: true`，即可把下一批工作流命令与成功的活动结果一起提交。默认值为 `false`。目前启用它会降低吞吐量：在我们的负载基准测试中，启用后工作流运行慢了 24–49%，数据库事务数量是原来的两倍（[测量](https://github.com/durable-workflow/server/issues/1078)）。如果启用，请使用 3.12.1 或更高版本，并在降级 Server 或加入旧版 Server 节点之前排空或停用这些 worker。从 PHP SDK 3.38.0 起，省略该选项时，如果 Server 协商了活动续接版本 2 就使用它，否则保持普通完成方式。传入 `false` 可将其关闭（[worker 指南](https://github.com/durable-workflow/sdk-php/blob/main/docs/portal/build/workers.md#activity-continuations)）。

完整列表请参见 [3.14.0 变更日志](https://github.com/durable-workflow/sdk-php/blob/3.14.0/CHANGELOG.md)。

## 升级到 PHP SDK 3.10 和 3.11 {#upgrade-to-3-10-and-3-11}

部署前请阅读 [PHP SDK 升级指南](https://github.com/durable-workflow/sdk-php/blob/3.11.0/docs/portal/operate/upgrading.md)。可从同一任务队列接收工作的所有 Worker 须一并升级，包括备用池和自动扩缩容池。

- **Laravel 桥接。** 从 3.10 起，Laravel 服务模式桥接与 Workflow 2.21 保持一致：PHP `^8.2` 及已打补丁的 Laravel `^12.69.0|^13.30.0`。不再支持 Laravel 10 和 11。provider 会在注册任何内容之前拒绝不受支持或未知的框架与 PHP 版本。基础 SDK 继续支持 PHP `^8.1` 以及 Symfony 6.4/7/8。
- **条件指纹。** 从 3.10 起，新的条件等待会记录 v2（`dwphp2:sha256:`）谓词指纹。旧版 Worker 会拒绝这类指纹，因此在已存在 v2 等待后将 Worker 回滚到 3.10 以下，可能导致 replay 失败。请在替换 Worker 启动前停止或排空旧版 Worker，以原子方式部署 PHP 源码，并重启每个长时间运行的 Worker，包括使用 OPcache 的 Worker。replay v2 等待的 Worker 需要 PHP 的 tokenizer 扩展。现有 v1 等待仍要求源码行完全匹配。
- **静态凭据。** 从 3.10 起，静态凭据按原样校验。格式错误的 UTF-8、首尾的 Unicode 空白字符以及内嵌的控制字符现在会导致失败，而不再被裁剪或忽略。升级前请检查共享、客户端、Worker 以及框架进程交接中使用的值。
- **单次出现截止时间。** 在 3.11 中，当 Server 声明 `condition_wait_occurrence_deadline`（原生 Server 3.3.0 或更高版本）时，新的顶层条件等待在虚假唤醒后仍保留其首个截止时间。若没有该能力，Worker 发送的命令与之前相同。分组条件等待暂未启用此行为。对于较旧的 Server，请先将该队列上的所有 Worker 升级到 3.11，再升级 Server。对于已声明该能力的 Server，请在任何 3.11 Worker 消费该队列之前，排空或停止所有旧版 Worker。一旦存在锚定的等待，就不要将该队列的 Worker 回滚到 3.11 以下。

PHP SDK 3.10 还新增了 `WorkflowContext::startChildWorkflow()`，它在子工作流启动提交后返回 `ChildWorkflowHandle`，并要求运行时声明 `child_workflow_start_turn`。其他新增内容包括 `ActivityContext::activityExecutionId`、`upsertSearchAttributes()` 的可选类型化声明、惰性工作流列表与历史迭代器，以及默认值为 `false` 的 `enableCompletionPipelining` Worker 选项。只有在运行时声明支持时才会使用随完成结果携带的轮询。完整列表见 [3.11.0 变更日志](https://github.com/durable-workflow/sdk-php/blob/3.11.0/CHANGELOG.md)。

## 协议与发布边界 {#protocol-and-release-boundary}

SDK 在 Composer 元数据中声明支持的 Server 范围、Worker 协议版本、控制平面版本和负载编解码器。Server 也通过 `GET /api/cluster/info` 公布接受的协议和编解码器集合。部署时检查运行时发现，不要根据 Server 补丁版本推断兼容性。

PHP SDK 独立于 Laravel 包进行版本管理。可运行示例中保留精确的已发布版本固定值，升级 SDK 时评估发布说明。兼容性由 SDK 声明的契约决定，不靠包版本号相同来判断。

## 相关参考 {#related-references}

- [独立 Server](/docs/polyglot/server/)
- [部署模式](/docs/polyglot/deployment-modes/)
- [Worker 协议](/docs/polyglot/worker-protocol/)
- [能力索引](/docs/capabilities/)
- [PHP 开发者门户](https://php.durable-workflow.com/)
- [PHP API 参考](https://php.durable-workflow.com/api/)
- [PHP 可执行快速入门契约](https://php.durable-workflow.com/quickstart-contract.json)
- [PHP SDK 源码](https://github.com/durable-workflow/sdk-php)

## 版本分支上的未关闭运行 {#workflow-version-usage}

PHP SDK 3.19.0 及更高版本提供 `Client::workflowVersionUsage($workflowType, $changeId, $minVersion, $state, $limit, $cursor)`。它返回未关闭运行的类型化分页结果：legacy、current 和 unknown 运行的计数，每个运行的状态、已记录版本和 unknown 原因，以及不透明的 `nextCursor`。它需要声明 `capabilities.workflow_version_usage` 的 Server（Server 3.12.0 或更高版本）。较旧的 Server 会在发送任何使用情况请求之前抛出 `ServerCapabilityUnavailable`。弃用版本分支前，用它执行[版本使用检查](/docs/features/versioning/#check-version-usage)。

## 工作流列表与历史页面 {#workflow-list-and-history-pages}

这些已发布调用每次返回**一页**，不会自动完整读取：`Client::listWorkflows(...)` / `Client::workflowHistory(...)`。继续请求时使用返回的不透明 token，并保持 namespace、筛选条件和所选 workflow/run 不变；最终 null/空 token 表示结束，页面错误必须明确处理。部分页面不是 replay bundle。离线 replay 请使用 SDK 的历史导出 API。[已发布的 PHP 3.2.0 客户端源码](https://github.com/durable-workflow/sdk-php/blob/3.2.0/src/Client.php)定义分页参数。

PHP SDK 3.10.0 及更高版本还提供 `Client::iterateWorkflows()` 和 `Client::iterateWorkflowHistory()`。它们以惰性方式逐页读取完整的工作流列表或精确运行的历史，并保持不透明游标、namespace 和筛选条件不变。后续页面的错误会向上传播；格式错误的续读或 token 循环会被拒绝，而不会截断结果或陷入循环。参见[已发布的 PHP 3.11.0 客户端源码](https://github.com/durable-workflow/sdk-php/blob/3.11.0/src/Client.php)。

从注册表正常安装PHP SDK **3.18.2** 并连接原生Server **3.8.0** 的观测，通过3个每页两项的列表页返回5个筛选后的workflow，并通过2个每页两项的历史页读取原始run的全部3个事件。还验证了延迟创建和首项读取、排除其他类型以及Worker注销。请参阅[已安装包验证记录](https://github.com/durable-workflow/sdk-php/pull/425#issuecomment-6941089985)和[PHP客户端指南](https://php.durable-workflow.com/getting-started/client-setup/)。该证据仅适用于指定组合，不能据此认定其他语言实现或runtime。

## 有界失败报告 {#bounded-failure-reports}

PHP SDK **3.5.0** 为发出的失败报告引入了大小限制。默认上限为：**消息使用 UTF-8 编码后 62 KiB**、**堆栈 128 KiB**、**可选详情和诊断信息序列化后合计 64 KiB**，以及 **JSON 编码后的完整请求体 1 MiB**。标记、JSON 转义、租约身份和批次中的其他命令都计入请求体上限。配置或传输实现声明的上限更低时，以较低值为准。失败类型、类、代码、重试策略和租约身份会保留。

`withFailureReportLimit()` 返回一个新客户端，将完整请求的上限降低到 1 至 1,048,576 字节之间。请使用返回的实例。传输实现声明了更低上限时，也会采用该上限。

```php
<?php

use DurableWorkflow\Client;

$client = (new Client(
    baseUri: 'https://workflow.example.com',
    controlToken: 'operator-token',
    workerToken: 'worker-token',
))->withFailureReportLimit(512 * 1024);
```

被缩短的字段带有可见的截断标记和原始字节数。Avro 详情要么完整保留，要么整体省略。无法表示必需的信封时，会在发送 HTTP 请求前抛出 `DurableWorkflow\Exception\FailureReportRefused`。本地失败会在工作流代码读取前规范化，因此首次执行和冷重放读取的是同一条已持久化消息。已经读取的本地消息在最终调整批次大小时保持不变。

## 活动失败原因 {#activity-failure-causes}

PHP SDK **3.53.0** 及更高版本可以用一条可移植原因链报告活动失败的原因。通过 `previous` 将 `FailureCause` 异常串联在 `ActivityFailure` 之下，直接原因在前：

```php
use DurableWorkflow\Exception\ActivityFailure;
use DurableWorkflow\Exception\FailureCause;

throw new ActivityFailure('ledger.limit_exceeded', 'The ledger limit was exceeded', 7,
    previous: new FailureCause('ledger.storage_busy', 'Storage busy.',
        new FailureCause('ledger.connection_reset', 'Connection reset.')));
```

工作流代码使用 `ActivityFailed::causes()` 读取它们，该方法返回带有 `failureType` 和 `message` 的 `ActivityFailureCause` 对象：

```php
use DurableWorkflow\Exception\ActivityFailed;

$reasons = [];
try {
    $context->activity('ledger.post', [$entry]);
} catch (ActivityFailed $failure) {
    foreach ($failure->causes() as $cause) {
        $reasons[] = $cause->failureType.': '.$cause->message;
    }
}
```

只有当 Server 通告了 `activity_failure_cause_chain` 能力时，Worker 才会发送原因。这需要启用 `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true` 的原生 Server 3.54.0 或更高版本。启用载荷保护时不发送原因。列表在第一个不是 `FailureCause` 的环节处结束，也在第一个超出通告限制的原因处结束。字符串从不被修剪或截断。如果 Server 拒绝该列表，Worker 会记录 `worker.activity_failure_causes_refused`，并不带原因再报告一次同一个失败。原因从不改变所报告的类型、详情或重试决定。

工作流 worker 会注册 `activity_failure_cause_chain_reader`。请在开启 Server 设置之前升级它们。保留原因的运行只能以可移植信封导出：`Client::exportPortableWorkflowHistory($workflowId, $runId)` 会请求并校验它，`Replayer::replayPortableHistory()` 会重放它。 推出顺序请参阅[活动失败原因链](../failures-and-recovery.md#activity-failure-cause-chains)。
