---
title: 数据库兼容性
---

# 数据库兼容性 {#database-compatibility}

Server 需要以下数据库之一：

| 数据库 | 我们测试 Server 所用的版本 | 适用场景 |
| --- | --- | --- |
| SQLite | 内置 | 单个 Server 容器，试用 |
| PostgreSQL | 17 和 18 | 生产环境 |
| MySQL | 8.0 和 8.4 | 生产环境。MySQL 需要[一项额外设置](./server.md#published-image-mysql) |
| MariaDB | 10.11 | 你已经在使用 MariaDB 时。请先用自己的负载测试 |

[Server 页面](./server.md#quick-start)提供了 SQLite、PostgreSQL 和 MySQL 的命令。Server 接受 PostgreSQL 13 及以上版本。

## 选择版本之前 {#vendor-lifecycle-and-distributed-engines}

新安装请选择厂商仍在维护的版本。[PostgreSQL](https://www.postgresql.org/support/versioning/) 已不再支持 13，14 也已于 2026 年 11 月 12 日结束支持。[MySQL 8.0](https://www.mysql.com/support/eol-notice.html) 自 2026 年 4 月 21 日起处于 Sustaining Support 阶段。

我们不测试 TiDB、Vitess、PlanetScale 以及其他使用 MySQL 协议的分布式数据库。Server 依赖事务隔离、行锁，以及能读到自己刚写入的数据。使用之前，请在你的数据库上测试这些行为。
