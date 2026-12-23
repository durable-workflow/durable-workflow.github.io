---
title: 保持とアーカイブ
description: Durable Workflow Server が名前空間の保持設定に従って閉じたランの履歴をどのように削除するか、アーカイブによってランを保護する方法、削除される前に完全な履歴をエクスポートする方法を説明します。
tags:
  - retention
  - history
  - operations
keywords:
  - 履歴の保持
  - ワークフローの削除
  - ワークフローのランのアーカイブ
  - 履歴のエクスポート
  - 保持パス
---

# 保持とアーカイブ {#retention-and-archive}

Server は、名前空間の保持ポリシーによって削除されるまで、各ランの履歴をデータベースに保持します。
履歴がどれだけ残るかは、三つの仕組みで決まります。

1. **保持**は、名前空間の保持期間より古い、閉じたランの詳細を削除します。
2. **アーカイブ**は、保持によって決して削除してはならない閉じたランに印を付けます。
3. **エクスポート**は、ランの履歴を Server の外にコピーし、データベースより長く残る記録を作ります。

## Server が削除するもの {#what-the-server-prunes}

各名前空間には保持モードがあります。

| モード | 効果 |
| --- | --- |
| `bounded`、`retention_days` は 1 から 365 | カットオフより古い閉じたランを削除できます。新しい名前空間は `DW_HISTORY_RETENTION_DAYS`（既定値は 30）を使います。 |
| `forever` | 保持はその名前空間で何も削除しません。 |

Server のメンテナンスパスは、対象となるランを 1 分ごとに、古いものから順に、名前空間ごとに 1 分あたり
最大 1,000 件削除します。ちょうどカットオフの時刻に閉じたランは、まだ対象になりません。Server が
ストレージの逼迫によって新しい作業を拒否している間、このパスは一時停止します。

