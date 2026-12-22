---
title: Compatibilidad de bases de datos
---

# Compatibilidad de bases de datos {#database-compatibility}

El Server necesita una de estas bases de datos:

| Base de datos | Versiones con las que probamos el Server | Adecuada para |
| --- | --- | --- |
| SQLite | incluida | un solo contenedor de Server, para probar |
| PostgreSQL | 17 y 18 | producción |
| MySQL | 8.0 y 8.4 | producción. MySQL necesita [un ajuste adicional](./server.md#published-image-mysql) |
| MariaDB | 10.11 | si ya usa MariaDB. Pruébela antes con su propia carga |

La [página de Server](./server.md#quick-start) tiene los comandos para SQLite,
PostgreSQL y MySQL. El Server acepta PostgreSQL a partir de la versión 13.

## Antes de elegir una versión {#vendor-lifecycle-and-distributed-engines}

Para una instalación nueva, elija una versión que su proveedor aún mantenga.
[PostgreSQL](https://www.postgresql.org/support/versioning/) ya no da soporte a la
13, y el de la 14 terminó el 12 de noviembre de 2026.
[MySQL 8.0](https://www.mysql.com/support/eol-notice.html) está en Sustaining Support
desde el 21 de abril de 2026.

No probamos TiDB, Vitess, PlanetScale ni otras bases de datos distribuidas que hablan
el protocolo de MySQL. El Server depende del aislamiento de transacciones, de los
bloqueos de fila y de poder leer sus propias escrituras. Compruebe estos puntos con
su base de datos antes de usarla.
