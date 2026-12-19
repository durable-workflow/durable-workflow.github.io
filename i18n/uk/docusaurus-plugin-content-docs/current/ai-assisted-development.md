---
sidebar_position: 9
title: Розробка за допомогою AI
description: Спрямовуйте агентів програмування до Durable Workflow Server, його HTTP API, JSON CLI dw, SDK і Waterline замість знімків екрана й здогадок.
tags:
  - ai
  - agents
  - llms
keywords:
  - документація AI для durable workflow
  - llms.txt
  - AI-асистенти програмування
---

# Розробка за допомогою AI {#ai-assisted-development}

Агент програмування найкраще працює з Durable Workflow, коли звертається до [Durable Workflow Server](/docs/polyglot/server/) через задокументовані машиночитані інтерфейси: HTTP API Server, JSON-вивід CLI `dw`, SDK для Go, PHP, Python, Rust і TypeScript та Waterline. Жодного спеціального плагіна чи сервера для агентів не потрібно. Агент, що може виконати shell-команду або HTTP-запит, може використовувати все це.

## Інтерфейси отримання документації {#retrieval-surfaces}

Прив'яжіть агента до документації за допомогою цих артефактів для LLM:

| Інтерфейс | URL | Використання |
| --- | --- | --- |
| канонічний маніфест | `https://durable-workflow.com/llms.txt` | Стабільний індекс документації 2.0. Відповідає типовому шляху документації без версії. |
| канонічний повний пакет | `https://durable-workflow.com/llms-full.txt` | Документація в одному файлі, що відповідає канонічному маніфесту. |
| маніфест v1 | `https://durable-workflow.com/llms-1.x.txt` | Архів 1.x із закріпленою версією. |
| повний пакет v1 | `https://durable-workflow.com/llms-full-1.x.txt` | Стабільний пакет 1.x із закріпленою версією. |
| маніфест v2 | `https://durable-workflow.com/llms-2.0.txt` | Індекс 2.0 із закріпленою версією, рівнозначний канонічному маніфесту. |
| повний пакет v2 | `https://durable-workflow.com/llms-full-2.0.txt` | Пакет 2.0 із закріпленою версією. |

Типові промпти агентів мають отримувати `/llms.txt` або `/llms-full.txt` для стабільної роботи з 2.0. Закріплюйте URL `-1.x.txt` лише під час супроводу застосунку 1.x.

## Дайте агентові Server {#give-the-agent-a-server}

Для локальної роботи `dw server:start-dev` запускає нативний Server із вбудованим SQLite на `127.0.0.1:8080`. Йому не потрібні Docker чи окреме встановлення, він створює типовий простір імен і приймає лише loopback-адреси, тож агент може безпечно запустити його й відкинути. Worker SDK застосунку працюють окремо.

Для розгорнутого Server збережіть його як середовище `dw` і дайте агентові токен із найвужчою відповідною роллю: `viewer` для перегляду, `operator` для запуску й керування workflow. Потім перевірте з'єднання:

```bash
dw doctor --output=json
dw server:info --output=json
```

`dw doctor` повідомляє про визначене з'єднання, автентифікацію та сумісність клієнта й Server у вигляді іменованих полів, тож агент може відрізнити проблему конфігурації від проблеми workflow, перш ніж щось змінювати.

## Робочі інтерфейси {#operating-surfaces}

Агентам слід надавати перевагу цим інтерфейсам перед знімками екрана чи текстом:

- **HTTP API Server.** `GET /api/cluster/info` публікує версію Server, маніфести протоколів, можливості та контракт зовнішнього виконання. [Довідник HTTP API Server](/docs/polyglot/server-api-reference/) описує маршрути площини керування.
- **CLI `dw`.** Кожна команда приймає `--output=json` і повертає [стабільні коди завершення](/docs/polyglot/cli#exit-codes). Їх наведено в [довіднику CLI](/docs/polyglot/cli-reference/).
- **Клієнти SDK.** SDK для Go, PHP, Python, Rust і TypeScript мають спільні контракти площини керування та worker. [Можливості клієнтів і worker](/docs/polyglot/cli-python-parity/) показує, де їхні ролі відрізняються.
- **Waterline.** Server може обслуговувати Waterline, інтерфейс оператора. Деталі вибраного run та експорт історії містять типізовані події історії, очікування, timer, походження, перевірки цілісності та стійкі помилки. Використовуйте його як доказ, а не як API змін.
- **Схеми протоколів.** [Каталог специфікацій протоколів](/docs/platform-protocol-specs/) публікує JSON-схеми цих інтерфейсів.

Коли агент редагує код workflow, спрямовуйте його до signal або update для повторюваного введення від людей чи AI та до [Workflow Streams](/docs/polyglot/workflow-streams/) для стійкого виводу через публічний API вибраного SDK.

[Робочий цикл агента](/docs/agent-operating-loop) перетворює ці інтерфейси на повторюваний порядок дій для виявлення, змін, виконання, діагностики й відновлення. [Контракт інструментів для агентів](/docs/agent-tooling-contract) визначає, як вони узгоджуються.

## Які факти зібрати {#facts-to-collect}

Коли агент має пояснити завислий workflow, спершу зберіть такі факти:

1. `workflow_id` і `run_id`
2. поточний статус run і короткий опис останньої помилки
3. нещодавні типізовані події історії
4. відкриті очікування, timer і завдання в черзі
5. стан worker і черг завдань
6. версію Server і версію документації, `2.0` для поточної роботи з продуктом

`dw debug workflow <workflow-id> --output=json` збирає більшість із них за один виклик. Цих фактів достатньо, щоб відрізнити помилку workflow від недоступного worker, відсутніх облікових даних, збою черги завдань, несумісного клієнта чи дії оператора, що очікує.

## Структура промпта {#prompt-shape}

Давайте агентам програмування явні обмеження та точки доступу:

```text
Use Durable Workflow docs from https://durable-workflow.com/llms-full.txt.
Work against the Durable Workflow Server configured in dw (run `dw doctor
--output=json` first), or start a local one with `dw server:start-dev`.
Use dw commands with --output=json, the Server HTTP API, and the SDK's
public client for discovery, starts, results, history, and repair.
Diagnose with `dw debug workflow` before repairing, and re-check status and
history afterwards. Never scrape Waterline or parse terminal tables.
```

Мета проста: люди засвоюють інваріант workflow, activity та replay, а інструменти керують Server через задокументовані контракти замість поведінки, виведеної здогадом.