削除は、ランの詳細を一つのトランザクションで取り除きます。対象は、履歴イベント、タスク、アクティビティ
の実行と試行、コマンド、更新、シグナル、メッセージ、タイマー、メモ、検索属性、リンク、失敗、ランの
サマリーです。ランとインスタンスの行は `details_pruned_at` の印を付けて残り、ランの終端ステータスと、
ルートの入力および出力も保持されます。サマリーがなくなると、ランはワークフローの一覧に表示されなく
なります。Server はまた、ランの[外部ペイロード](./features/external-payload-storage.md#replay-retention-and-cleanup)の
参照を解放し、他に保持するものがなくなった時点でオブジェクトを削除します。

パスはランをスキップした場合、その理由を報告します。

| 理由 | 意味 |
| --- | --- |
| `namespace_retention_forever` | 名前空間が履歴を永久に保持します。 |
| `run_not_terminal` | ランがまだ開いています。 |
| `run_archived` | ランがアーカイブされています。 |
| `detached_activity_still_open` | ランの放棄されたアクティビティがまだ実行中です。 |
| `external_payload_cleanup_unavailable`、`external_payload_storage_binding_unavailable` | Server がランの外部ペイロード参照の一つを解決できません。 |
| `run_not_found` | そのようなランが名前空間に存在しません。 |

## 保持を変更する {#change-retention}

```bash
dw namespace:update orders-prod --retention=90
```

変更はすぐに反映され、**すでに閉じているランにも適用されます**。期間を短くすると、古いランが 1 分後には消えていることがあります。期間を長くしても、削除済みのランは戻りません。

すべてを残すには、次のプランで `--retention=7` の代わりに `--retention-mode=forever` を使います。

### 先に影響を確認する {#preview-and-apply-a-retention-change}

期間を短くする前に、プランを要求してください。プランの要求では何も変更されません。

```bash
dw namespace:retention-plan orders-prod --retention=7 --json > plan.json
```

| 応答の項目 | 意味 |
| --- | --- |
| `retroactive` | 新しい期間のほうが短い場合に `true`。すでに閉じたランが削除される可能性があります |
| `changes.newly_eligible` | 該当する件数と、最大 5 件の例 |
| `exclusions` | それでも残るもの。たとえばアーカイブ済みのランや開いているラン |
| `policy_revision`, `plan_revision` | 次の手順で必要です |

`complete: false` が付いた件数は最小値です。Server が途中で数えるのをやめたためです。

次に、このプランをそのまま適用します。二つのリビジョンはファイルに入っています。

```bash
dw namespace:retention-apply orders-prod --plan-file=plan.json --confirm-retroactive-pruning
```

| 拒否の理由 | 対処 |
| --- | --- |
| `retention_policy_revision_stale` | 誰かが名前空間を変更しました。新しいプランを要求します |
| `retention_plan_revision_mismatch` | プランと異なる値を送っています |
| `retention_pruning_confirmation_required` | 削除されるランを確認してから、`--confirm-retroactive-pruning` を追加します |

プランは固定の一覧ではありません。後から閉じたランや、後から期限に達したランも削除されます。

## 保持パスを実行する {#run-a-retention-pass}

`GET /api/system/retention` または `dw system:retention-status` は、ポリシー、カットオフ、対象となる
ランを表示します。`POST /api/system/retention/pass` または `dw system:retention-pass` は、最大 100 件の
ランに対してパスを一回すぐに実行し、各ランの結果を `pruned`、理由付きの `skipped`、`error` の
いずれかで報告します。どちらのルートにも管理者の認証情報が必要です。

:::warning 明示的なラン ID は経過時間の確認を迂回します

`run_ids` を指定したパスは、保持期間より新しいものであっても、指定された閉じたランをそれぞれ削除
します。各対象を破壊的な操作として確認し、通常の経過時間に基づくクリーンアップでは `run_ids` を
指定しないでください。

:::

## 閉じたランをアーカイブする {#archive-closed-runs}

アーカイブは、閉じたランに保持対象の印を付けます。保持パスは、自動のパスも明示的なパスも、その
ランをスキップします。アーカイブによって何かが削除されることはありません。

現在のランには `POST /api/workflows/{workflowId}/archive` を、選択したランには
`POST /api/workflows/{workflowId}/runs/{runId}/archive` を、任意の `reason` とともに送ります。CLI では
`dw workflow:archive <workflow-id> --reason=<text>` です。Server は次のことを行います。

- 完了、失敗、キャンセル、強制終了したランをアーカイブし、その `archived_at` を設定します。
- 開いているランを `rejected_run_not_closed` で拒否します。
- すでにアーカイブされているランには `archive_not_needed` を返します。

アーカイブの解除はありません。アーカイブされたランはデータベースに永久に残るため、エクスポート中の
一時的な保留としてアーカイブを使わないでください。その目的には、代わりに名前空間を `forever` に設定
してください。

## データベースの保持期間を超えて履歴を残す {#keeping-history-beyond-database-retention}

保持に頼る前に、必要な履歴をどこに残すかを決めてください。

| 要件 | 選択肢 | ストレージとクリーンアップへの影響 |
| --- | --- | --- |
| 最近の履歴を Server に残す | 1 から 365 日の有限の保持 | 閉じたランはカットオフの後に削除されることがあります。より長い記録が必要なら、それより早くエクスポートしてください。 |
| 名前空間の履歴をすべて残す | 保持モード `forever` | 名前空間を有限の保持に戻すまで、履歴はデータベースに残ります。 |
| 選択した閉じたランを残す | それらをアーカイブする | 保持によって削除されることはありません。アーカイブの解除はありません。 |
| より長い独立した記録を残す | 閉じた各ランを外部ペイロードのバイト列とともにエクスポートする | コピーのスケジュール、検証、アクセス制御、最終的な削除はアプリケーションの責任です。組み込みの継続的なエクスポーターはありません。 |

`forever` とアーカイブは、行をより安価なストレージに移すのではなく、プライマリデータベースに残します。
蓄積される履歴、ペイロードのバイト列、インデックス、バックアップ、復元にかかる時間を見込んで計画して
ください。履歴のエクスポートはリプレイと調査に役立ちますが、データベースのバックアップではなく、
ファイルだけからランを再開することはできません。

### 削除前にエクスポートする {#export-before-pruning}

1. **安全な期間を確保します。** リトライ、障害、検証の滞留に備えた時間を見込み、保持期間内の十分早い
   時点でエクスポートします。初めてのエクスポートや保持期間を短くする前には、名前空間を `forever` に
   設定し、コピーの検証が済んでから以前のポリシーに戻します。
2. **閉じたランの一覧を作ります。** UTC の上限を固定し、それより前に閉じたランを選びます。インスタンス
   には複数のランがあり得るため、失敗、キャンセル、強制終了、continue-as-new したランも含めます。それぞれ
   について名前空間、ワークフロー ID、ラン ID、終了時刻を記録し、結果のすべてのページをたどります。
   [Server のランを選択してエクスポートする](#selecting-and-exporting-server-runs)を参照してください。
3. **選択した各ランをエクスポートします。** ジョブの実行時に現在のランになっているものではなく、ラン
   単位のルートまたはコマンドを使います。
4. **保存したコピーを検証します。** 保存先から読み戻します。ランの識別情報、スキーマのバージョン、
   最後の履歴シーケンス、整合性のチェックサム、署名があればそれも確認します。`history_complete: true`
   と `workflow.details_state: retained` を必須にしてください。
   [削除されたランのエクスポートを見分ける](#recognizing-an-export-of-a-pruned-run)を参照してください。
5. **外部のバイト列を残します。** エクスポートが保持するのは外部ペイロードの参照であり、オブジェクト
   ではありません。`dw workflow:history-archive <workflow-id> <run-id> <directory>` は、代わりに
   [自己完結型の検証済みアーカイブ](./polyglot/cli-reference.md#workflow-history-archive)を書き出します。参照
   されているすべてのオブジェクトを Server のバックアップ保留のもとでコピーしてバイト列を検証し、
   ランが削除された後も読み取れます。
6. **クリーンアップの前に照合します。** 一覧と検証済みのコピーを比較し、欠けているラン、検証の失敗、
   カットオフに近い滞留があれば警告を出します。すべてのランを確認できたときにだけエクスポートの
   チェックポイントを進め、検証済みの完全なコピーを後の不完全なエクスポートで置き換えてはいけません。

:::warning 削除は元に戻せません

削除の後に取得したエクスポートでは、削除されたイベントを再構築できず、サマリーが削除されたランは
ワークフローの一覧から消えます。クリーンアップの前に作った一覧を保管し、欠落は復旧用のコピーから
調査してください。

:::

### 削除されたランのエクスポートを見分ける {#recognizing-an-export-of-a-pruned-run}

エクスポートは、ランの詳細が保持されているかどうかを報告します。

| フィールド | 保持されているラン | 削除されたラン |
| --- | --- | --- |
| `workflow.details_state` | `retained` | `pruned` |
| `workflow.details_pruned_at` | `null` | 削除がコミットされた時刻（UTC） |
| `history_complete` | 閉じたランでは `true` | `false` |
| `dedupe_key` | エクスポートのキー | 同じキーの後に `:details-pruned:{details_pruned_at}` が続くもの |

削除されたランは終端ステータスを保持します。その `dedupe_key` は削除前に取得したエクスポートと一致
しないため、キーで重複を排除するアーカイブが、完全なコピーを空のコピーで置き換えることはありません。
`history_complete: false` または `details_state: pruned` は失敗したエクスポートとして扱い、以前の
コピーを残してください。

### Server のランを選択してエクスポートする {#selecting-and-exporting-server-runs}

ワークフローの一覧は、`query` パラメーターで `CloseTime` の比較に対応しています。この例は、固定の
半開区間の UTC 期間を選択します。

```bash
curl --fail-with-body --get "$DURABLE_WORKFLOW_SERVER_URL/api/workflows" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --data-urlencode "query=CloseTime >= '2026-10-01T00:00:00Z' AND CloseTime < '2026-10-02T00:00:00Z'" \
  --data-urlencode "page_size=200"
```

`workflows` から各エントリの `workflow_id`、`run_id`、`closed_at` を読み取ります。レスポンスが
`next_page_token: null` を返すまで、`next_page_token` を指定してリクエストを繰り返します。
`status=completed` だけで絞り込むと失敗したランやその他の閉じたランが漏れるため、そうしないでください。
また、ページをたどる間は期間を変えないでください。

選択した各ランをエクスポートして保存します。

```bash
curl --fail-with-body "$DURABLE_WORKFLOW_SERVER_URL/api/workflows/$WORKFLOW_ID/runs/$RUN_ID/history/export" \
  -H "Authorization: Bearer $DW_AUTH_TOKEN" \
  -H "X-Namespace: orders-prod" \
  -H "X-Durable-Workflow-Control-Plane-Version: 2" \
  --output "$RUN_ID.candidate.json"
```

`dw workflow:history-export <workflow-id> <run-id> --output-file=<path>` も同じことを行います。
アクティビティの失敗の原因チェーンを持つランは、
[ポータブル履歴エンベロープ](./failures-and-recovery.md#cause-chain-export)でのみエクスポートされます。
すべてのコピーの検証が済んだら、意図した保持ポリシーに戻してください。

## 関連項目 {#see-also}

- [外部ペイロードストレージ](./features/external-payload-storage.md)
- [テスト: デプロイ前のリプレイ](./testing.md#replay-before-deployment)
