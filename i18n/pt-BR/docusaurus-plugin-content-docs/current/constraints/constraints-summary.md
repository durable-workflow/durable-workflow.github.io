---
sidebar_position: 4
description: O que o código de workflow e o código de atividade podem fazer, em uma única tabela.
---

# Resumo das restrições {#constraints-summary}

| Restrição | Código de workflow | Código de atividade |
| --- | --- | --- |
| IO de rede, de arquivos e de banco de dados | Não permitido | Permitido |
| Estado global ou estático mutável | Não permitido | Permitido |
| Números aleatórios e novos UUIDs | Apenas pelos helpers seguros para replay do SDK ou por um efeito colateral | Permitido |
| Ler o relógio do sistema | Apenas pelo relógio seguro para replay do SDK, quando houver um | Permitido |
| Colocar a thread para dormir ou bloquear o event loop | Não permitido; use um temporizador durável | Permitido, dentro dos timeouts da atividade |
| Iniciar threads, goroutines ou tasks sem await | Não permitido; use os helpers de paralelismo e de seleção do SDK | Permitido |
| Logging | Pelo logger ciente de replay do SDK, quando houver um | Permitido |
| Efeitos colaterais externos | Mova-os para atividades | Permitido quando seguros para repetir |

O código de workflow precisa ser determinístico porque o SDK reconstrói o
estado de um workflow fazendo o replay do seu histórico: ele executa a
função de workflow de novo, não as suas atividades. Se a função fizer
chamadas duráveis diferentes no replay, o SDK não consegue corresponder
essas chamadas ao histórico registrado e a tarefa de workflow falha. A
função de workflow não precisa ser idempotente; o determinismo é o requisito
do replay.

As atividades precisam ser idempotentes porque a mesma atividade pode rodar
mais de uma vez. Quando uma tentativa falha, atinge o timeout ou perde seu
worker, o Server inicia outra se a
[política de retentativa](../polyglot/activity-options.md#default-attempts)
permitir. Esse é o comportamento normal, não um erro. Tornar a atividade ou seu destino externo seguro para repetir,
com uma chave de idempotência, um destino nomeado pelo workflow ou uma
operação segura para repetir, impede que uma segunda execução produza um
segundo efeito.

Consulte [Restrições de workflow](./workflow-constraints.md) para os helpers
seguros para replay de cada SDK, [Workflows idempotentes vs. determinísticos](/docs/constraints/idempotent-vs-deterministic/)
para exemplos que separam as duas propriedades, e
[Garantias de execução e idempotência](./execution-guarantees.md) para o
contrato por trás desses termos.
