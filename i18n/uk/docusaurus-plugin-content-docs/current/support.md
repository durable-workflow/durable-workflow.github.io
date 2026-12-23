---
sidebar_position: 15
description: Де поставити питання про Durable Workflow, що можна експлуатувати самостійно, яка є комерційна підтримка та як стати спонсором проєкту.
---

# Підтримка {#support}

Durable Workflow має відкритий код за ліцензією MIT. Вам не потрібен договір,
щоб розробляти з ним або запускати його в production.

## Запитайте спільноту {#community-support}

- **[GitHub
  Discussions](https://github.com/durable-workflow/workflow/discussions)** для
  питань та ідей. Інші з таким самим питанням зможуть згодом знайти там
  відповідь.
- **[Discord](https://discord.gg/xu5aDDpqVy)** для коротких питань.
- **Issue** в [репозиторії](https://github.com/durable-workflow) Server, CLI або
  вашого SDK для помилки. Вкажіть, які версії ви використовуєте, і додайте вивід
  `dw debug workflow <workflow-id>`, якщо workflow поводиться не так, як ви
  очікуєте.

Відповідають волонтери, тому гарантованого часу відповіді немає.

## Що можна експлуатувати без нас {#deployment-support-boundary}

Документація повністю описує такі варіанти:

- **[Один Server](./deployment.md#single-node-production)** на вашій машині або
  в production, з Docker Compose
- **[Два або три Server](./deployment.md#small-clustered-deployments)** з однією
  базою даних
- **[Kubernetes](./deployment.md#helm-chart-for-kubernetes)** з Helm-чартом

Спершу поговоріть із нами, якщо вам потрібні кілька регіонів, автоматичне
аварійне перемикання бази даних або власна угода про рівень обслуговування. Це
залежить від вашого середовища, і готового рецепта для всіх у нас немає.

## Комерційна підтримка {#commercial-support-optional}

Супровідник проєкту пропонує платну допомогу. Типові теми:

- **Перед початком:** перевірка ваших workflow і розгортання, зокрема його
  безпеки
- **Зростання:** розрахунок ресурсів, резервні копії, оновлення та більші
  інсталяції
- **Проблеми:** завислі workflow, помилки replay та інша поведінка, яку важко
  пояснити
- **Зміни для вас:** виправлення для вашої версії та інтеграції з вашими
  системами

Напишіть на **support@durable-workflow.com** і розкажіть, що ви створюєте. Ми
охоче почнемо з короткої розмови.

## Спонсори {#sponsors}

Проєкт живе завдяки спонсорам і волонтерам. Дякуємо:

- <a href="https://freispace.com" target="_blank" rel="noopener sponsored">Freispace Resource Scheduling</a>
- <a href="https://translateabook.com" target="_blank" rel="noopener sponsored">Translate a Book</a>

Приєднатися до них можна через [GitHub
Sponsors](https://github.com/sponsors/durable-workflow).
