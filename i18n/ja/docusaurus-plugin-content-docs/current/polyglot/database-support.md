---
title: データベースの互換性
---

# データベースの互換性 {#database-compatibility}

Server には、次のデータベースのいずれかが必要です。

| データベース | Server をテストしているバージョン | 用途 |
| --- | --- | --- |
| SQLite | 組み込み | Server コンテナ一つでの運用、試用 |
| PostgreSQL | 17 と 18 | 本番環境 |
| MySQL | 8.0 と 8.4 | 本番環境。MySQL には[追加の設定が一つ](./server.md#published-image-mysql)必要です |
| MariaDB | 10.11 | すでに MariaDB を運用している場合。先に実際の負荷でテストしてください |

SQLite、PostgreSQL、MySQL で起動するコマンドは [Server のページ](./server.md#quick-start)にあります。Server は PostgreSQL 13 以降を受け付けます。

## バージョンを選ぶ前に {#vendor-lifecycle-and-distributed-engines}

新規に導入する場合は、ベンダーがまだ保守しているバージョンを選んでください。[PostgreSQL](https://www.postgresql.org/support/versioning/) は 13 のサポートをすでに終了し、14 も 2026 年 11 月 12 日に終了しました。[MySQL 8.0](https://www.mysql.com/support/eol-notice.html) は 2026 年 4 月 21 日から Sustaining Support に入っています。

TiDB、Vitess、PlanetScale など、MySQL プロトコルを話す分散データベースはテストしていません。Server は、トランザクション分離、行ロック、自分の書き込みを直後に読み取れることを前提としています。使う前に、お使いのデータベースでこれらをテストしてください。
