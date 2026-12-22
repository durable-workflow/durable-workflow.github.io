---
title: Datenbankkompatibilität
---

# Datenbankkompatibilität {#database-compatibility}

Der Server braucht eine dieser Datenbanken:

| Datenbank | Versionen, mit denen wir den Server testen | Geeignet für |
| --- | --- | --- |
| SQLite | eingebaut | einen einzelnen Server-Container, zum Ausprobieren |
| PostgreSQL | 17 und 18 | Produktion |
| MySQL | 8.0 und 8.4 | Produktion. MySQL braucht [eine zusätzliche Einstellung](./server.md#published-image-mysql) |
| MariaDB | 10.11 | wenn Sie MariaDB schon betreiben. Testen Sie es vorher mit Ihrer Last |

Die [Server-Seite](./server.md#quick-start) enthält die Befehle für SQLite,
PostgreSQL und MySQL. PostgreSQL akzeptiert der Server ab Version 13.

## Bevor Sie eine Version wählen {#vendor-lifecycle-and-distributed-engines}

Nehmen Sie für eine neue Installation eine Version, die ihr Hersteller noch
pflegt. [PostgreSQL](https://www.postgresql.org/support/versioning/) unterstützt
13 nicht mehr, und die Unterstützung für 14 endete am 12. November 2026.
[MySQL 8.0](https://www.mysql.com/support/eol-notice.html) ist
seit dem 21. April 2026 im Sustaining Support.

TiDB, Vitess, PlanetScale und andere verteilte Datenbanken, die das
MySQL-Protokoll sprechen, testen wir nicht. Der Server verlässt sich auf
Transaktionsisolation und Zeilensperren und darauf, dass er seine eigenen
Schreibvorgänge lesen kann. Testen Sie das mit Ihrer Datenbank, bevor Sie sie
einsetzen.
