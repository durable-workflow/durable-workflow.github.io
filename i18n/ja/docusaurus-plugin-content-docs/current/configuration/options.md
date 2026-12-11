---
sidebar_position: 2
---

# オプション {#options}

:::caution Laravel 組み込みライブラリ

このページでは Laravel 組み込みライブラリ（`durable-workflow/workflow`）について説明します。このライブラリは凍結されており、セキュリティ修正は提供されますが、新機能は追加されません。新しいプロジェクトではサービスモードを使います。[Laravel アプリをサービスモードへ移行する](/docs/laravel-adoption/)を参照してください。

:::

ワークフローやアクティビティの定義には各種オプションがあります。失敗とするまでの試行回数、接続とキュー、許容する最大実行秒数などを指定できます。

```php
use Workflow\V2\Activity;

class MyActivity extends Activity
{
    public ?string $connection = 'default';
    public ?string $queue = 'default';

    public int $tries = 3;

    public function backoff(): array
    {
        return [1, 2, 5, 10, 15, 30, 60, 120];
    }
}
```

`Workflow\V2\Workflow` と `Workflow\V2\Activity` の `$connection`、`$queue` は `public ?string` として宣言され、既定値は `null` です。PHP の公開プロパティ型の不変性ルールに従うため、サブクラスで再宣言するときも null 許容型を維持してください。値を固定せず、アプリの既定の接続やキューを継承するには `null` を使います。

