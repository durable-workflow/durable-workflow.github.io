---
title: Compatibilidade de bancos de dados
---

# Compatibilidade de bancos de dados {#database-compatibility}

O Server precisa de um destes bancos de dados:

| Banco de dados | Versões com que testamos o Server | Bom para |
| --- | --- | --- |
| SQLite | integrado | um único container do Server, para experimentar |
| PostgreSQL | 17 e 18 | produção |
| MySQL | 8.0 e 8.4 | produção. O MySQL precisa de [uma configuração extra](./server.md#published-image-mysql) |
| MariaDB | 10.11 | quando você já usa MariaDB. Teste antes com a sua carga |

A [página do Server](./server.md#quick-start) traz os comandos para SQLite,
PostgreSQL e MySQL. O Server aceita PostgreSQL a partir da versão 13.

## Antes de escolher uma versão {#vendor-lifecycle-and-distributed-engines}

Em uma instalação nova, use uma versão que o fornecedor ainda mantém. O
[PostgreSQL](https://www.postgresql.org/support/versioning/) não oferece mais
suporte à versão 13, e o da 14 terminou em 12 de novembro de 2026. O
[MySQL 8.0](https://www.mysql.com/support/eol-notice.html) está em Sustaining
Support desde 21 de abril de 2026.

Não testamos TiDB, Vitess, PlanetScale e outros bancos de dados distribuídos que
falam o protocolo do MySQL. O Server depende do isolamento de transações, de
bloqueios de linha e de poder ler as próprias escritas. Teste isso com o seu
banco de dados antes de usá-lo.
