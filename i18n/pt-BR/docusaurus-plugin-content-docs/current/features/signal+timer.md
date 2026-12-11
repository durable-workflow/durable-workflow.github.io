---
sidebar_position: 5
---

# Sinal + temporizador {#signal--timer}

:::caution Biblioteca integrada ao Laravel

Esta página documenta a biblioteca integrada ao Laravel (`durable-workflow/workflow`), que está congelada: recebe correções de segurança, mas nenhum recurso novo. Projetos novos usam o modo de serviço; consulte [Migre uma aplicação Laravel para o modo de serviço](/docs/laravel-adoption/).

:::

`Workflow\V2` oferece tanto `await($condition, timeout: $seconds, conditionKey: $key)` para esperas por condição com tempo limite quanto `await('signal-name', timeout: $seconds)` para esperas por sinais nomeados com tempo limite.

Use quando o workflow precisar continuar assim que alguma condição sobre o estado durável reconstruído por replay se tornar verdadeira, mas também precisar desbloquear após um prazo caso esse estado nunca mude.

Workflows PHP em modo de serviço usam o `timeout` de `WorkflowContext::waitCondition()` e `deferCondition()`. A partir do SDK PHP 3.9.0, ele aceita as mesmas strings de duração e intervalos que o `await()` integrado; consulte [durações do SDK PHP](../polyglot/php.md#durations).

```php
use Workflow\UpdateMethod;
use function Workflow\V2\await;
use Workflow\V2\Attributes\Type;
use Workflow\V2\Workflow;

use function Workflow\V2\minutes;

#[Type('approval-with-timeout')]
class MyWorkflow extends Workflow
{
    private bool $ready = false;

    public function handle(): string
    {
        $approved = await(fn () => $this->ready, timeout: minutes(5), conditionKey: 'approval.ready');

        return $approved ? 'approved' : 'timed out';
    }

    #[UpdateMethod]
    public function markReady(bool $ready = true): array
    {
        $this->ready = $ready;

        return ['ready' => $this->ready];
    }
}
```

import SignalTimerSimulator from '@site/src/components/SignalTimerSimulator';

<SignalTimerSimulator />

`await()` com o parâmetro `timeout:` funciona assim:

- O predicado deve depender apenas de entradas duráveis reconstruídas por replay (resultados de atividades, alterações feitas por atualizações, resultados de workflows filhos). Estado não durável não desperta a espera.
- A chave de condição opcional é um rótulo estável para o operador que identifica a espera. O replay valida a chave com o histórico anterior para que uma nova implantação não reutilize silenciosamente a mesma etapa do workflow para outro predicado.
- Se o predicado se tornar verdadeiro antes do disparo do temporizador, `await()` retorna `true`.
- Se o prazo vencer primeiro, `await()` retorna `false`.

Há helpers de conveniência para expressar tempos limite de forma legível: `seconds()`, `minutes()`, `hours()`, `days()`, `weeks()`, `months()`, `years()`.

Para alterar o predicado de forma durável a partir do código da aplicação, chame a atualização declarada:

```php
use Workflow\V2\WorkflowStub;

$workflow = WorkflowStub::load('approval-with-timeout');

$workflow->markReady();
```

O modo Laravel incorporado segue a ordem dos eventos no histórico da execução. Uma atualização aceita antes do evento `TimerFired` da espera pode satisfazer a condição mesmo que o worker a aplique depois que o temporizador disparar. O primeiro estado que satisfaz a condição vence. Atualizações que falharam e atualizações aceitas depois de `TimerFired` não podem satisfazer essa condição. Se os eventos tiverem o mesmo horário, suas posições no histórico definem a ordem. Depois que a espera é resolvida, o replay usa o resultado registrado.

A mesma regra vale quando uma condição em `select()` compete com seu prazo. Um sinal nomeado pode resolver a espera se for recebido antes do evento `TimerFired` correspondente.

Para sinais nomeados, `await('name', timeout: minutes(5))` retorna o payload do sinal quando ele chega e `null` quando o tempo limite vence. `null` é reservado ao tempo limite: sinais sem argumentos resolvem para `true`, com um argumento resolvem para esse valor e com vários argumentos resolvem para um array. `Workflow\V2` não usa os métodos mutadores legados `#[SignalMethod]` para alterar o estado do workflow.

Para a ordem no modo de serviço, consulte [condições com prazo no Native Server](../polyglot/workflow-signals.md#timed-condition-order).

## Helper `awaitWithTimeout()` {#awaitwithtimeout-helper}

`Workflow::awaitWithTimeout($timeout, $condition, $conditionKey = null)` é um atalho para `await($condition, timeout: $timeout, conditionKey: $conditionKey)`. A ordem dos argumentos coloca o prazo primeiro para deixar clara a intenção de limitar o tempo no local da chamada.

```php
use function Workflow\V2\{await, minutes};
use Workflow\V2\Workflow;

#[Type('approval-with-timeout')]
class MyWorkflow extends Workflow
{
    private bool $ready = false;

    public function handle(): string
    {
        $approved = Workflow::awaitWithTimeout(
            minutes(5),
            fn () => $this->ready,
            'approval.ready',
        );

        return $approved ? 'approved' : 'timed out';
    }

    #[UpdateMethod]
    public function markReady(bool $ready = true): array
    {
        $this->ready = $ready;

        return ['ready' => $this->ready];
    }
}
```

A semântica de retorno é a mesma de `await()` com o parâmetro `timeout:`: a chamada retorna `true` quando a condição vence, `false` quando o prazo vence para um predicado chamável, o payload do sinal quando um sinal nomeado vence e `null` quando o prazo vence para um sinal nomeado.

`awaitWithTimeout()` expressa “espere no máximo este tempo por uma condição”, enquanto a outra forma expressa “espere por uma condição, com uma opção de tempo limite”. Use a forma mais clara no local da chamada. O runtime trata as duas de modo idêntico, e elas registram o mesmo histórico do workflow.