アクティビティのタイムアウトはクラスプロパティでは設定しません。呼び出しごとの [`ActivityOptions`](#activityoptions)（`startToCloseTimeout` など）、またはスケジュール時のアクティビティリトライポリシーのスナップショットを使います。Worker ループのタイミング設定は[タスク修復ポリシー](/docs/polyglot/server-config-reference#workflow-package-controls)も参照してください。

## StartOptions {#startoptions}

`Workflow\V2\StartOptions` は開始時に可視化、重複排除、実行タイムアウトの設定を渡します。キューは選択しません。ルーティングはワークフローとアクティビティの `$connection`、`$queue`、および呼び出しごとの `ActivityOptions` が決めます。

```php
use Workflow\V2\StartOptions;
use Workflow\V2\WorkflowStub;
use Workflow\V2\Enums\DuplicateStartPolicy;

$workflow = WorkflowStub::make(MyWorkflow::class);

$workflow->start(
    'arg1',
    new StartOptions(
        duplicateStartPolicy: DuplicateStartPolicy::ReturnExistingActive,
        businessKey: 'order-12345',
        labels: ['tenant' => 'acme'],
        executionTimeoutSeconds: 3600,
    ),
);
```

`StartOptions` はエンジンが消費し、ワークフローの `handle()` 引数には渡しません。ワークフローとともに永続化され、その後のワークフローやアクティビティのディスパッチ（リプレイと continue-as-new を含む）に使われます。

### 実行の優先度と公平な配分 {#run-priority-and-fairness}

埋め込みモードの Workflow 2.15.14 以降では、実行の開始時にディスパッチ優先度とワークロードクラスを指定できます。

```php
$options = StartOptions::rejectDuplicate()
    ->withPriority(1)
    ->withFairness('tenant:acme', 3);

$workflow = WorkflowStub::make(MyWorkflow::class, 'order-12345');
$workflow->start($orderId, $options);
```

競合時は優先度の数値が小さいタスクから選択されます。アプリケーションで通常使う範囲は 1–9、既定値は 5 です。0 は緊急のコントロールプレーン処理用です。同じ優先度内では、公平性キーがテナントなどのワークロードクラスを識別します。重みは相対的なディスパッチ配分を指定します（1–1000、既定値 1）。キーのない実行は同じクラスを共有します。

これらの値は実行に記録されます。最初のワークフロータスク、タイマーやシグナル後の再開タスク、アクティビティタスクがその値を継承します。continue-as-new とリトライの実行も、直前の実行に記録された設定を保持します。`ActivityOptions` で優先度や公平性の値を明示すると、そのアクティビティでは継承値を上書きします。`signalWithStart()` が新しい実行を作成する場合も、`StartOptions` の同じスケジューリング値が記録されます。

## ActivityOptions {#activityoptions}

`Workflow\V2\Support\ActivityOptions` はアクティビティクラスを変更せずに、呼び出しごとのルーティング、リトライ、タイムアウトを上書きします。

```php
use function Workflow\V2\activity;
use Workflow\V2\Support\ActivityOptions;

$result = activity(
    ChargeCard::class,
    new ActivityOptions(
        connection: 'redis',
        queue: 'critical',
        maxAttempts: 5,
        startToCloseTimeout: 30,
    ),
    $orderId,
);
```

`ActivityOptions` のルーティング指定は、新しいアクティビティ実行をスケジュールするときに適用されます。履歴に記録済みのアクティビティは移動しません。ワーカープールを変更する前に、[記録済みのアクティビティキュー](../polyglot/task-matching-dispatch.md#recorded-activity-queues)を確認してください。

リトライとタイムアウトのフィールドは、この呼び出しに限りアクティビティクラスの設定を上書きします。

- `maxAttempts`：最初の試行を含む総試行回数です。1 以上である必要があります。0 以下で新しいアクティビティをスケジュールすると、実行は失敗します。省略するとクラスの `$tries` を使い、`0` は無期限にリトライします。
- `backoff`：各リトライ前に待つ秒数で、リストまたは単一の値です。クラスの `backoff()` を上書きします。 リストを使い切ると、最後の値を繰り返します。空のリストは待機時間を追加しません。[バックオフ](#backoff)を参照してください。
- `nonRetryableErrorTypes`：次の試行を行わずにアクティビティを失敗させるエラー型またはクラス名です。
- `startToCloseTimeout`：1 回の試行の最大秒数です。
- `scheduleToStartTimeout`：アクティビティが開始前にワーカーを待てる最大秒数です。
- `scheduleToCloseTimeout`：スケジュールから完了までの、全試行を通した最大秒数です。
- `heartbeatTimeout`：ハートビート間の最大秒数で、これを超えると試行は応答なしとして扱われます。

`LocalActivityOptions` は同じリトライ用フィールドに加えて、`startToCloseTimeout`、`scheduleToCloseTimeout`、`heartbeatTimeout` を受け付けます。ルーティング用フィールドと `scheduleToStartTimeout` はありません。

## 接続 {#connection}

`$connection` はワークフローやアクティビティを送るキュー接続を指定します。既定では未設定のため、既定の接続を使います。ワークフローやアクティビティクラスの `$connection` で上書きできます。

## キュー {#queue}

`$queue` はワークフローやアクティビティの追加先キューを指定します。既定では未設定のため、指定した接続の既定キューを使います。ワークフローやアクティビティクラスの `$queue` で上書きできます。

アクティビティはスケジュール時に、解決された接続とキューを保存します。クラスの既定値や呼び出しごとのオプションを変更しても、再試行と修復されたタスクは記録済みのルーティングを使います。既存のワークフロー実行も、記録済みのワークフローキューを保持します。これらの依存関係が残る間は、古いキューで互換性のあるワーカーを稼働させてください。[キュー移行の手順](../polyglot/task-matching-dispatch.md#recorded-activity-queues)に従ってください。

## リトライ {#retries}

`$tries` はアクティビティを失敗とするまでの総試行回数を制御します。既定は `1`（1回だけ試行し、自動リトライなし）です。リトライを許可するには `1` より大きくし、無期限にリトライするには `0` にします。`ActivityOptions::$maxAttempts` で呼び出しごとに上書きできます。`maxAttempts` は最初の試行を含み、1 以上である必要があります。

## タイムアウト {#timeout}

v2 の基底 `Activity` クラスに `$timeout` プロパティはありません。[`ActivityOptions`](#activityoptions) の `startToCloseTimeout`、`scheduleToStartTimeout`、`scheduleToCloseTimeout`、`heartbeatTimeout` で呼び出しごとに設定します。ランタイムはスケジュール時にリトライポリシーをアクティビティ実行へスナップショット化するため、後のデプロイでクラスやオプションが変わっても、スケジュール済み試行のタイムアウトは安定します。Worker ループのディスパッチタイミングは[タスク修復ポリシー](/docs/polyglot/server-config-reference#workflow-package-controls)で制御します。

## バックオフ {#backoff}

`backoff()` メソッドは、リトライの待機秒数を整数またはリストで返します。既定のリストは 120 秒（2 分）に達します。アクティビティクラスで `backoff()` を実装すると上書きできます。

リトライ回数がリストの要素数を超えると、最後の待機時間を繰り返します。`maxAttempts: 5` と `backoff: [1, 2]` の場合、4 回のリトライ前の待機時間は `[1, 2, 2, 2]` 秒です。空のリスト `backoff: []` は、試行回数とタイムアウトの制限内で、バックオフなしの即時リトライを要求します。

Python のワークフローは、このリストをアクティビティのリトライポリシーの `backoff_seconds` として送信します。Python SDK 2.18.0 以降では、`ActivityRetryPolicy.exponential(...)` が既定の最大間隔 60 秒でこのリストを生成します。`ActivityRetryPolicy(...)` コンストラクターは、`maximum_interval_seconds` を設定しない限り上限なしのままです。[Python のアクティビティリトライ](/docs/polyglot/python#activity-retries-and-timeouts)を参照してください。

リトライポリシーはアクティビティのスケジュール時に記録されます。後のコードがクラスの既定値やオプションを変更しても、記録済みのポリシーは記録された待機時間を維持します。

## 名前空間 {#namespace}

ワークフローを名前空間に限定して分離できます。設定した名前空間はコントロールプレーンの開始 API と `Workflow\V2\WorkflowStub::make()->start()` の両方に適用され、新しいインスタンス、実行、永続タスク、実行サマリー投影に保存されます。タスクのポーリングと Waterline の可視化フィルターで、結果を1つの名前空間に制限できます。両 PHP 開始 API で一貫して割り当てるには Workflow 2.4.2 以降を使ってください。

名前空間名に使えるのは英小文字、数字、ドット、アンダースコア、ハイフンだけです（`[a-z0-9._-]+` に一致、最大128文字）。

環境変数で既定の名前空間を設定します。

```env
DW_V2_NAMESPACE=production
```

または `config/workflows.php` に設定します。

```php
'v2' => [
    'namespace' => env('DW_V2_NAMESPACE'),
    // ...
],
```

明示した名前空間は設定の既定値を上書きします。スタブでは `make()` の第3引数に渡します。

```php
$workflow = \Workflow\V2\WorkflowStub::make(
    OrderProcessingWorkflow::class,
    'order-12345',
    'staging',
);
$workflow->start();
```

コントロールプレーンでは `start()` のオプションで指定します。

```php
$controlPlane->start('order-processing', 'order-12345', [
    'namespace' => 'staging',
    // ...
]);
```

設定にも明示的な指定にも名前空間がなければ、新しいインスタンスは `null` のままです。名前空間に限定した観測には、それらの実行は含まれません。設定を変更しても既存インスタンスは再割り当てされません。別の名前空間を通じた既存インスタンスの開始は拒否されます。

### アプリが実行する名前空間 {#namespace-allowlist}

Workflow 2.27 以降、組み込みアプリは自身が担当する名前空間の作業だけを修復・実行します。対象はウォッチドッグ、タスクの修復、実行とアクティビティの期限、`workflow:v2:schedule-tick`、およびキューに入ったワークフロー、アクティビティ、タイマー、サービス呼び出しのジョブです。別の名前空間のキュー済みジョブは何の効果も及ぼす前にスキップされ、警告がログに記録されます。

```env
DW_V2_NAMESPACE=production
DW_V2_NAMESPACES=production,billing
```

- `DW_V2_NAMESPACES` が未設定の場合、アプリは `DW_V2_NAMESPACE` だけを担当します。名前空間が 1 つのアプリは変更不要です。
- 設定した場合、アプリは列挙した名前空間だけを担当するため、`DW_V2_NAMESPACE` 自体も含めてください。`default` は名前空間未指定を表します。空の値はどの名前空間も担当せず、`*` は拒否されます。
- スタンドアロンサーバーのように、データベース内のすべての名前空間を修復または tick するプロセスは、代わりに `DW_V2_ALL_NAMESPACES=true` を設定します。

アプリがワークフローを開始、スケジュール、またはシグナル送信するすべての名前空間を列挙してください。そうしないと、それらのタスクとスケジュールは担当するアプリが現れるまで待機します。この許可リストは、あるアプリが別のアプリの作業を誤ったコードや認証情報で実行することを防ぎます。テナント分離ではありません。データベースを共有するアプリは引き続き互いの行を読み取れます。拒否された作業は `namespace_scope_refusals` に計上されます。[監視](../monitoring.md#stuck-run-metrics)を参照してください。

### Waterline の名前空間の限定 {#waterline-namespace-scoping}

複数の名前空間を持つ共有データベースに Waterline を配置する場合、`WATERLINE_NAMESPACE` で全一覧を1つの名前空間に制限します。

```env
WATERLINE_NAMESPACE=production
```

すべての可視化クエリに名前空間フィルターが入り、設定した名前空間のワークフローだけを表示します。全コマンド操作（キャンセル、シグナル、強制終了、更新、修復、アーカイブ、クエリ）も限定されます。別の名前空間のインスタンスや実行を対象とするコマンドは、実行されず 404 を返します。

### コマンドの名前空間の限定 {#command-namespace-scoping}

`WorkflowStub::load()`、`loadSelection()`、`loadRun()` は任意の `namespace` 引数を受け付けます。

```php
use Workflow\V2\WorkflowStub;

// Load only if the instance belongs to the given namespace
$stub = WorkflowStub::load('order-12345', namespace: 'production');

// Load a specific run, scoped to namespace
$stub = WorkflowStub::loadRun($runId, namespace: 'production');

// Load a specific selection, scoped to namespace
$stub = WorkflowStub::loadSelection('order-12345', $runId, namespace: 'production');
```

`namespace` が `null`（既定）の場合は後方互換性のため全名前空間から読み込みます。指定した場合はデータベースレベルでフィルターを適用し、その名前空間にワークフローがなければ `ModelNotFoundException` を投げます。

コントロールプレーンのコマンドメソッド（`signal`、`cancel`、`terminate`、`update`、`repair`、`archive`）もオプション配列に `namespace` を受け付けます。

```php
$controlPlane->cancel('order-12345', [
    'namespace' => 'production',
]);
```

### タスクブリッジの名前空間フィルター {#task-bridge-namespace-filtering}

ワークフローとアクティビティの両タスクブリッジは `poll()` に任意の `namespace` を受け付けます。

```php
$tasks = $bridge->poll('redis', 'default', limit: 10, namespace: 'production');
```

省略した場合、`poll()` は全名前空間のタスクを返します（名前空間導入前の環境との後方互換性を維持します）。

## 永続的な型エイリアス {#durable-type-aliases}

`workflows.v2.types` に登録すると、ワークフローとアクティビティの永続的な型キーが保存されます。失敗ペイロードでも同じパターンで例外クラスを扱えます。

```php
'v2' => [
    'types' => [
        'workflows' => [
            'billing.invoice-sync' => App\Workflows\InvoiceSyncWorkflow::class,
        ],
        'activities' => [
            'payments.capture' => App\Activities\CapturePaymentActivity::class,
        ],
        'exceptions' => [
            'billing.invoice-declined' => App\Exceptions\InvoiceDeclined::class,
        ],
        'exception_class_aliases' => [
            App\Exceptions\LegacyInvoiceDeclined::class => App\Exceptions\InvoiceDeclined::class,
        ],
    ],
],
```

アクティビティ、更新、子、ワークフローの失敗を例外エイリアス付きで記録すると、エンジンは型付き履歴に `exception_type`、失敗ペイロードに `type` として保存します。リプレイは記録済み PHP クラスにフォールバックする前にエイリアスを解決します。エイリアスが現在の throwable クラスを指していれば、後でクラスを移動しても `catch` の意味論を保てます。

例外エイリアス導入前に記録され、インポートされた v1 の失敗には、`workflows.v2.types.exception_class_aliases` で旧例外の完全修飾クラス名を現在の throwable クラスに対応付けられます。永続的な `exceptions` 型エイリアスが優先されます。クラスエイリアスマップは永続的な `type` を持たない記録済みペイロードのリファクタリング用です。新しいワークフローは、履歴を PHP クラス名から独立させるため永続的な例外型エイリアスを使ってください。

正式版 v2 は失敗記録時に永続的な例外エイリアスを書き込みます。後で throwable クラスを移動する可能性がある失敗を記録する前に、安定したエイリアスを設定してください。

リプレイする失敗を永続的な `exceptions` マップ、クラスエイリアスマップ、記録済みクラスで解決できない場合、エンジンはワークフロー内で汎用ランタイム例外にフォールバックしません。クエリのリプレイは `UnresolvedWorkflowFailureException` を投げ、Waterline は `exception_replay_blocked = true` を表示します。同じ問題に遭遇した Worker タスクは失敗したまま、実行は開いたままになります。名前を変更した過去の失敗を広い `catch (RuntimeException)` に頼って処理せず、マッピングを直して実行を修復してください。

## 旧APIのワークフローでロック競合時の遅延を設定する {#legacy-overlap-release-delay}

`Workflow\Workflow` を使うアプリケーションでは、`overlapReleaseAfter` に秒単位の非負整数を指定します。既定値は `0` です。この設定は、ロックを取得できないワークフロー、アクティビティ、シグナル、子ワークフローの結果通知のキュージョブに適用されます。ロックの有効期限やアクティビティ例外後のバックオフは変わりません。`Workflow\V2\Workflow` はタスクの取得権を使い、このミドルウェアは使用しません。

```php
use Workflow\WorkflowOptions;
use Workflow\WorkflowStub;

$workflow = WorkflowStub::make(MyLegacyWorkflow::class);
$workflow->start('argument', new WorkflowOptions(overlapReleaseAfter: 5));
```

`WorkflowOptions::set(['overlapReleaseAfter' => 5])` でも同じ設定ができます。この値は実行とともに永続化され、明示的な `WorkflowOptions` を渡さなければ、子ワークフローと continue-as-new に引き継がれます。明示的なオプションオブジェクトは継承した設定を置き換え、この遅延を省略するとゼロに戻します。

Laravel は、ミドルウェアがハンドラーの実行前にジョブをキューへ戻した場合も、キューの予約を試行として数えます。正の遅延は短時間の再試行を減らしますが、小さい `$tries`、`--tries`、またはデータベースキューの試行回数上限で十分とは限りません。想定するロック競合の継続時間に合わせて、遅延と試行回数を設定してください。
