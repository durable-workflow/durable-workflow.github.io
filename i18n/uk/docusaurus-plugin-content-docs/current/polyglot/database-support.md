---
title: Сумісність баз даних
---

# Сумісність баз даних {#database-compatibility}

Для роботи Server потрібна одна з цих баз даних:

| База даних | Версії, з якими ми тестуємо Server | Для чого підходить |
| --- | --- | --- |
| SQLite | вбудована | один контейнер Server, перше знайомство |
| PostgreSQL | 17 і 18 | production |
| MySQL | 8.0 і 8.4 | production. MySQL потребує [одного додаткового налаштування](./server.md#published-image-mysql) |
| MariaDB | 10.11 | якщо MariaDB у вас уже працює. Спершу перевірте її під власним навантаженням |

Команди для SQLite, PostgreSQL і MySQL наведено на [сторінці Server](./server.md#quick-start).
PostgreSQL підтримується, починаючи з версії 13.

## Перш ніж обрати версію {#vendor-lifecycle-and-distributed-engines}

Для нового встановлення беріть версію, яку ще підтримує постачальник.
[PostgreSQL](https://www.postgresql.org/support/versioning/) більше не підтримує
13, а підтримка 14 закінчилася 12 листопада 2026 року.
[MySQL 8.0](https://www.mysql.com/support/eol-notice.html) перебуває у фазі
Sustaining Support з 21 квітня 2026 року.

Ми не тестуємо TiDB, Vitess, PlanetScale та інші розподілені бази даних, що
працюють за протоколом MySQL. Server покладається на ізоляцію транзакцій,
блокування рядків і читання власних записів. Перевірте це зі своєю базою, перш
ніж її використовувати.
