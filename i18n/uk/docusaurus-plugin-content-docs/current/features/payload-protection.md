---
sidebar_position: 22
tags:
  - payloads
  - encryption
---

# Захист даних робочих процесів

:::caution Вбудована бібліотека Laravel

Ця сторінка описує вбудовану бібліотеку Laravel (`durable-workflow/workflow`), яку заморожено: вона отримує виправлення безпеки, але не нові функції. Нові проєкти використовують сервісний режим; див. [Перенесення застосунку Laravel у сервісний режим](/docs/laravel-adoption/).

:::

У вбудованому режимі Laravel вмикайте захист окремого робочого процесу методом `withPayloadProtection()`. Перед записом довговічних значень Avro застосунок шифрує їх з автентифікацією. Кожен кадр містить ідентифікатор ключа. Клієнти та обробники черги отримують ключі від постачальника застосунку для відповідного простору імен.

Використовуйте V2 з Workflow 2.46.0 або новішої версії, PHP з `ext-sodium`, а також чергу й базу даних із [короткого посібника з Laravel](../quickstart.md).

## Налаштуйте ключі застосунку

У цьому прикладі використовується простір імен `default`. Згенеруйте перший ключ у локальній оболонці й залиште його в середовищі, доступному сеансам Tinker і обробникам черги. У виробничому середовищі розповсюджуйте ключі через сховище секретів. Запускайте приклад без кешу конфігурації Laravel, щоб новий процес зчитував змінені змінні середовища.

```bash
export WORKFLOW_DEMO_KEY_V1="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v1
```

Збережіть наведений нижче код у файлі `config/payload-protection.php`.

```php
<?php

return [
    'active' => env('WORKFLOW_DEMO_ACTIVE_KEY', 'v1'),
    'keys' => [
        'v1' => env('WORKFLOW_DEMO_KEY_V1'),
        'v2' => env('WORKFLOW_DEMO_KEY_V2'),
    ],
];
```

Додайте наведені нижче прив’язку та імпорти до `app/Providers/AppServiceProvider.php`. Якщо постачальник уже має метод `register`, додайте прив’язку до нього.

```php
<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;
use InvalidArgumentException;
use Workflow\Serializers\PayloadProtection;
use Workflow\V2\Contracts\PayloadProtectionKeys;

final class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(PayloadProtectionKeys::class, function ($app) {
            $settings = $app['config']->get('payload-protection');
            $keys = [];
            foreach ($settings['keys'] as $id => $encoded) {
                if ($encoded === null) {
                    continue;
                }
                $key = base64_decode($encoded, true);
                if ($key === false || strlen($key) !== 32) {
                    throw new InvalidArgumentException('Invalid workflow protection key.');
                }
                $keys[$id] = $key;
            }
            $protection = new PayloadProtection($keys, $settings['active']);

            return new class($protection) implements PayloadProtectionKeys {
                public function __construct(private readonly PayloadProtection $protection)
                {
                }

                public function forNamespace(string $namespace): ?PayloadProtection
                {
                    return $namespace === 'default' ? $this->protection : null;
                }
            };
        });
    }
}
```

## Запустіть захищений робочий процес

Збережіть цей клас у файлі `app/Workflows/ProtectedOrder.php`. Робочий процес очікує на сигнал застосунку з одним цілочисельним аргументом.

```php
<?php

namespace App\Workflows;

use Workflow\V2\Attributes\Signal;
use Workflow\V2\Workflow;
use function Workflow\V2\await;

#[Signal('approve', [['name' => 'quantity', 'type' => 'int', 'allows_null' => false]])]
final class ProtectedOrder extends Workflow
{
    public function handle(string $order): array
    {
        $quantity = await('approve');

        return ['order' => $order, 'quantity' => $quantity];
    }
}
```

Запустіть `php artisan queue:work` з активним ключем `v1`. В іншому процесі з тією ж конфігурацією ключів виконайте `php artisan tinker` і введіть наведений код. Перед заміною ключа дочекайтеся, поки виконання перейде у стан `waiting`. Якщо повторюєте приклад, виберіть новий ідентифікатор робочого процесу.

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default')
    ->withPayloadProtection();
$workflow->start('private order λ');
```

## Замініть ключ і відновіть виконання

Зупиніть обробник із прикладу. Збережіть `WORKFLOW_DEMO_KEY_V1`, додайте другий ключ і запустіть новий обробник з активним ключем `v2`. У виробничому середовищі надайте обидва ключі всім клієнтам і обробникам у просторі імен, перш ніж змінювати активний ключ запису. Після заміни перезапустіть довготривалі процеси.

```bash
export WORKFLOW_DEMO_KEY_V2="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v2
php artisan queue:work
```

Відкрийте новий сеанс Tinker зі зміненою конфігурацією та надішліть сигнал. Обробник розшифрує попередні вхідні дані робочого процесу за допомогою `v1` і запише новий результат за допомогою `v2`.

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default');
$workflow->withRequestId('approve-once')->signal('approve', 7);
```

Після завершення виконання прочитайте результат у тому самому сеансі Tinker.

```php
$workflow->refresh()->output();
// ['order' => 'private order λ', 'quantity' => 7]
```

## Захист і зберігання

Захист охоплює довговічні аргументи й результати робочих процесів і звичайних активностей, записані результати побічних ефектів та значення сигналів і оновлень застосунку. Дочірні виконання і продовження в новому виконанні успадковують захист. За використання [зовнішнього сховища даних](./external-payload-storage.md) драйвер отримує зашифровані байти. Запити застосунку відтворюють стан у пам’яті за допомогою ключів. Вхідні вебхуки й запити площини керування відхиляють захищені виконання.

Ідентифікатори, імена, черги, атрибути пошуку, поля приміток і текст помилок застосунку залишаються видимими. Не додавайте конфіденційні дані до цих полів і журналів. Захист не охоплює дані сигналів активності (heartbeat), контрольні точки й міст завдань розміщених активностей. Інтерфейси операторів можуть показувати позначку захисту для непрозорих значень.

Зберігайте старий ключ, доки всі залежні від нього історії, зовнішні об’єкти й копії для відновлення не буде видалено або доки не спливе строк їх зберігання. За відсутності ключа виникає помилка `payload_key_unavailable` і захищене значення не можна прочитати. Заміна ключа зберігає початковий шифротекст в історії.
