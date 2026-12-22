---
title: Database Compatibility
---

# Database compatibility

The Server needs one of these databases:

| Database | Versions we test the Server with | Good for |
| --- | --- | --- |
| SQLite | built in | one Server container, trying things out |
| PostgreSQL | 17 and 18 | production |
| MySQL | 8.0 and 8.4 | production. MySQL needs [one extra setting](./server.md#published-image-mysql) |
| MariaDB | 10.11 | when you already run MariaDB. Test it with your load first |

The [Server page](./server.md#quick-start) has the commands for SQLite,
PostgreSQL and MySQL. The Server accepts PostgreSQL from version 13.

## Before you choose a version {#vendor-lifecycle-and-distributed-engines}

For a new installation, take a version that its vendor still maintains.
[PostgreSQL](https://www.postgresql.org/support/versioning/) no longer supports
13, and 14 ended on November 12, 2026.
[MySQL 8.0](https://www.mysql.com/support/eol-notice.html) has been in
Sustaining Support since April 21, 2026.

We don't test TiDB, Vitess, PlanetScale and other distributed databases that
speak the MySQL protocol. The Server relies on transaction isolation, row locks
and reading its own writes. Test these with your database before you use it.
