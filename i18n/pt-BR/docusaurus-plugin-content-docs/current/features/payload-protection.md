---
sidebar_position: 22
tags:
  - payloads
  - encryption
---

# Proteja os payloads de workflows

:::caution Biblioteca integrada ao Laravel

Esta página documenta a biblioteca integrada ao Laravel (`durable-workflow/workflow`), que está congelada: recebe correções de segurança, mas nenhum recurso novo. Projetos novos usam o modo de serviço; consulte [Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/).

:::

No Laravel integrado, use `withPayloadProtection()` para ativar a proteção em cada workflow. A aplicação usa criptografia autenticada para proteger valores Avro duráveis antes de gravá-los. Cada quadro contém o ID da chave usada. Os clientes e os workers de fila obtêm as chaves do provedor da aplicação para o namespace.

Use o V2 de Workflow 2.46.0 ou posterior, o PHP com `ext-sodium` e a fila e o banco de dados do [guia de início rápido do Laravel](../quickstart.md).

## Configure as chaves da aplicação

Neste exemplo, use o namespace `default`. Gere a primeira chave em um shell local e mantenha-a no ambiente compartilhado pelas sessões do Tinker e pelos workers de fila. Em produção, distribua as chaves por meio de um gerenciador de segredos. Execute o exemplo com a configuração do Laravel sem cache para que cada novo processo leia as variáveis atualizadas.

```bash
export WORKFLOW_DEMO_KEY_V1="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v1
```

Salve o conteúdo a seguir em `config/payload-protection.php`.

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

Adicione a vinculação e as importações abaixo a `app/Providers/AppServiceProvider.php`. Se o provedor já tiver um método `register`, adicione a vinculação nesse método.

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

## Inicie um workflow protegido

Salve esta classe em `app/Workflows/ProtectedOrder.php`. O workflow aguarda um sinal da aplicação com um argumento inteiro.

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

Inicie `php artisan queue:work` com a chave `v1` ativa. Em outro processo com a mesma configuração de chaves, execute `php artisan tinker` e digite o código a seguir. Aguarde a execução chegar ao estado `waiting` antes de trocar a chave. Use outro ID de workflow ao repetir o exemplo.

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default')
    ->withPayloadProtection();
$workflow->start('private order λ');
```

## Troque a chave e retome a execução

Pare o worker do exemplo. Mantenha `WORKFLOW_DEMO_KEY_V1`, adicione a segunda chave e inicie um novo worker com `v2` ativa. Em produção, distribua as duas chaves a todos os clientes e workers do namespace antes de ativar a nova chave de gravação. Reinicie os processos de longa duração após a troca.

```bash
export WORKFLOW_DEMO_KEY_V2="$(php -r 'echo base64_encode(random_bytes(32));')"
export WORKFLOW_DEMO_ACTIVE_KEY=v2
php artisan queue:work
```

Abra uma nova sessão do Tinker com a configuração atualizada e envie o sinal. O worker abre a entrada anterior do workflow com `v1` e grava o novo resultado com `v2`.

```php
use App\Workflows\ProtectedOrder;
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::make(ProtectedOrder::class, 'payload-rotation-demo', 'default');
$workflow->withRequestId('approve-once')->signal('approve', 7);
```

Quando a execução terminar, leia a saída na mesma sessão do Tinker.

```php
$workflow->refresh()->output();
// ['order' => 'private order λ', 'quantity' => 7]
```

## Proteção e retenção

As execuções protegidas abrangem argumentos e resultados duráveis de workflows e atividades comuns, resultados de efeitos colaterais gravados e valores de sinais e atualizações da aplicação. Execuções filhas e operações de continuação como nova execução herdam a proteção. No [armazenamento externo de payloads](./external-payload-storage.md), o driver recebe os bytes criptografados. As consultas da aplicação usam as chaves para reproduzir o estado em memória. A entrada via webhook e as consultas do plano de controle recusam execuções protegidas.

IDs, nomes, filas, atributos de pesquisa, campos de memo e textos de erros da aplicação permanecem visíveis. Evite dados sensíveis nesses campos e nos logs. Os detalhes de heartbeat de atividades, os checkpoints e a ponte de tarefas de atividades hospedadas ficam fora do escopo da proteção. As interfaces dos operadores podem mostrar um indicador de proteção para valores opacos.

Mantenha cada chave antiga até que os históricos, objetos externos e cópias de restauração que dependem dela expirem ou sejam removidos. A ausência de uma chave gera `payload_key_unavailable` e impede a leitura do valor protegido. A troca de chave preserva o texto cifrado original no histórico retido.
