---
title: Compatibilité des bases de données
---

# Compatibilité des bases de données {#database-compatibility}

Le Server a besoin d’une de ces bases de données :

| Base de données | Versions testées avec le Server | Usage conseillé |
| --- | --- | --- |
| SQLite | intégrée | un seul conteneur Server, pour essayer |
| PostgreSQL | 17 et 18 | production |
| MySQL | 8.0 et 8.4 | production. MySQL demande [un réglage supplémentaire](./server.md#published-image-mysql) |
| MariaDB | 10.11 | si vous utilisez déjà MariaDB. Testez-la d’abord avec votre charge |

La [page Server](./server.md#quick-start) donne les commandes pour SQLite,
PostgreSQL et MySQL. Le Server accepte PostgreSQL à partir de la version 13.

## Avant de choisir une version {#vendor-lifecycle-and-distributed-engines}

Pour une nouvelle installation, prenez une version que son éditeur maintient
encore. [PostgreSQL](https://www.postgresql.org/support/versioning/) ne prend plus
en charge la version 13, et la version 14 a pris fin le 12 novembre 2026.
[MySQL 8.0](https://www.mysql.com/support/eol-notice.html) est en Sustaining
Support depuis le 21 avril 2026.

Nous ne testons pas TiDB, Vitess, PlanetScale ni les autres bases de données
distribuées qui parlent le protocole MySQL. Le Server compte sur l’isolation des
transactions, les verrous de lignes et la lecture de ses propres écritures.
Testez ces points avec votre base de données avant de l’utiliser.
