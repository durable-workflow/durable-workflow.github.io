---
sidebar_position: 21
title: Armazenamento externo de payloads
description: Mantenha payloads codificados grandes fora do histórico do workflow com a política de armazenamento do namespace e o transporte autenticado que pertencem ao Durable Workflow Server, e veja como os SDKs de Go, PHP, Python, Rust e TypeScript os enviam e os buscam.
tags:
  - payloads
  - storage
  - history
keywords:
  - armazenamento externo de payloads
  - payloads grandes
  - descarregamento de payloads
  - transporte de payloads externos em runtime
  - referência de payload
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Armazenamento externo de payloads {#external-payload-storage}

O armazenamento externo de payloads mantém valores codificados grandes fora
do histórico do workflow. Quando um namespace o ativa, um cliente ou worker
envia ao Server um valor acima do limiar do namespace, e o histórico guarda
uma pequena referência no lugar dele. Workers e clientes buscam os bytes de
volta pelo Server quando precisam do valor.

O Server é dono do armazenamento, da sua localização, das verificações de
integridade, da retenção e da exclusão. Os SDKs usam a URL normal do Server,
o namespace e a credencial; eles nunca recebem uma localização de
armazenamento nem uma credencial de armazenamento.

O descarregamento não remove limites. O Server continua limitando o tamanho
de cada payload, cada requisição e o armazenamento total de cada namespace, e
o histórico continua contando cada referência.

## O que o Server armazena e recusa {#what-the-server-stores-and-refuses}

### A política do namespace {#namespace-policy}

Cada namespace tem uma política de armazenamento: um driver, se ela está
ativada, um `threshold_bytes` e uma localização opcional.
`GET /api/cluster/info` informa a política do namespace selecionado em
`namespace.external_payload_storage`, com um `status`:

| Status | Significado |
| --- | --- |
| `unconfigured` | O namespace não tem política. Todo valor fica inline. |
| `disabled` | A política existe, mas está desativada. As referências existentes continuam legíveis. |
| `available` | Novos valores acima do limiar podem ser armazenados por referência. |
| `driver_unavailable` | A política nomeia um driver que este Server não pode usar. |

O Server armazena payloads externos com o driver `local`, em um diretório do
sistema de arquivos. Uma política que nomeia outro driver é recusada com
`422 development_external_storage_driver_unqualified`. Todo processo do
Server que atende o namespace precisa alcançar o diretório, então um deploy
com vários nós precisa de armazenamento compartilhado montado no mesmo
caminho.

Um valor codificado cujo tamanho é **maior que** `threshold_bytes` vai para o
armazenamento; um valor igual ou menor fica inline. Sem limiar, o Server usa
seu limite de payload. Os SDKs também podem armazenar um valor menor por
referência quando, de outra forma, a requisição excederia o limite de
requisição do Server.

### A referência {#the-reference}

Um valor armazenado é substituído por um envelope de referência:

```json
{
  "codec": "avro",
  "external_payload": {
    "schema": "durable-workflow.v2.runtime-external-payload-reference.v1",
    "reference_id": "ep_01JFXQ5V8M3TQ2N6Z4R7B9C1DE",
    "codec": "avro",
    "size_bytes": 4194304,
    "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  }
}
```

A referência não carrega nenhuma localização. Os bytes são os bytes UTF-8 da
string base64 `blob` do envelope Avro, e `size_bytes` e `sha256` cobrem
exatamente esses bytes. O Server recusa um envelope `external_storage`
específico de provedor ou uma URI de armazenamento em qualquer posição de
payload.

### Envio e busca {#upload-and-fetch}

`POST /api/external-payloads/v1` envia bytes, e
`GET /api/external-payloads/v1/{referenceId}` os busca. Ambas as rotas
exigem uma credencial de worker, de operador ou de admin e `X-Namespace`,
além dos cabeçalhos `X-Durable-Workflow-Payload-Codec`,
`X-Durable-Workflow-Payload-Size` e `X-Durable-Workflow-Payload-SHA256`. O
Server:

- verifica o tamanho declarado contra seu máximo, 64 MiB por padrão
  (`DW_EXTERNAL_PAYLOAD_MAX_BYTES`), antes de ler o corpo;
- verifica o tamanho observado e o SHA-256 antes de confirmar uma
  referência, e devolve a mesma referência para os mesmos bytes no mesmo
  namespace;
- vincula cada consulta ao namespace autenticado, então uma referência de
  outro namespace não é encontrada e sua existência não é revelada;
- verifica de novo os bytes armazenados antes de devolvê-los;
- deixa um envio expirar se nenhum estado de workflow o reivindicar dentro da
  janela de envio abandonado, 3.600 segundos por padrão
  (`DW_EXTERNAL_PAYLOAD_UPLOAD_EXPIRY`). A primeira requisição aceita que
  armazena a referência a reivindica, e uma referência reivindicada vive
  tanto quanto o estado de workflow que a mantém;
- aplica cotas de bytes e de objetos do namespace quando elas estão
  configuradas.

Ter um ID de referência não concede acesso por si só, e não existe rota de
exclusão para clientes.

| Status | Motivo | O que fazer |
| --- | --- | --- |
| `401`, `403` | `external_payload_unauthorized` | Corrija a credencial, o papel ou o namespace. |
| `404` | `external_payload_not_found`, `namespace_not_found` | Restaure o objeto ou corrija a referência ou o namespace. Nunca decodifique um valor ausente como `null`. |
| `409`, `422` | `external_payload_integrity_mismatch`, `external_payload_completion_conflict` e outros motivos de referência | Corrija o tamanho, o hash ou o codec declarado. Não repita uma conclusão com uma identidade de tarefa inventada. |
| `410` | `external_payload_expired` | O envio não foi reivindicado a tempo. Envie-o de novo. |
| `413` | `external_payload_oversized` | Reduza o valor codificado. |
| `415` | `external_payload_unsupported` | Envie `application/octet-stream` e o codec `avro`. |
| `424` | `external_payload_storage_access_denied` | O armazenamento recusou o acesso do próprio Server. Dê ao usuário do Server acesso de leitura e escrita ao diretório; tentar de novo mais cedo não ajuda. |
| `429` | `external_payload_namespace_bytes_exhausted`, `external_payload_namespace_objects_exhausted`, `external_payload_completion_budget_exhausted` | Libere capacidade e tente de novo dentro do orçamento da operação original. |
| `503` | `external_payload_unavailable`, `external_payload_namespace_quota_unavailable`, `storage_pressure`, `storage_admission_unavailable` | Restaure o armazenamento, ou espere a admissão de armazenamento, e tente de novo. |

O contrato completo, versão 2, é publicado como
[`external-payload-transport.openapi.yaml`](/platform-protocol-specs/external-payload-transport.openapi.yaml).
Consulte [Transporte de payloads externos em runtime](../polyglot/server-api-reference.md#runtime-external-payload-transport)
para um exemplo completo de envio e busca com `curl`.

### Onde as referências aparecem {#where-references-appear}

Payloads de workflow, atividade, workflow filho, sinal, consulta,
atualização, efeito colateral, agendamento, stream e resultado podem todos
conter referências. A descrição de um workflow mantém o `input_envelope` e o
`output_envelope` completos, mas seu `input` ou `output` decodificado é
`null` para um valor grande demais para ser exibido;
`payload_previews.input_omitted` e `output_omitted` distinguem esse caso de
um `null` real. Leia o valor completo por meio de um SDK ou da rota de busca.

## Configurar um namespace {#configuring-a-namespace}

Um admin ativa o armazenamento para um namespace com
`PUT /api/namespaces/{namespace}/external-storage` ou pela CLI. Este exemplo
armazena valores acima de 256 KiB em um diretório montado:

```bash
dw namespace:set-storage-driver billing local \
  --uri=file:///var/lib/durable-workflow/payloads/billing \
  --threshold-bytes=262144
dw storage:test --namespace=billing --json
```

Sem `--uri`, o Server usa `storage/app/external-payloads/<namespace>` dentro do
seu diretório de trabalho. `dw storage:test` grava, lê, verifica e exclui um
payload de teste pequeno e um grande por meio da política e informa a etapa que
falhou. Ele verifica o caminho de armazenamento, não a execução de workflows de
cada SDK nem a restauração de um backup. Ele também testa apenas o nó que
responde, então passa mesmo quando os seus nós não compartilham um volume.
Consulte [Vários Servers](../deployment.md#small-clustered-deployments).

Desativar a política mantém as referências existentes legíveis. Apontá-la
para um novo diretório envia os novos objetos para lá, enquanto os objetos
existentes permanecem no diretório em que foram gravados; mantenha montado
todo diretório que ainda contenha objetos até que esses objetos sejam
recuperados. Um diretório ausente responde
`external_payload_storage_binding_unavailable`. Consulte
[Namespace e armazenamento](../polyglot/server-api-reference.md#namespace-and-storage)
e os [comandos de namespace e armazenamento da CLI](../polyglot/cli-reference.md#namespace-set-storage-driver).

## Use a partir de um SDK {#use-it-from-an-sdk}

O código de workflow e de atividade nunca vê uma referência: um SDK busca e
verifica os bytes antes de decodificar o valor. Os SDKs diferem quanto ao
momento em que enviam.

<Tabs groupId="sdk-language">
<TabItem value="go" label="Go" default>

```go
package payloads

import (
	"go.durable-workflow.com/sdk/client"
	"go.durable-workflow.com/sdk/worker"
)

func newClient(endpoint, token string) (*client.Client, error) {
	return client.New(client.Config{Endpoint: endpoint, Token: token, OffloadLargePayloads: true})
}

func newWorker(registry *worker.Registry, endpoint, token string) *worker.Worker {
	return worker.New(registry, worker.Config{
		Endpoint:             endpoint,
		Token:                token,
		TaskQueue:            "billing",
		OffloadLargePayloads: true,
	})
}
```

Os workers de Go e `Handle.Result` sempre buscam referências. O envio é
opcional: `client.Config.OffloadLargePayloads` armazena entradas grandes de
início, sinal, consulta e atualização, e `worker.Config.OffloadLargePayloads`
armazena resultados grandes de atividades e de workflows (e, a partir da 1.8.0
no Native 3.58.0 ou posterior, resultados de atualizações e de efeitos
colaterais). Sem ele, um cliente envia uma entrada apenas quando você chama
`Offload` em um sinal ou uma atualização preparados. Consulte [Armazenamento
externo de payloads](https://go.durable-workflow.com/sdk/client/#Config) na
documentação do Go.

</TabItem>
<TabItem value="php" label="PHP">

O `Client` e o `Worker` de PHP enviam e buscam automaticamente sempre que o
armazenamento do namespace está `available`; não há nada a configurar. Eles
leem a política de `GET /api/cluster/info`, enviam os valores acima do
limiar ou necessários para que uma requisição caiba, e mantêm os envios do
worker dentro do lease da tarefa.

</TabItem>
<TabItem value="python" label="Python">

O `Client` e o `Worker` de Python enviam e buscam automaticamente sempre que
o armazenamento do namespace está `available`; não há nada a configurar. Os
helpers `ExternalStorageDriver` do pacote gravam em um armazenamento que
pertence à aplicação, e o Server recusa os envelopes que eles produzem.
Consulte
[Armazenamento externo de payloads](https://python.durable-workflow.com/guides/values/#large-values)
na documentação do SDK de Python.

</TabItem>
<TabItem value="rust" label="Rust">

O `Client` e o `Worker` de Rust enviam e buscam automaticamente sempre que o
armazenamento do namespace está `available`; não há nada a configurar. Eles
atualizam periodicamente a política descoberta e mantêm os envios do worker
dentro do lease da tarefa.

</TabItem>
<TabItem value="typescript" label="TypeScript">

```ts title="payload-offload.ts"
import { Client } from '@durable-workflow/sdk/client';
import { Worker } from '@durable-workflow/sdk/worker';

export const client = new Client({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_OPERATOR_TOKEN,
  externalPayloads: { offload: true },
});

export const worker = new Worker({
  endpoint: 'http://localhost:8080',
  token: process.env.DW_WORKER_TOKEN,
  taskQueue: 'billing',
  externalPayloads: { offload: true },
});
```

Os clientes e workers de TypeScript sempre buscam referências. O envio é
opcional: `externalPayloads: { offload: true }` segue o limiar do namespace,
e `thresholdBytes` define um limiar menor. Uma requisição que não pode ser
enviada é recusada com `external_payload_oversized`, `payload_too_large` ou
`external_payload_unavailable`; ela nunca recorre ao envio inline.

</TabItem>
</Tabs>

Os itens de [stream de workflow](../polyglot/workflow-streams.md) são
diferentes: o SDK de Python resolve as referências deles com o driver de
armazenamento configurado, enquanto os SDKs de Go, PHP e Rust as devolvem
como referências opacas.

## Escolha um limiar {#choose-a-threshold}

O limiar se aplica aos bytes codificados, não ao tamanho do arquivo original
ou do JSON. Deixe margem abaixo dos limites de payload e de requisição do
Server, e leia os limites que os SDKs usam em `limits.max_payload_bytes` no
transporte descoberto. Um limiar muito baixo acrescenta um envio e um objeto
armazenado para valores pequenos. Consulte
[Limites estruturais](../constraints/structural-limits.md#payload-size).

## Fronteira de confiança da decodificação {#decode-trust-boundary}

Armazenamento e decodificação são separados. O Server mantém bytes
codificados, mas qualquer worker, cliente ou ferramenta de exportação que os
decodifique vê os valores da aplicação. Hashes e tamanhos comprovam
integridade, não confidencialidade. Para manter os valores ilegíveis fora dos
seus workers, use a [proteção de payloads](../polyglot/payload-protection.md),
que criptografa o valor antes de ele ser enviado.

## Replay, retenção e limpeza {#replay-retention-and-cleanup}

- **Replay.** Um worker só decodifica um valor armazenado depois de buscar e
  verificar os bytes. Um objeto ausente ou alterado faz a tarefa falhar; ele
  nunca é substituído por `null`.
- **Retenção.** O histórico do workflow, os agendamentos, as atualizações, os
  itens de stream e o estado das atividades são donos das suas referências.
  Quando a retenção remove uma execução, o Server libera as referências dela
  e exclui um objeto assim que nada em nenhum namespace o mantém. A exclusão
  roda depois que a remoção é confirmada, então uma falha de armazenamento
  deixa a exclusão pendente para uma passagem posterior.
  `GET /api/system/external-payload-cleanup` informa o acúmulo pendente, e
  `POST /api/system/external-payload-cleanup/pass` executa uma passagem.
- **Caches.** Os caches de bytes buscados dos SDKs são limitados. Remover uma
  entrada de cache nunca exclui o objeto.
- **Exportação de histórico.** Uma exportação mantém referências, não bytes,
  então seu checksum não comprova que os objetos ainda existem.
  `dw workflow:history-archive` copia cada objeto referenciado, sob uma
  retenção de backup, para um
  [arquivo verificado e autocontido](../polyglot/cli-reference.md#workflow-history-archive).
  Consulte [Retenção e arquivamento](../retention.md#export-before-pruning).
- **Redrive.** O [redrive](../failures-and-recovery.md#redrive) recusa uma
  execução cujos resultados reutilizados ou cuja entrada estão no
  armazenamento externo.
- **Backups.** Um ponto de recuperação precisa do banco de dados e de todos os
  diretórios de armazenamento juntos.

## Veja também {#see-also}

- [Passando dados](../defining-workflows/passing-data.md)
- [Limites estruturais: tamanho de payload](../constraints/structural-limits.md#payload-size)
- [API do Server: transporte de payloads externos em runtime](../polyglot/server-api-reference.md#runtime-external-payload-transport)
- [Proteção de payloads](../polyglot/payload-protection.md)
