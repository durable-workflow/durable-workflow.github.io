---
sidebar_position: 19
title: Незалежність від SDK
description: Незалежний від мови контракт для SDK Go, PHP, Python і Rust та майбутніх SDK Durable Workflow.
tags:
  - compatibility
  - protocols
  - api-stability
  - sdk
  - language-agnosticism
keywords:
  - незалежність від SDK
  - незалежність від мови
  - нейтральність протоколу
  - нейтральність кодека
  - typescript sdk
  - go sdk
  - java sdk
  - dotnet sdk
  - python sdk
  - php workflow package
---

import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# Незалежність від SDK {#sdk-neutrality}

Ця сторінка пояснює загальноплатформний контракт незалежності від SDK.
Вона перелічує мінімальні правила нейтральності для кожного публічного
інтерфейсу Durable Workflow та постійну перевірку незалежності від мови,
яку рецензенти випусків застосовують до нових інтерфейсів Server,
Workflow, CLI й Waterline.

Архітектурний посібник upstream опублікований у
[`sdk-neutrality.md`](https://github.com/durable-workflow/workflow/blob/main/docs/architecture/sdk-neutrality.md).
Машиночитане джерело істини опубліковане на цьому сайті як
[`/sdk-neutrality-contract.json`](/sdk-neutrality-contract.json) зі schema id
`durable-workflow.v2.sdk-neutrality.contract`. Джерелом вимог до протоколу
та набору SDK є JSON у пакеті Workflow Composer за адресою
`resources/sdk-neutrality-contract.json`. Публічна копія побайтово збігається з цим файлом. Окремий Durable Workflow Server повторно публікує базовий
маніфест пакета через `GET /api/cluster/info` у `sdk_neutrality_contract`.
Якщо ця сторінка суперечить опублікованому контракту JSON, пріоритет має
контракт JSON, а суперечність є помилкою документації.

Цей контракт спирається на
[сумісність версій](/docs/compatibility), що визначає, *які* інтерфейси
публічні та *як* вони можуть змінюватися, і каталог
[специфікацій протоколів платформи](/docs/platform-protocol-specs), що
визначає, *де* розміщена нормативна специфікація кожного інтерфейсу.
Він визначає дозволену *форму* цих специфікацій, щоб майбутній SDK поза
поточним набором Go, PHP, Python і Rust міг реалізувати їх без зміни протоколу.

## Навіщо це потрібно {#why-this-exists}

Durable випускає чотири власні самостійні SDK: модуль Go `go.durable-workflow.com/sdk`, пакет PHP `durable-workflow/sdk`, пакет Python `durable_workflow` і крейт Rust `durable-workflow`. Окремий пакет PHP `durable-workflow/workflow` — це заморожений вбудований рушій Laravel; він не є незалежним від фреймворку PHP SDK. TypeScript має статус схваленого прототипу. Робота над SDK для Java та .NET і далі залежить від попиту. Опублікований протокол передавання є спільною основою клієнтів і воркерів для майбутніх SDK.

## Область дії {#scope}

| Ключ області | Значення |
| --- | --- |
| `goal` | Зберігати нейтральність протоколу, щоб прототип TypeScript і майбутні SDK Java та .NET могли використовувати опублікований протокол. |
| `non_goal` | Постачати широкий набір офіційних SDK. Набір навмисно вузький і розширюється лише за виправданого попиту. |
| `present_priority` | Python зараз є найціннішим шляхом поза PHP для наявних користувачів і має пріоритет у перевірках паритету. |
| `future_posture` | Java, .NET та інші мови й далі залежать від попиту, а TypeScript має статус схваленого прототипу. |

## Політика набору офіційних SDK {#official-sdk-breadth-policy}

Набір офіційних SDK навмисно вузький:

| Мова | Статус | Опублікований пакет | Джерело вимог відповідності |
| --- | --- | --- | --- |
| Go | `priority` | [`go.durable-workflow.com/sdk`](https://pkg.go.dev/go.durable-workflow.com/sdk), див. [посібник Go SDK](/docs/polyglot/go/) | [`go_sdk_runtime_contract`](https://durable-workflow.github.io/platform-conformance/go-sdk-runtime-scenarios.json), учасники `go_sdk_runtime`, `go_worker` і `go_sdk_client` |
| PHP | `priority` | [`durable-workflow/sdk`](https://packagist.org/packages/durable-workflow/sdk) | [`signal_query_runtime_contract`](https://durable-workflow.github.io/platform-conformance/signal-query-runtime-scenarios.json), учасники `sdk_php`, `php_sdk_client` і `php_worker` |
| Python | `priority` | <PythonPackageReleaseLink>`durable_workflow` %%artifact.pythonPublishedSdkVersion%%</PythonPackageReleaseLink> | [`history_replay_bundles`](https://durable-workflow.github.io/platform-conformance/replay-runtime-scenarios.json), учасник `python_sdk_runtime` |
| Rust | `priority` | [`durable-workflow`](https://crates.io/crates/durable-workflow) | [`signal_query_runtime_contract`](https://durable-workflow.github.io/platform-conformance/signal-query-runtime-scenarios.json), учасники `rust_sdk`, `rust_worker` і `rust_sdk_client` |
| TypeScript | `approved_prototype` | `@durable-workflow/sdk` (ще не опублікований), з [`durable-workflow/sdk-typescript`](https://github.com/durable-workflow/sdk-typescript) | Очікується. Запис переходить до `first_party`, щойно буде опубліковано його сценарії відповідності. |
| Java | `demand_driven` | Немає | Публічні контракти мають залишатися придатними до реалізації в Java без зміни протоколу. |
| .NET | `demand_driven` | Немає | Публічні контракти мають залишатися придатними до реалізації в .NET без зміни протоколу. |

Запис `first_party.go_sdk` посилається на [кваліфікацію Go v1.0.0](https://github.com/durable-workflow/sdk-go/issues/245). Його сценарії охоплюють дочірні workflow, таймери, оновлення, саги й відновлення activity разом з іншими SDK, попарні конверти помилок, ланцюжки причин помилок, відновлення після помилок декодування payload, життєвий цикл воркера та відтворення між випусками. Запис також посилається на чотири доповнення до спільного контракту: відображення даних, прапорці поведінки в історії, поетапну активацію виправлень та ідентичність скомпільованих визначень.

Запис `approved_prototypes.typescript_sdk` має статус `approved_prototype`: SDK має відповідального, але ще не має опублікованих сценаріїв відповідності. Оператор схвалив власний SDK для TypeScript 2026-12-19 у [задачі відстеження SDK для TypeScript](https://github.com/durable-workflow/.github/issues/763); робота над ним почнеться, коли буде закрито етапи коректності Server, посилення захисту payload і паритету чотирьох SDK. Запис містить пакет npm `@durable-workflow/sdk`, репозиторій [`durable-workflow/sdk-typescript`](https://github.com/durable-workflow/sdk-typescript) і відповідального `sdk-typescript`, який відповідає за кваліфікацію та підтримує SDK у перевірках відповідності, каталозі специфікацій протоколів і маніфесті джерел істини випуску. Статус відповідності — `pending`; запис переходить до `first_party`, щойно буде опубліковано його сценарії відповідності, як це сталося з Go. Java та .NET залишаються в `demand_driven`.

Контракт JSON перелічує точні `scenario_ids`, що складають покриття
`first_party.go_sdk`, `first_party.php_sdk`, `first_party.python_sdk` і
`first_party.rust_sdk`.
Пакет Laravel відстежується окремо як `embedded_engines.php_workflow_engine`
із покриттям replay для учасника `workflow_php_runtime`. Споживачі можуть
знайти ці ідентифікатори безпосередньо в пов’язаних каталогах без клонування
репозиторію SDK або читання його тестів.

Новий офіційний SDK додається лише за таких умов:

1. Є задокументований попит користувачів, який наявні SDK не задовольняють.
2. Команда майбутніх супроводжувачів зобов’язується підтримувати SDK у
   перевірках відповідності, каталозі специфікацій протоколів і маніфесті
   джерел істини випуску.
3. Додавання SDK не потребує несумісних змін протоколу worker, площини
   керування, форматів подій історії або фікстур replay. Якщо потребує,
   виправлення потрібне протоколу.

## Правила нейтральності {#neutrality-rules}

Кожен публічний контракт Durable має відповідати всім семи правилам нижче.
Маніфест JSON визначає точні форми полів, а ці описи допомагають рецензентам.
Кожне правило маніфесту JSON містить `requirement`, `rationale`, рядок
`how_to_apply` і масив `authority`. Кожен запис джерела істини має стабільний
ID каталогу чи схеми й абсолютну URL-адресу опублікованого артефакту.

| Правило | Вимога |
| --- | --- |
| `protocol_neutrality` | Публічні RPC та події використовують форми HTTP+JSON або AsyncAPI, які може створювати й читати будь-який runtime із підтримкою HTTP. |
| `codec_neutrality` | Кожен стійкий payload, що перетинає публічну межу, оголошує `avro`. Інші публічні або специфічні для рушія кодеки v2 не пропонуються. |
| `error_shape_neutrality` | Публічні об’єкти помилок мають структурований конверт із `code`, `message` і необов’язковим `details`. Назви класів винятків PHP та Python призначені лише для діагностики. |
| `type_identity_neutrality` | Типи workflow, activity, дочірніх workflow і винятків визначаються стабільними рядковими назвами. FQCN класів і шляхи модулів є зручністю вводу SDK, а не контрактом. |
| `replay_fixture_neutrality` | Фікстури replay й еталонні пакети історії є JSON за опублікованими схемами `history_event_payloads` і `replay_bundle`. |
| `discovery_neutrality` | Кожен публічний інтерфейс доступний через `GET /api/cluster/info` та каталог `platform_protocol_specs`. |
| `documentation_neutrality` | Документація публічних контрактів описує форми через схеми, маршрути й семантику полів. Поведінка класів PHP та Python подається як приклад SDK, а не нормативний контракт. |

## Постійна перевірка незалежності від мови {#standing-language-agnosticism-audit}

Кожен новий інтерфейс Server, Workflow, CLI або Waterline має пройти
перевірку нейтральності перед переходом до `stable`. Це постійна вимога
рецензування PR випуску для кожної зміни сімейства інтерфейсів у її області.
До цієї області належать:

- `server_api`
- `worker_protocol`
- `cli_json`
- `waterline_api`
- `cluster_info_manifests`

Список перевірки має вісім кроків. Сім відповідають правилам нейтральності
вище. Восьмий, **уявна реалізація майбутнього SDK**, просить рецензента
двома реченнями пояснити, як SDK TypeScript або Go використовуватиме новий
інтерфейс лише за опублікованим каталогом специфікацій і стандартними
інструментами HTTP+JSON. Якщо відповідь потребує офіційного SDK, інтерфейс
не є нейтральним. Перед переходом до стабільного статусу його слід змінити
або записати цю прогалину як відоме обмеження.

## На що спирається майбутній SDK {#what-a-future-sdk-relies-on}

Контракт визначає інтерфейси, які майбутній SDK повинен читати без вивчення
вихідного коду жодного офіційного SDK:

- **Протокол** — `durable-workflow.v2.control-plane-api`,
  `durable-workflow.v2.worker-protocol-api` і
  `durable-workflow.v2.worker-protocol-stream` в опублікованому
  [каталозі протоколів](https://durable-workflow.github.io/platform-protocol-specs.json).
- **Кодеки** — універсальний набір кодеків, описаний
  `durable-workflow.v2.worker-protocol-api` та оголошений схемою виявлення
  `durable-workflow.v2.cluster-info-envelope`.
- **Форма помилки** — конверт помилки протоколу worker і схема
  `durable-workflow.v2.repair-actionability-objects`.
- **Вхід replay** — JSON Schema `durable-workflow.v2.history-event-payloads`
  та `durable-workflow.v2.replay-bundle`, а також ID сценаріїв публічного
  каталогу [`history_replay_bundles`](https://durable-workflow.github.io/platform-conformance/replay-runtime-scenarios.json).
- **Виявлення** — `durable-workflow.v2.cluster-info-envelope` і сам каталог
  `durable-workflow.v2.platform-protocol-specs.catalog`.

Якщо кандидатний SDK певної мови не має доступу до одного з цих інтерфейсів,
його створення потребує змін протоколу й гарантія незалежності від мови
не виконується.

## Вимоги до випуску {#release-gates}

Випуск, що вводить нове сімейство публічних інтерфейсів або переводить
наявний інтерфейс із `prerelease` чи `experimental` до `stable`, має
зафіксувати результат перевірки в PR випуску. Розділ вимог маніфесту
перелічує конкретні перевірки:

- `audit_recorded` — опис PR випуску вказує застосовані кроки перевірки та
  містить посилання на запис каталогу специфікацій, фікстуру відповідності
  й запис виявлення нового інтерфейсу.
- `no_php_or_python_only_required_fields` — жодне гарантоване поле
  інтерфейсу `stable` не потребує кодека лише для PHP чи Python.
- `universal_codec_advertised` — узгодження протоколу worker оголошує
  рівно один універсальний кодек, `avro`.
- `fixture_schema_validated` — нові фікстури replay або еталонні пакети
  історії проходять перевірку за опублікованими JSON Schema.
- `discovery_entry_present` — нові публічні інтерфейси мають запис
  каталогу `platform_protocol_specs` із непорожніми `surface_family`,
  `owner_repo` та `format`.

Перевірки поділено між автоматизацією й людьми. CI випуску розв’язує кожну
URL-адресу джерела істини, ID протоколу/схеми та ID сценарію відповідності
в публічному контракті, звіряє область перевірки із сімействами стабільності
інтерфейсів і відхиляє локальні шляхи репозиторію або символи реалізації
як джерела істини. Рецензенти підтверджують перевірку незалежності від SDK
в кожному PR випуску, який додає чи підвищує статус публічного інтерфейсу,
і залишаються відповідальними за уявну реалізацію майбутнього SDK.

## Зміна контракту {#changing-this-contract}

Додавання правила нейтральності, посилення наявного правила, додавання
обов’язкового кроку чи сімейства інтерфейсів до області перевірки, а також
зміна політики набору офіційних SDK є зміною контракту. Підвищіть версію
маніфесту, оновіть архітектурний посібник і цю сторінку в тій самій зміні
та узгодьте доступний для використання контракт
[`/sdk-neutrality-contract.json`](/sdk-neutrality-contract.json).
Вилучення правила нейтральності або кроку перевірки є несумісною зміною
рівня major.
