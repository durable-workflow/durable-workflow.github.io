---
sidebar_position: 4
tags:
  - Python
  - SDK
  - workers
  - polyglot
keywords:
  - sample-app
  - SDK Python
  - durable_workflow Client
  - worker Python
  - cliente assíncrono de workflow
---

import PythonPackageReleaseLink from '@site/src/components/PythonPackageReleaseLink';

# SDK Python {#python-sdk}

Ele permite que processos Python iniciem, observem,
sinalizem e cancelem workflows pela API do plano de controle do runtime e se
registrem como workers que executam tarefas de workflow e atividades.

## Experimentar a Sample App {#try-the-sample-app}

A aplicação [`python-django`](https://github.com/durable-workflow/sample-app/tree/main/apps/python-django) da Sample App é um
projeto Django que executa seu workflow com o SDK Python. Clone a Sample App ou
[abra-a no GitHub Codespaces](https://codespaces.new/durable-workflow/sample-app?quickstart=1&ref=main)
e execute:

<!-- docs-example id="sdk.python.sample-app-python-django" -->
```bash
scripts/dev python-django
```

O comando inicia um Server e um Waterline locais e, em seguida, a aplicação e
seu worker. O README da aplicação lista os arquivos para ler primeiro, e
`scripts/dev test python-django` executa nela o cenário compartilhado de aprovação de pedidos.

A instalação do pacote, o início rápido inline, a referência da API e o
exemplo do repositório abaixo continuam sendo os caminhos diretos para quem
não deseja a Sample App.

O SDK usa o mesmo modelo durável do pacote PHP: IDs de instância, IDs de
execução, eventos de histórico, filas de tarefas e chaves de tipos são
compartilhados entre linguagens. Um worker Python pode executar atividades de
um workflow escrito em PHP e vice-versa.

Para comparar capacidades entre os SDKs PHP, Python e Rust e o `dw`, veja
[Capacidades de clientes e workers](/docs/polyglot/cli-python-parity/).

Para assinaturas de construtores, tipos de retorno, classes de exceção e nomes
de métricas, veja a [referência gerada da API do SDK Python](https://python.durable-workflow.com/).

O SDK Python 2.5.0 adiciona um cache opcional e limitado de histórico para
execução sticky. Use Server 2.5.10 ou posterior e habilite-o em cada worker.
Veja [Afinidade portátil de workers](/docs/polyglot/portable-worker-affinity) e
o [guia Python e exemplo executável](https://python.durable-workflow.com/guides/sticky-execution/).

## Requisitos {#requirements}

- Python 3.10 ou posterior
- Docker (para o Server local deste início rápido) ou um
  [Server sob sua administração](/docs/polyglot/server) existente

## Instalação {#installation}

Instale o <PythonPackageReleaseLink authority="qualified">release estável do SDK
Python</PythonPackageReleaseLink>. O requisito exato é gerado da mesma tupla
do início rápido do Server, e um arquivo de lock ou restrições pode retê-lo
para reprodução.

<!-- docs-example id="python.sdk.install" -->
```bash
pip install %%artifact.pythonPackagePin%%
```

O SDK depende de [httpx](https://www.python-httpx.org/) para HTTP e do pacote
Python `fastavro` para codificar o formato de transmissão Apache Avro usado
pelo único codec público de payload v2. O suporte a métricas Prometheus é opcional.

## Atualizar os workers {#upgrading-workers}

O Python SDK 2.14.1 corrige as impressões digitais de `wait_condition()` que
mudavam entre versões do Python ou após reiniciar um worker. Atualize juntos
todos os workers que compartilham uma fila de tarefas. Quando uma execução
registrar uma impressão digital de espera v2, mantenha todos os workers que
possam fazer seu replay na versão 2.14.1 ou posterior. Não volte a implantar uma
versão do SDK anterior à 2.14.1 nessa fila.

As impressões digitais v1 legadas que deixam de coincidir são aceitas como não
verificáveis, portanto esse caminho de compatibilidade não detecta mudanças
no predicado. Lambdas de `wait_condition()` na mesma linha que contêm
compreensões de `list`, `dict` ou `set` compartilham uma impressão digital
combinada. Nas novas definições de workflow, coloque esses predicados em linhas
separadas para detectar a troca entre eles. Veja as
[notas de compatibilidade da tag 2.14.1](https://github.com/durable-workflow/sdk-python/blob/2.14.1/CHANGELOG.md#2141---2026-11-04).

O SDK Python 2.15 e 2.16 adicionam:

- **Sufixos de histórico sticky (2.16).** Workers com cache sticky (`sticky_cache_capacity > 0`) anunciam `sticky_history_suffix`. No Server 3.5.0 ou posterior, um acerto sticky recebe só o histórico após a sequência em cache. Um sufixo que não continua exatamente o histórico em cache é descartado e o histórico completo é buscado.
- **Valores de workflow tipados (2.15).** `@workflow.defn(..., typed=True)` decodifica os argumentos de `run` e dos handlers conforme suas anotações, e `result_type=` decodifica resultados de workflows filhos e do cliente. Workflows sem tipos recebem valores simples como antes, então históricos em andamento são reproduzidos sem mudança.
- **Páginas preguiçosas (2.15).** `Client.iter_workflows`, `Client.iter_history` e `WorkflowHandle.iter_history` seguem tokens de página mantendo só uma página.
  Veja [páginas de lista e histórico de workflows](#workflow-list-and-history-pages) para travessia, retomada e tratamento de erros.
- **Atividades de uma execução (2.15).** `Client.get_run_activities` e `WorkflowHandle.get_activities` retornam metadados tipados de atividades e tentativas, e `ActivityInfo.activity_execution_id` expõe a identidade lógica da atividade.
- **Backoff de atividades locais (2.15.1).** Tentativas após o fim da lista de backoff repetem a última entrada em vez de tentar de novo imediatamente.

Veja o [changelog da 2.16.0](https://github.com/durable-workflow/sdk-python/blob/2.16.0/CHANGELOG.md) para a lista completa.

O Python SDK 2.17 adiciona `Client.update_outcome` e
`Client.update_outcome_receipt` para ler mais tarde uma atualização aceita sem
enviá-la novamente. Esses métodos exigem `capabilities.update_outcome_reads`
(Server nativo 3.6.0 ou posterior). `update_outcome` espera a conclusão por
padrão e lança `UpdateStillPending` se a atualização ainda não terminou. Um
`None` retornado é um resultado null concluído. `update_outcome_receipt` usa
por padrão a etapa de aceitação e preserva o `update_status` explícito. Veja o
[guia do SDK de Python](https://python.durable-workflow.com/reference/client/#read-an-update-outcome)
para exemplos específicos da linguagem.

O Python SDK 2.18 adiciona:

- **Novas tentativas geradas com limite.** `ActivityRetryPolicy.exponential(...)` gera os intervalos entre novas tentativas de atividades com um intervalo máximo padrão de 60 segundos. Veja [novas tentativas e timeouts de atividades](#activity-retries-and-timeouts).
- **Recusas por orçamento de histórico fazem a execução falhar.** Quando o Server recusa a conclusão de uma tarefa de workflow acima do orçamento de transação de histórico, o worker faz a execução falhar uma única vez com uma falha `structural_limit` (`WorkflowTaskHistoryLimitExceeded`), em vez de deixá-la bloqueada no replay.

## Início rápido {#quickstart}

Este é um programa Python completo que define um workflow com uma atividade,
o inicia em um servidor Durable Workflow local e aguarda o resultado:

<!-- docs-example id="python.quickstart.worker" -->
```python
import asyncio
import uuid

from durable_workflow import Client, Worker, workflow, activity

@activity.defn(name="greet")
async def greet(name: str) -> dict:
    return {"greeting": f"Hello, {name}!", "length": len(name)}

@workflow.defn(name="greeter")
class GreeterWorkflow:
    def run(self, ctx, *args):
        result = yield ctx.schedule_activity("greet", list(args))
        return result

async def main():
    workflow_id = f"greeting-{uuid.uuid4().hex}"

    async with Client("http://localhost:8080", token="dev-token", namespace="default") as client:
        handle = await client.start_workflow(
            workflow_type="greeter",
            task_queue="default",
            workflow_id=workflow_id,
            input=["world"],
        )

        worker = Worker(
            client,
            task_queue="default",
            workflows=[GreeterWorkflow],
            activities=[greet],
        )

        await worker.run_until(workflow_id=workflow_id, timeout=30.0)
        result = await handle.result(timeout=10.0)

    print(result)  # {"greeting": "Hello, world!", "length": 5}

asyncio.run(main())
```

### Executar em um servidor local {#running-against-a-local-server}

O programa acima pressupõe um servidor Durable Workflow acessível em
`http://localhost:8080` com o `dev-token` local. Se ainda não tiver um, o
caminho mais rápido sem código-fonte é a imagem publicada do servidor:

```bash
export DW_SERVER_IMAGE=%%artifact.serverDockerHubImage%%
export DW_AUTH_TOKEN=dev-token

docker volume create durable-workflow-python-quickstart

docker rm -f durable-workflow-server >/dev/null 2>&1 || true
docker run -d --name durable-workflow-server \
  -p 127.0.0.1:8080:8080 \
  -v durable-workflow-python-quickstart:/app/database \
  -e DW_AUTH_TOKEN="$DW_AUTH_TOKEN" \
  "$DW_SERVER_IMAGE"

until curl -sf http://localhost:8080/api/ready > /dev/null; do sleep 1; done
```

O Server nativo cria o schema SQLite e o namespace `default` na primeira
inicialização, portanto não há etapa separada de bootstrap. Para implantação em
produção, incluindo autenticação, configuração de banco e TLS, veja o
[guia de configuração do servidor](/docs/polyglot/server).

Para um exemplo maior, o repositório do SDK inclui
[`examples/order_processing`](https://github.com/durable-workflow/sdk-python/tree/main/examples/order_processing),
uma stack Docker Compose que executa um worker Python por todo um workflow de pedidos.

## Referência da API do cliente {#client-api-reference}

O `durable_workflow.Client` assíncrono é a entrada pública para chamadas HTTP
dos planos de controle e workers. Use-o como gerenciador de contexto assíncrono
para fechar corretamente o pool de conexões `httpx.AsyncClient` subjacente.

```python
from durable_workflow import Client

async with Client(
    "https://workflow.example.com",
    token="shared-token",
    namespace="default",
    timeout=60.0,
) as client:
    info = await client.get_cluster_info()
```

### Construtor {#constructor}

| Argumento | Tipo | Padrão | Quando usar |
| --- | --- | --- | --- |
| `base_url` | `str` | obrigatório | Origem do Server, sem `/api`. |
| `token` | `str \| None` | `None` | Um token bearer deve autorizar chamadas dos planos de controle e workers. |
| `control_token` | `str \| None` | `None` | Chamadas do plano de controle precisam de um token bearer diferente do polling de workers. |
| `worker_token` | `str \| None` | `None` | Chamadas do plano de workers precisam de um token bearer diferente das chamadas de operador. |
| `namespace` | `str` | `"default"` | Selecionar um namespace do servidor por `X-Namespace`. |
| `timeout` | `float` | `60.0` | Substituir o timeout HTTP padrão. |
| `retry_policy` | `TransportRetryPolicy \| None` | política padrão | Ajustar novas tentativas de transporte para falhas HTTP transitórias. |
| `metrics` | `MetricsRecorder \| None` | sem operação | Emitir métricas de cliente e worker para um registrador personalizado. |
| `payload_size_limit_bytes` | `int` | padrão do SDK | Corresponder ao contrato de bytes máximos de payload do servidor. |
| `payload_size_warning_threshold_percent` | `int` | padrão do SDK | Avisar antes de um payload atingir o limite configurado. |
| `payload_size_warnings` | `bool` | `True` | Desabilitar avisos locais de tamanho de payload em testes ou scripts controlados. |
| `failure_report_limit_bytes` | `int` | `1048576` | Reduzir o limite do relatório de falha totalmente codificado. Veja [relatórios de falha com limites](#bounded-failure-reports). |

`token` é a opção mais simples. Se `control_token` e `worker_token` estiverem
definidos, métodos do plano de controle usam `control_token`, e métodos do
plano de workers usam `worker_token`.

### Relatórios de falha com limites {#bounded-failure-reports}

O SDK Python **2.11.0** introduziu limites para os relatórios de falha enviados. Os padrões são **62 KiB UTF-8 para a mensagem**, **128 KiB para a pilha**, **64 KiB para os detalhes e diagnósticos opcionais serializados em conjunto** e **1 MiB para o corpo completo codificado pelo HTTPX**. Marcadores, escapes JSON, identidade da concessão e outros comandos do lote contam para esse limite do corpo. Um limite de transporte configurado ou descoberto menor tem precedência. Tipo, classe e código da falha, política de novas tentativas e identidade da concessão são preservados.

Defina um limite menor para o corpo quando necessário. As configurações de aviso sobre o tamanho da carga continuam sendo apenas informativas.

```python
from durable_workflow import Client

async with Client(
    "https://workflow.example.com",
    worker_token="worker-token",
    control_token="operator-token",
    failure_report_limit_bytes=512 * 1024,
) as client:
    info = await client.get_cluster_info()
```

Um marcador visível de truncamento e as contagens originais de bytes identificam os campos reduzidos. Os detalhes Avro permanecem inteiros ou são omitidos por completo. Um envelope obrigatório que não possa ser representado gera `FailureReportTooLarge` antes do envio HTTP. As falhas locais são normalizadas antes que o código do workflow as observe. Assim, a primeira execução e o replay a frio veem a mensagem persistida. Uma mensagem local já observada permanece imutável durante o ajuste final do lote.

### Armazenamento externo de payloads {#external-payload-storage}

Operações normais de `Client` e `Worker` usam automaticamente o transporte autenticado do runtime do Server. O SDK descobre a política e os limites por `GET /api/cluster/info`, envia valores codificados acima do limite ou necessários para que a solicitação caiba e busca os valores referenciados antes de decodificar. O código do workflow e da atividade recebe o valor decodificado. As credenciais ficam no Server. Workers remotos não precisam de boto3, clientes do provedor nem acesso ao diretório local do Server.

A referência do runtime usa o esquema `durable-workflow.v2.runtime-external-payload-reference.v1` e um `reference_id` opaco. Ela não contém `uri` do provedor. Envio e busca usam a credencial e o namespace normais, verificam tamanho e SHA-256 e preservam as barreiras de tentativa da tarefa e lease na conclusão. O [contrato HTTP](./server-api-reference.md#runtime-external-payload-transport) descreve rotas, limites e recusas tipadas. O suporte exige transporte compatível disponível, não apenas um driver configurado.

Os seguintes **helpers diretos de provedor** servem para armazenamento e testes de aplicações que acessam deliberadamente o próprio provedor. Eles usam outro esquema com URI. O Server recusa envelopes de provedor `external_storage` com HTTP `422` e `external_payload_unsupported`.

| API | Papel | Interface de falha |
| --- | --- | --- |
| `ExternalStorageDriver` | Protocolo para `put(data, sha256=..., codec=...)`, `get(uri)` e `delete(uri)`. | Erros de armazenamento lançados pelo driver. |
| `LocalFilesystemExternalStorage` | Driver `file://` sem dependências para desenvolvimento e testes locais. | `ValueError` quando um URI referenciado escapa da raiz configurada. |
| `S3ExternalStorage` | Adaptador para cliente compatível com boto3. | `ValueError` para referências a outro bucket/prefixo ou respostas que não sejam bytes. |
| `GCSExternalStorage` | Adaptador para cliente no estilo google-cloud-storage. | `ValueError` para referências a outro bucket/prefixo ou respostas que não sejam bytes. |
| `AzureBlobExternalStorage` | Adaptador para cliente de container Azure. | `ValueError` para referências a outro container/prefixo ou respostas que não sejam bytes. |
| `ExternalPayloadReference` | Referência imutável de transmissão com `uri`, `sha256`, `size_bytes`, `codec` e schema. | `ValueError` quando `from_dict()` recebe schema sem suporte ou campos malformados. |
| `ExternalPayloadCache` | Cache limitado de replay para bytes de payloads externos já verificados. | O construtor rejeita limites de entradas ou bytes não positivos. |
| `store_external_payload()` | Armazena bytes codificados por um driver e retorna `ExternalPayloadReference`. | Erros do driver. |
| `fetch_external_payload()` | Busca bytes referenciados e verifica tamanho e SHA-256 antes de decodificar. | `ExternalPayloadIntegrityError` em divergência de tamanho/hash. |
| `delete_external_payload()` | Exclui o objeto referenciado e remove sua entrada de cache. | Erros de armazenamento lançados pelo driver. |
| `external_storage_envelope()` | Codifica inline até ultrapassar o limite; depois grava os bytes por um driver. | `ValueError` quando o limite é inválido ou nenhum driver pode resolver uma referência. |
| `external_storage_driver_from_policy()` | Cria um driver direto a partir de uma política fornecida explicitamente e de clientes do provedor que pertencem à aplicação. Não autoriza o acesso direto ao provedor no Server. | `ValueError` se a política estiver desativada, não for suportada ou faltar cliente/bucket/contêiner. |

```python
from durable_workflow import (
    ExternalPayloadCache,
    LocalFilesystemExternalStorage,
    external_storage_envelope,
    to_avro_payload_value,
)
from durable_workflow.serializer import encode
from durable_workflow.external_storage import fetch_external_payload, store_external_payload

storage = LocalFilesystemExternalStorage("/var/lib/durable-workflow/payloads")
cache = ExternalPayloadCache(max_entries=256, max_bytes=32 * 1024 * 1024)

payload = to_avro_payload_value({"invoice_pdf": "x" * 1_000_000})
envelope = external_storage_envelope(
    payload,
    external_storage=storage,
    threshold_bytes=64 * 1024,
)

reference = store_external_payload(
    storage,
    encode({"archived": True}).encode("utf-8"),
    codec="avro",
)
payload_bytes = fetch_external_payload(storage, reference, cache=cache)
```

Para esses helpers diretos, o esquema é `EXTERNAL_PAYLOAD_REFERENCE_SCHEMA` (`durable-workflow.v2.external-payload-reference.v1`). Os adaptadores não acrescentam dependências de SDKs de nuvem a `durable-workflow`; a aplicação fornece seus clientes S3, GCS ou Azure configurados.

A referência de provedor possui estes campos. Ela não é a referência do runtime aceita pelas rotas HTTP do Server:

```json
{
  "schema": "durable-workflow.v2.external-payload-reference.v1",
  "uri": "s3://dw-payloads/billing/run-001/input.avro",
  "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "size_bytes": 1048576,
  "codec": "avro",
  "expires_at": "2026-05-22T00:00:00Z"
}
```

`ExternalPayloadReference.from_dict()` rejeita esquemas desconhecidos e campos inválidos. `fetch_external_payload()` verifica `size_bytes` e `sha256` antes de retornar bytes e lança `ExternalPayloadIntegrityError` quando tamanho ou hash divergem. Um objeto ausente também pode causar o erro do driver. Use `ExternalPayloadCache` apenas para bytes verificados. Remover do cache não autoriza excluir um objeto gerenciado pelo Server. `delete_external_payload()` opera diretamente no provedor, não é uma API de limpeza de referências do runtime.

Use `external_storage_driver_from_policy()` em código que acessa deliberadamente armazenamento da aplicação e possui o cliente necessário. Ler a política não torna envelopes de provedor solicitações válidas ao Server. Os clientes pertencem à aplicação. Adaptadores opcionais não acrescentam boto3, google-cloud-storage ou azure-storage-blob como dependências de runtime:

```python
from durable_workflow.external_storage import external_storage_driver_from_policy

namespace = await client.describe_namespace("billing")
driver = external_storage_driver_from_policy(
    namespace.external_payload_storage,
    s3_client=application_owned_s3_client,
)
```

A fábrica lança `ValueError` se a política estiver desativada, o driver não for suportado ou faltar o cliente necessário. Uma política desativada não retorna driver vazio. Verifique `policy.enabled` antes de solicitá-lo.

### Namespaces {#namespaces}

Namespaces são o limite de tenancy para workflows, agendamentos, atributos de
busca e armazenamento externo de payloads. O Client aponta para um namespace
por vez pelo argumento `namespace=`, mas a interface de operador abaixo se
aplica a qualquer namespace autorizado pelo token bearer.

| Método | Retorno | Interface de falha |
| --- | --- | --- |
| `await client.list_namespaces()` | `NamespaceList` | Erros de autenticação/servidor. |
| `await client.describe_namespace(name)` | `NamespaceDescription` | `NamespaceNotFound`, erros de autenticação/servidor. |
| `await client.create_namespace(name, description=None, retention_days=30)` | `NamespaceDescription` | `InvalidArgument` para nomes duplicados ou retenção inválida, erros de autenticação/servidor. |
| `await client.update_namespace(name, description=None, retention_days=None)` | `NamespaceDescription` | `NamespaceNotFound`, `InvalidArgument`, erros de autenticação/servidor. Só os campos fornecidos são enviados. |
| `await client.set_namespace_external_storage(name, driver=..., enabled=True, threshold_bytes=None, config=None)` | `NamespaceDescription` | `InvalidArgument` quando a política falha na validação do servidor, erros de autenticação/servidor. |
| `await client.test_external_storage(driver=None, small_payload_bytes=None, large_payload_bytes=None)` | `StorageTestResult` | `InvalidArgument` quando faltam campos exigidos na política vinculada, erros de autenticação/servidor. |

`set_namespace_external_storage` espelha `dw namespace:set-storage-driver`. O
primeiro argumento posicional é o `name` do namespace, como em
`describe_namespace`, `create_namespace` e `update_namespace`. O alias
obsoleto `namespace=` emite `DeprecationWarning`; código novo deve usar `name`
posicional. O Server aceita apenas `driver="local"` e mantém de `config`
apenas a URI do diretório, como `{"uri": "file:///..."}`. O cliente envia
`driver` e `config` como recebidos, e o Server recusa qualquer outro driver com
`422 development_external_storage_driver_unqualified`, lançado como
`InvalidArgument`. O `NamespaceDescription` retornado reflete a política realmente
persistida, incluindo o limite usado como fallback quando o chamador não fornece um.

`test_external_storage` espelha `dw storage:test`. O servidor grava e lê um
payload pequeno e um grande pelo driver externo vinculado e retorna
`StorageTestResult`, que expõe registros `StoragePayloadTestResult` por
payload com campos `status`, `bytes`, `sha256` e `reference_identity_sha256`.
Um `driver` diferente de `local` é recusado com
`422 storage_driver_unavailable`, lançado como `InvalidArgument`.

`NamespaceDescription` contém a política `external_payload_storage` descrita em [Armazenamento externo de payloads](#external-payload-storage). Clientes normais usam automaticamente o transporte descoberto do runtime. Helpers diretos exigem acesso ao provedor pertencente à aplicação; descrever uma política não torna envelopes de provedor solicitações válidas ao Server.

### Cluster e filas de tarefas {#cluster-and-task-queues}

| Método | Retorno | Observações |
| --- | --- | --- |
| `await client.health()` | `dict[str, Any]` | Chama o endpoint de saúde para verificar liveness. |
| `await client.get_cluster_info()` | `dict[str, Any]` | Lê versão do servidor, protocolo, capacidades e metadados de compatibilidade. |
| `await client.list_task_queues()` | `TaskQueueList` | Lista filas visíveis no namespace. |
| `await client.describe_task_queue(name)` | `TaskQueueDescription` | Retorna capacidade de workers, leases atuais, admissão de consultas e fatos do orçamento de despacho. |
| `await client.list_task_queue_build_ids(task_queue)` | `TaskQueueBuildIdRollout` | Obtém snapshot das coortes por build id de uma fila, incluindo workers sem versão na coorte com `build_id` igual a `None`. |
| `await client.drain_task_queue_build_id(task_queue, build_id)` | `TaskQueueBuildIdRolloutState` | Marca uma coorte como drenando para parar de reservar novas tarefas. Passe `build_id=None` para workers sem versão. Idempotente. |
| `await client.resume_task_queue_build_id(task_queue, build_id)` | `TaskQueueBuildIdRolloutState` | Reverte uma drenagem anterior para voltar a reservar trabalho. Passe `build_id=None` para workers sem versão. Idempotente. |

Os tipos de retorno de filas expõem as dataclasses aninhadas
`TaskQueueAdmission`, `TaskQueueTaskAdmission`, `TaskQueueQueryAdmission`,
`TaskQueueBuildIdCohort`, `TaskQueueBuildIdRollout` e
`TaskQueueBuildIdRolloutState`, para que scripts verifiquem capacidade no
servidor e rollout por build id sem interpretar prosa. Veja
[Rollout por build id de workers](/docs/polyglot/worker-build-id-rollout) para
o procedimento completo; os equivalentes CLI são `dw task-queue:build-ids`,
`dw task-queue:drain` e `dw task-queue:resume`.

### Operações de workflow {#workflow-operations}

| Método | Retorno | Interface de falha |
| --- | --- | --- |
| `await client.start_workflow(...)` | `WorkflowHandle` | `WorkflowAlreadyStarted`, `InvalidArgument`, `Unauthorized`, `ServerError` |
| `await client.describe_workflow(workflow_id)` | `WorkflowExecution` | `WorkflowNotFound`, erros de autenticação/servidor |
| `await client.list_workflows(...)` | `WorkflowList` (uma página) | Erros de autenticação/servidor |
| `client.iter_workflows(...)` | `AsyncIterator[WorkflowExecution]` | Erros de página e cancelamento são propagados durante a iteração. [Paginação](#workflow-list-and-history-pages). |
| `await client.list_workflow_runs(workflow_id)` | `WorkflowRunList` | `WorkflowNotFound`, erros de autenticação/servidor |
| `await client.describe_workflow_run(workflow_id, run_id)` | `WorkflowRun` | `WorkflowNotFound`, erros de autenticação/servidor |
| `await client.get_history(workflow_id, run_id, ...)` | uma página de histórico decodificado | `WorkflowNotFound`, erros de autenticação/servidor |
| `client.iter_history(workflow_id, run_id, ...)` | `AsyncIterator[dict[str, Any]]` | Erros de página e cancelamento são propagados durante a iteração. |
| `handle.iter_history(...)` | `AsyncIterator[dict[str, Any]]` | A mesma travessia de histórico. Requer um handle com `run_id` explícito. |
| `await client.export_history(workflow_id, run_id)` | payload de histórico de arquivo decodificado | `WorkflowNotFound`, erros de autenticação/servidor |
| `await client.signal_workflow(workflow_id, signal_name, args=None)` | recibo de admissão (`dict`) | `WorkflowNotFound`, `InvalidArgument`, erros de autenticação/servidor |
| `await client.query_workflow(workflow_id, query_name, args=None)` | recibo de consulta (`dict`) | `QueryFailed`, `WorkflowNotFound`, erros de autenticação/servidor |
| `await client.update_workflow(workflow_id, update_name, args=None, ...)` | recibo de atualização (`dict`) | `UpdateRejected`, `UpdateValidationFailed`, `UpdateFailed`, `WorkflowNotFound`, erros de autenticação/servidor |
| `await client.cancel_workflow(workflow_id, reason=None)` | `None` | `WorkflowNotFound`, erros de autenticação/servidor |
| `await client.terminate_workflow(workflow_id, reason=None)` | `None` | `WorkflowNotFound`, erros de autenticação/servidor |
| `await client.repair_workflow(workflow_id)` | `WorkflowCommandResult` | `WorkflowNotFound`, erros de autenticação/servidor |
| `await client.archive_workflow(workflow_id, reason=None)` | `WorkflowCommandResult` | `WorkflowNotFound`, erros de autenticação/servidor |
| `await client.get_result(handle, poll_interval=0.5, timeout=30.0)` | saída decodificada do workflow | `WorkflowFailed`, `WorkflowCancelled`, `WorkflowTerminated`, `TimeoutError` |

`signal_workflow` retorna o recibo de admissão, incluindo `request_id`. `query_workflow` e `WorkflowHandle.query` retornam um recibo de consulta; leia `receipt["result"]` para o valor decodificado do handler, inclusive quando retorna `None` com sucesso. Veja o [guia do cliente Python](https://python.durable-workflow.com/reference/client/#read-a-query-result).

O Python SDK 2.17.2 corrige resultados Avro válidos de consultas contendo bytes. `result_envelope` continua sendo a representação autoritativa; apenas uma projeção JSON simples opcional que não possa ser codificada é omitida. Os [controles instalados do 2.17.2 publicado / Server nativo 3.9.1](https://github.com/durable-workflow/sdk-python/pull/318#issuecomment-6857958320) (linux/amd64, SQLite) verificam recibos de consulta com bytes aninhados e `None`, substituição a frio do Worker e leituras de atualização de pendente até concluída com null. Os formatos de retorno das consultas continuam como descritos acima. Esse patch não anuncia capabilities de limpeza por timeout nem de política de paralelismo. A evidência anterior do tamanho de conclusão de 2.17.1 mantém seu escopo exato de versão e experimento.

`update_workflow` usa `wait_for="accepted"` por padrão. Seu recibo pode conter
`update_status="accepted"` e `result=None`. Com `wait_for="completed"`,
`wait_timeout_seconds` limita a espera. Quando ela expira, o recibo continua
aceito e define `wait_timed_out=True`. Somente `update_status="completed"`
identifica um resultado concluído, inclusive `None`. Guarde `update_id` para
[ler o resultado mais tarde](https://python.durable-workflow.com/reference/client/#read-an-update-outcome).

`start_workflow` recebe `workflow_type`, `task_queue` e um `workflow_id`
obrigatório, além de `input`, `duplicate_policy`, `memo`,
`search_attributes`, `execution_timeout_seconds`, `run_timeout_seconds`,
`priority`, `fairness_key`, `fairness_weight` e `build_id` opcionais. Ele não
tem o parâmetro `business_key`. Todos os
payloads do chamador são envelopados em Avro antes de cruzar o limite HTTP.

Use `client.get_workflow_handle(workflow_id, run_id=None, workflow_type="")`
quando um script já conhece o ID do workflow e deseja métodos de handle.

| Método de `WorkflowHandle` | Método equivalente do cliente |
| --- | --- |
| `await handle.result(...)` | `client.get_result(handle, ...)` |
| `await handle.describe()` | `client.describe_workflow(handle.workflow_id)` |
| `await handle.signal(name, args=None)` | `client.signal_workflow(...)` |
| `await handle.query(name, args=None)` | `client.query_workflow(...)` |
| `await handle.update(name, args=None, ...)` | `client.update_workflow(...)` |
| `await handle.cancel(reason=None)` | `client.cancel_workflow(...)` |
| `await handle.terminate(reason=None)` | `client.terminate_workflow(...)` |

Ambas as operações fecham a execução no Server imediatamente com resultados
terminais distintos. `cancel_workflow` não entrega uma solicitação cooperativa
ao código do workflow nem executa limpeza de saga/finally. Use
`request_cancellation()` com workers cooperantes para limpeza limitada. Veja o
[guia de cancelamento cooperativo](/docs/polyglot/cancellation) para políticas
de operações, supervisão e recuperação. Para cancelar parte de um workflow
enquanto a execução continua, use um
[escopo de cancelamento](/docs/polyglot/cancellation#cancellation-scopes).

### Identidade do workflow atual {#workflow-identity}

A partir do Python SDK 2.9.0, o código do workflow pode ler as propriedades
somente leitura `ctx.workflow_id` e `ctx.run_id`. Ambas são strings da tarefa
atual e mantêm o mesmo valor durante o replay. Após continue-as-new, o ID do
workflow permanece igual e o sucessor recebe seu próprio ID de execução. Não
o substitua por um ID do predecessor recebido como argumento.

```python
from durable_workflow import workflow

@workflow.defn(name="identity")
class IdentityWorkflow:
    def run(self, ctx):
        identity = {"workflow_id": ctx.workflow_id, "run_id": ctx.run_id}
        yield ctx.schedule_activity("record_identity", [identity])
        return identity
```

Essas propriedades leem a identidade local da tarefa sem uma requisição HTTP.
Para consultar o status fora do código do workflow, use
`await client.describe_workflow(workflow_id)`. Use
`await client.query_workflow(workflow_id, query_name)` para o estado exposto por
um handler de query registrado. As propriedades de identidade não substituem
nenhuma dessas operações.

### Agendamentos {#schedules}

Agendamentos usam `ScheduleSpec` para regras de calendário/intervalo e
`ScheduleAction` para a requisição de início de workflow emitida no disparo.

| Método | Retorno | Observações |
| --- | --- | --- |
| `await client.create_schedule(...)` | `ScheduleHandle` | Cria um agendamento e retorna um handle. |
| `await client.list_schedules()` | `ScheduleList` | Lista agendamentos visíveis. |
| `await client.describe_schedule(schedule_id)` | `ScheduleDescription` | Lê status, ação, próximo disparo e contadores. |
| `await client.update_schedule(schedule_id, ...)` | `None` | Atualiza especificação, ação, política de sobreposição, jitter, memo, atributos de busca ou nota. |
| `await client.pause_schedule(schedule_id, note=None)` | `None` | Pausa disparos futuros. |
| `await client.resume_schedule(schedule_id, note=None)` | `None` | Retoma um agendamento pausado. |
| `await client.trigger_schedule(schedule_id, overlap_policy=None)` | `ScheduleTriggerResult` | Solicita um disparo imediato. |
| `await client.backfill_schedule(schedule_id, start_time=..., end_time=..., overlap_policy=None)` | `ScheduleBackfillResult` | Reproduz janelas de disparo perdidas. |
| `await client.get_schedule_history(schedule_id, *, limit=None, after_sequence=None)` | `ScheduleHistoryPage` | Retorna uma página do stream de auditoria do agendamento em ordem crescente de `sequence`. `limit` é limitado no servidor entre 1 e 500 (padrão 100); `after_sequence` é um cursor não negativo obtido de `next_cursor` da página anterior. Lança `ScheduleNotFound` para ID desconhecido. O histórico sobrevive a `delete_schedule` para permitir auditar por que um agendamento foi removido. |
| `client.iter_schedule_history(schedule_id, *, limit=None, after_sequence=None)` | `AsyncIterator[ScheduleHistoryEvent]` | Produz todos os eventos de auditoria, paginando internamente até o servidor informar `has_more=False`. Mesmas falhas de `get_schedule_history`. |
| `await client.delete_schedule(schedule_id)` | `None` | Exclui o agendamento. |

`client.get_schedule_handle(schedule_id)` retorna `ScheduleHandle` com métodos
`describe`, `update`, `pause`, `resume`, `trigger`, `backfill`, `history`,
`iter_history` e `delete` que encaminham aos métodos correspondentes do
cliente. `ScheduleHandle.history(...)` retorna `ScheduleHistoryPage`, e
`ScheduleHandle.iter_history(...)` retorna `AsyncIterator[ScheduleHistoryEvent]`.

Uma `ScheduleHistoryPage` contém a lista ordenada `events`, flag `has_more`,
inteiro `next_cursor` (ou `None` na última página), `schedule_id` e o
`namespace` responsável. Cada `ScheduleHistoryEvent` contém `sequence`,
`event_type` (`ScheduleCreated`, `SchedulePaused`, `ScheduleResumed`,
`ScheduleUpdated`, `ScheduleTriggered`, `ScheduleTriggerSkipped` ou
`ScheduleDeleted`), `recorded_at`, `workflow_instance_id` e `workflow_run_id`
opcionais para workflows disparados e o dicionário bruto `payload` registrado
pelo plano de controle na transição.

### Eventos de ponte e métodos do plano de workers {#bridge-events-and-worker-plane-methods}

`await client.send_webhook_bridge_event(adapter, action=..., target=..., input=..., idempotency_key=..., correlation=None)`
retorna `BridgeAdapterOutcome`, o mesmo contrato de resultado legível por
máquina usado por `dw bridge:webhook`. É a entrada Python para ingresso
limitado de sistemas baseados em webhooks.

Métodos de baixo nível do plano de workers são públicos para workers
personalizados e testes de protocolo, mas aplicações normais devem usar `Worker`:

| Grupo de métodos | Métodos |
| --- | --- |
| Registro de worker | `register_worker` |
| Tarefas de workflow | `poll_workflow_task`, `complete_workflow_task`, `fail_workflow_task`, `workflow_task_history` |
| Tarefas de consulta | `poll_query_task`, `complete_query_task`, `fail_query_task` |
| Tarefas de atividade | `poll_activity_task`, `complete_activity_task`, `fail_activity_task`, `heartbeat_activity_task` |

Esses métodos enviam `X-Durable-Workflow-Protocol-Version` e usam
`worker_token` quando configurado. Prefira `Worker`, de nível mais alto, a
menos que esteja escrevendo um adaptador de SDK ou teste de conformidade do protocolo.

`workflow_task_history(...)` pagina histórico de replay de uma tarefa de
workflow já sob lease. Chame somente depois de `poll_workflow_task(...)`
retornar `next_history_page_token`:

```python
page = await client.workflow_task_history(
    task_id="workflow-task-01",
    next_history_page_token="history-page-2",
    lease_owner="python-worker-1",
    workflow_task_attempt=2,
)
```

O corpo da requisição usa `next_history_page_token`, `lease_owner` e
`workflow_task_attempt`. A resposta decodificada usa os nomes do protocolo de
workers `history_events`, `total_history_events` e `next_history_page_token`;
não usa os nomes `events` ou `next_page_token` do histórico de execução do plano de controle.

### Workers {#workers}

O registro de workers expõe quais workers o servidor viu recentemente e o que
cada um pode executar. Use esses métodos para rollouts por build id, localizar
workers desatualizados a remover e reconciliar capacidade da frota em scripts de operação.

| Método | Retorno | Interface de falha |
| --- | --- | --- |
| `await client.list_workers(task_queue=None, status=None)` | `WorkerList` | Erros de autenticação/servidor. |
| `await client.describe_worker(worker_id)` | `WorkerDescription` | `WorkerNotFound`, erros de autenticação/servidor. |
| `await client.deregister_worker(worker_id)` | `dict[str, Any]` | `WorkerNotFound`, erros de autenticação/servidor. |

`list_workers` filtra no servidor: passe `task_queue` para restringir a uma
fila e `status` para uma string de status reconhecida. O padrão retorna todos
os workers registrados no namespace.

`WorkerDescription` contém runtime, versão de SDK, build id, tipos de workflow
e atividade declarados, último heartbeat e admissão atual de tarefas, para
que um script decida qual coorte drenar ou quais workers remover do registro.

`deregister_worker` é idempotente no servidor; remove um worker que não envia
mais heartbeats para manter limpos o cálculo de capacidade e `list_workers`.
Não interrompe leases em andamento.

### Atributos de busca {#search-attributes}

Atributos de busca são metadados tipados de namespace presentes em execuções
para filtragem e indexação. O cliente Python espelha a mesma interface do
plano de controle da CLI.

| Método | Retorno | Interface de falha |
| --- | --- | --- |
| `await client.list_search_attributes()` | `SearchAttributeList` | Erros de autenticação/servidor. |
| `await client.create_search_attribute(name, attribute_type)` | `dict[str, Any]` | `InvalidArgument` para nomes duplicados ou tipos sem suporte, erros de autenticação/servidor. |
| `await client.delete_search_attribute(name)` | `dict[str, Any]` | `SearchAttributeNotFound`, `InvalidArgument` para atributo definido pelo sistema, erros de autenticação/servidor. |

`SearchAttributeList` separa definições `system` e `custom`, permitindo a
scripts verificar se as chaves do motor (ID do workflow, status, tipo, início
etc.) estão presentes antes de recusar criar uma chave personalizada
conflitante. Valores suportados de `attribute_type` são `keyword`, `text`,
`int`, `double`, `bool`, `datetime` e `keyword_list`.

### Manutenção do sistema {#system-maintenance}

Scripts de operação e automação de plantão acionam pelo Client os mesmos loops
de manutenção dos comandos `dw system:*`. Cada método exige escopo admin no
token bearer; sem ele, o servidor retorna `Unauthorized`.

| Método | Retorno | Equivalente CLI |
| --- | --- | --- |
| `await client.repair_status()` | `dict[str, Any]` | `dw system:repair-status` |
| `await client.repair_pass(run_ids=None, instance_id=None)` | `dict[str, Any]` | `dw system:repair-pass` |
| `await client.retention_status()` | `dict[str, Any]` | `dw system:retention-status` |
| `await client.retention_pass(run_ids=None, limit=None)` | `dict[str, Any]` | `dw system:retention-pass` |
| `await client.activity_timeout_status()` | `dict[str, Any]` | `dw system:activity-timeout-status` |
| `await client.activity_timeout_pass(execution_ids=None, limit=None)` | `dict[str, Any]` | `dw system:activity-timeout-pass` |

`repair_pass` executa uma varredura de reparo de tarefas. Sem filtros, o
servidor cobre todo o namespace; passe `run_ids` para restringir a uma lista de
execuções ou `instance_id` para limitar a uma instância em execução.

Sem `run_ids`, `retention_pass` pede ao Server para podar execuções
terminais expiradas pela política atual do namespace, até seu limite de
varredura. `run_ids` explícitos apontam diretamente para execuções fechadas e
ignoram essa varredura por idade; podem podar histórico mais recente que a
janela limitada de retenção. Proteções de retenção para sempre e de execuções
arquivadas continuam válidas. `retention_status()` informa política, corte e
lista limitada de elegíveis sem excluir histórico. Revise o
[procedimento de retenção](./server.md#retention) antes de encurtar uma
política ou enviar destinos explícitos.

`activity_timeout_pass` aplica prazos start-to-close e schedule-to-close a
execuções de atividade que já os ultrapassaram. Sem filtros, processa
execuções expiradas até seu limite de varredura; passe `execution_ids` para
uma lista específica ou `limit` para limitar uma passagem.

Esses métodos não lançam erro quando não há trabalho: chamadas repetidas em
períodos tranquilos retornam os mesmos contadores `passes` / `repaired` /
`pruned` com deltas zero, portanto são seguras em scripts de operação via cron.

## Definir workflows {#defining-workflows}

Workflows são classes Python decoradas com `@workflow.defn`. O método `run` é uma função síncrona comum ou um gerador síncrono que produz comandos duráveis para o servidor. Use o gerador quando o workflow precisar de trabalho durável; `async def run` não é suportado.

```python
from durable_workflow import workflow

@workflow.defn(name="order-processing")
class OrderWorkflow:
    def run(self, ctx, *args):
        order = args[0] if args else {}

        # Schedule an activity and wait for the result
        validated = yield ctx.schedule_activity(
            "validate_order", [order]
        )

        # Start a timer (durable sleep)
        yield ctx.start_timer(seconds=60)

        # Schedule another activity
        receipt = yield ctx.schedule_activity(
            "process_payment", [validated]
        )

        return receipt
```

O `name` em `@workflow.defn(name="...")` é a chave de tipo usada entre todas as
linguagens. Deve ser uma string simples, não um caminho de módulo Python ou referência de classe.

### Sinais, consultas e atualizações {#signals-queries-and-updates}

Sinais são registrados no histórico durável e despachados para handlers Python
durante o replay do workflow:

```python
@workflow.defn(name="approval")
class ApprovalWorkflow:
    def __init__(self) -> None:
        self.approved = False
        self.approved_by = None

    @workflow.signal("approve")
    def approve(self, by: str) -> None:
        self.approved = True
        self.approved_by = by

    def run(self, ctx, *args):
        ready = yield ctx.wait_condition(
            lambda: self.approved, key="approval.approved", timeout=60,
        )
        return {
            "status": "approved" if ready else "timed_out",
            "approved": self.approved,
            "approved_by": self.approved_by,
        }
```

A espera pertence ao workflow, não a uma atividade. O predicado lê o estado do manipulador de sinal reconstruído no replay; o worker não mantém um slot de atividade ocupado pela aprovação. O timeout da condição é separado dos prazos finitos do run e da execução completa do workflow. Para concluir um trabalho externo, use uma atividade curta que envia e retorna, com um [callback correlacionado](./polling-patterns.md#callback-and-signal-completion).

Decoradores de receptores de consultas e atualizações permitem que classes de
workflow publiquem nomes estáveis de handlers. Workers Python executam
tarefas de consulta roteadas pelo servidor reproduzindo o histórico confirmado
e invocando o handler registrado sobre esse estado reproduzido. Também aplicam
atualizações aceitas entregues por tarefas de workflow:

```python
@workflow.defn(name="approval")
class ApprovalWorkflow:
    def __init__(self) -> None:
        self.approved = False

    @workflow.query("status")
    def status(self) -> dict:
        return {"approved": self.approved}

    @workflow.update("set_approval")
    def set_approval(self, approved: bool) -> dict:
        self.approved = approved
        return {"approved": self.approved}

    @set_approval.validator
    def validate_set_approval(self, approved: bool) -> None:
        if not isinstance(approved, bool):
            raise ValueError("approved must be boolean")
```

Workers Python concluem consultas roteadas pelo servidor retornando um
resultado de tarefa de consulta. Para um validador de atualização declarado,
o worker recebe uma tarefa dedicada de validação, reproduz o estado
autoritativo do workflow e invoca somente o validador. O servidor não registra
atualização aceita nem despacha o handler de atualização antes de essa
validação ter sucesso. Workers com validadores recusam o registro a menos
que a descoberta anuncie o contrato síncrono de pré-aceitação; rejeição,
workers ausentes ou incompatíveis, perda de worker, timeout e conclusão
duplicada ou antiga isolada por fencing continuam sendo resultados tipados
explícitos. Workers Go, PHP, Rust e TypeScript também criam validadores;
consulte
[Valide atualizações antes da aceitação](../features/updates.md#validate-updates-before-acceptance).

### Falhas de entrada e replay de atualizações {#update-input-and-replay-failures}

A partir do SDK Python 2.37.0, se um worker não conseguir decodificar os argumentos de uma atualização recém-atribuída ou vinculá-los a um handler tipado, ele faz a atualização falhar antes de chamar o handler. O worker informa `update_argument_decode_failed` com uma mensagem fixa e a execução do workflow continua.

Sem proteção de payload, o Native Server recusa, no envio, argumentos que não correspondem ao contrato do handler da execução e retorna `invalid_update_arguments`. A atualização não é atribuída a nenhum worker. Com proteção de payload, o worker verifica os argumentos.

No Native Server 3.35.0, o recibo de falha entregue ao chamador contém uma mensagem e um ID de falha. O tipo de exceção aparece somente no evento de histórico `UpdateCompleted` sem proteção. Com proteção de payload, o Native registra `ProtectedUpdateFailed` e devolve a mensagem genérica “Protected update execution failed.”. [Server #1508](https://github.com/durable-workflow/server/issues/1508) acompanha a preservação do código fixo em falhas protegidas.

Se a entrada ou o resultado de uma atualização persistida estiver ilegível durante o replay, a tarefa do workflow falha com `payload_type_mismatch` e a sequência do evento no histórico. Se o handler estiver ausente, a tarefa falha com `update_handler_unavailable`. Nos dois casos, um worker compatível pode retomar a mesma execução. Ao reproduzir um sucesso registrado, uma exceção no handler, uma falha de codificação ou um resultado diferente produz `recorded_command_detail_mismatch`, que bloqueia o replay e exige reparo.

### Ciclo de vida dos handlers {#handler-lifecycle}

**Validação publicada.** O SDK Python 2.6.2 introduziu as proteções de handlers abaixo. Consultas assíncronas e validadores de atualização roteados pelo Server continuam suportados. Veja o escopo corrigido em [SDK #177](https://github.com/durable-workflow/sdk-python/issues/177#issuecomment-6296781770).

Cada replay constrói uma nova instância do workflow antes de executar `run()`. Sinais já registrados no início do workflow são aplicados depois que `run()` chega ao primeiro `yield`; assim, o construtor e a inicialização anterior ao yield acontecem primeiro. Handlers de sinal e atualização modificam esse estado reconstruído. Consultas o inspecionam sem alterar o estado durável; validadores de atualização inspecionam um estado reconstruído descartável antes da aceitação. Coloque comandos duráveis de atividades, timers e workflows filhos em `run()`, não em um handler.

| Handler | Forma suportada e resultado de uma falha |
| --- | --- |
| `@workflow.signal` | Função síncrona. Uma exceção ao aplicar o sinal durante o replay faz a execução do workflow falhar. |
| `@workflow.update` | Função síncrona. Uma exceção do handler durante uma atualização recém-atribuída faz essa atualização falhar. |
| `@workflow.update_validator` ou `@update_method.validator` | Função síncrona ou `async def` no Worker. Uma exceção rejeita a atualização antes da aceitação. |
| `@workflow.query` | Função síncrona ou `async def` no Worker. Uma exceção do handler faz a consulta falhar, não a execução do workflow. |

A validação recusa funções de corrotina para sinais e atualizações, e funções geradoras ou geradoras assíncronas para **todos** os tipos de handlers decorados, inclusive consultas e validadores. Ela lança `InvalidWorkflowDefinition` na definição, no registro ou no replay, incluindo handlers herdados e ferramentas offline. Wrappers síncronos de sinal e atualização não podem contornar as proteções retornando valores assíncronos. Retornar valores geradores ou geradores assíncronos é recusado para qualquer tipo de handler. Essas restrições não proíbem o gerador síncrono usado por `run()`.

Para uma consulta roteada pelo Server, o Worker aguarda explicitamente o resultado assíncrono sob o prazo original da consulta e a autoridade de claim/cancelamento. A espera não concede um novo orçamento nem permite um resultado após a perda de autoridade. Na validação anterior à aceitação, o Worker também aguarda o resultado assíncrono do validador sobre um estado reconstruído descartável.

Os helpers locais síncronos não podem aguardar. `workflow.query_state()` recusa um resultado assíncrono com `QueryFailed`, e `workflow.validate_update()` o recusa com `UpdateRejected`. Eles fecham as corrotinas retornadas em vez de deixá-las escapar como resultados das operações.

### Contexto do workflow {#workflow-context}

O `WorkflowContext` passado a `run` fornece operações determinísticas:

| Método | Descrição |
|--------|-------------|
| `ctx.schedule_activity(type, args)` | Agenda uma tarefa de atividade, opcionalmente com novas tentativas e timeouts por chamada |
| `ctx.start_timer(seconds)` | Espera durável |
| `ctx.start_child_workflow(type, args)` | Inicia um workflow filho, opcionalmente com novas tentativas e timeouts de workflow por chamada |
| `yield [command, [...]]` | Aguarda um grupo determinístico aninhado de atividades, workflows filhos, temporizadores ou tipos mistos na ordem de entrada |
| `yield ctx.select({key: command, ...})` | Retoma com o primeiro membro confirmado duravelmente, mantendo handles de todos os não vencedores |
| `ctx.saga()` | Registra e executa compensações duráveis de atividades em ordem inversa |
| `ctx.side_effect(fn)` | Captura um valor não determinístico |
| `ctx.get_version(change_id, min, max)` | Versionamento seguro do código de workflow |
| `ctx.upsert_search_attributes(attrs)` | Atualiza atributos de busca |
| `ctx.continue_as_new(*args)` | Reinicia o workflow com nova entrada |
| `ctx.now()` | Horário de início persistido do workflow, fixo durante este run |
| `ctx.replay_now()` | Horário UTC seguro para replay que avança: o início do run na entrada e depois o horário registrado de cada passo durável consumido |
| `ctx.random()` | Gerador aleatório com semente |
| `ctx.uuid4()` | UUID determinístico |
| `ctx.logger` | Logger silencioso durante replay |

Antes de aumentar `min` em `ctx.get_version(...)` ou remover uma ramificação
legada, use a [verificação de uso de versões](/docs/features/versioning/#check-version-usage) para
encontrar as execuções abertas que ainda dependem dela. A partir da 2.56.0,
`await client.workflow_version_usage(workflow_type, change_id, min_version)`
faz essa leitura e retorna um `WorkflowVersionUsagePage`; passe o seu
`next_cursor` como `cursor=` para obter a próxima página.

### Limpeza de tempo limite e orçamento de histórico {#timeout-cleanup-and-history-budget}

O SDK Python 2.56.0 e posteriores definem a
[limpeza acionada pelo prazo](../features/timeouts.md#timeout-cleanup) no início.
`Client.start_workflow()`, `signal_with_start()` e
`prepare_signal_with_start()` aceitam `timeout_cleanup_seconds`, enviado apenas
quando definido, e `ctx.start_child_workflow()` o aceita para um filho. O SDK
lança `ValueError` para uma reserva fora do intervalo de 1 a 86.400 segundos, ou
que não seja menor que cada tempo limite definido, antes de enviar a
requisição. Quando nenhum worker ativo na fila anuncia a limpeza de tempo
limite, o início lança `TimeoutCleanupNotSupported`, o
`422 timeout_cleanup_not_supported` do Server, com a fila em `task_queue`. Um
worker Python anuncia a limpeza de tempo limite quando é executado com
`capabilities=["cooperative_cancellation"]`.

```python
handle = await client.start_workflow(
    workflow_type="orders.process",
    task_queue="orders",
    workflow_id=f"order-{order_id}",
    input=[order_id],
    execution_timeout_seconds=3600,
    timeout_cleanup_seconds=120,
)
```

`budget = yield ctx.history_budget()` retorna o
[orçamento de histórico](../features/continue-as-new.md#history-budget) do Server
para a tarefa de workflow atual como um `HistoryBudget`: `event_count`,
`size_bytes`, `fan_out`, `pressure`, `pressure_dimensions` e
`continue_as_new_recommended`. A primeira execução registra a leitura no
histórico como um efeito colateral, e cada replay retorna o valor registrado.
Portanto, um loop que continua como novo seguindo a recomendação continua na
mesma iteração em todo replay. Cada chamada registra um evento.

### Compatibilidade de entrada e recuperação {#entry-compatibility-and-recovery}

**Suporte publicado.** O SDK Python 2.6.2 introduziu a proteção de entrada abaixo, com roteamento e recuperação no Server 2.9.9. Essas são as versões mínimas para esses recursos; instale as versões estáveis atuais para receber correções de segurança.

Antes de chamar `run(ctx, *start_input)`, o worker vincula os argumentos registrados à assinatura de entrada. Um argumento obrigatório ausente ou uma quantidade incompatível de argumentos gera `WorkflowEntryArgumentsMismatchError` com motivo `workflow_entry_arguments_mismatch` antes de executar o corpo. Valores padrão preenchem somente argumentos omitidos. As anotações Python continuam sem imposição: mudar uma anotação não valida nem converte os dados registrados. Um `TypeError` lançado após entrar corretamente no corpo normal ou gerador continua sendo uma falha da aplicação.

O worker anuncia `workflow_entry_arguments_validation` automaticamente. Com um Server qualificado, a tarefa com falha fica bloqueada para replay, enquanto a execução original permanece não terminal. Runtimes antigos podem repetir essa tarefa; a recusa do SDK sozinha não estabelece o contrato completo de recuperação.

Inspecione a execução exata com `await client.describe_workflow_run(workflow_id, run_id)` e o endpoint de depuração da execução selecionada. Após restaurar um método de entrada compatível, use a rota HTTP de reparo da execução selecionada no [procedimento de recuperação](../failures-and-recovery.md#service-entry-recovery). Já `await client.repair_workflow(workflow_id)` e `handle.repair()` resolvem a execução atual da instância; nenhum aceita um argumento de run id. Preserve entrada, histórico, namespace, fila, build e prazos originais. Para alterar comandos, coloque `ctx.get_version` dentro desse método compatível e valide o replay a frio pelo [roteamento de definições](./worker-compatibility-routing.md#definition-fingerprint-evolution).

### Tempo do workflow e esperas duráveis {#workflow-time-and-durable-waits}

Durante o replay no worker, `ctx.now()` retorna o **horário de início
persistido do run**. Ele não avança após uma atividade, temporizador, sinal ou
outra etapa durável. Replays a frio do mesmo histórico retornam o mesmo valor
inicial. Um sucessor continue-as-new tem seu próprio horário de início e não
mantém a referência do relógio do predecessor.

A [implementação Python publicada](https://github.com/durable-workflow/sdk-python/blob/150c6f6bc14e3516f75cc615b2f75f093ed84ea1/src/durable_workflow/workflow.py#L2594-L2601)
usa `WorkflowStarted.payload.timestamp` quando presente; caso contrário, usa o
valor canônico `WorkflowStarted.recorded_at`. Um horário persistido ausente ou
inválido gera um erro explícito de relógio, sem autorizar a leitura do relógio
de parede do worker. Esse é o contrato de início fixo definido no
[SDK #146](https://github.com/durable-workflow/sdk-python/issues/146).

Aguarde uma operação durável em vez de repetir um laço até `ctx.now()` mudar:

```python
from durable_workflow import workflow


@workflow.defn(name="wait_without_clock_loop")
class WaitWithoutClockLoop:
    def run(self, ctx):
        started_at = ctx.now()
        yield ctx.start_timer(30)
        return {
            "run_started_at": started_at.isoformat(),
            "after_wait": ctx.now().isoformat(),
        }
```

A conclusão durável do temporizador retoma o workflow. Os dois horários
retornados são o mesmo início. Um laço como `while ctx.now() < deadline` não
passa a falso apenas porque os temporizadores disparam.

Para um atraso relativo, use `yield ctx.start_timer(seconds)` ou
`yield ctx.sleep(seconds)`. Use a [seleção da primeira conclusão](#first-completion-selection)
quando um trabalho precisar disputar com um temporizador durável. Configure
`execution_timeout_seconds` e `run_timeout_seconds` em
`client.start_workflow(...)` quando o Server precisar impor um prazo ao
workflow, inclusive com os workers parados. Um timeout HTTP ou da espera de
`get_result()` limita apenas essa requisição local; ele não substitui o prazo
persistido do workflow. Para manter um prazo da aplicação em continue-as-new,
passe-o explicitamente como entrada sem substituir o prazo original de
execução do Server.

Para medir o tempo decorrido dentro de uma invocação de atividade, leia ali
um relógio monotônico e retorne a duração como resultado da atividade. Para um
prazo UTC externo, faça uma atividade consultar o relógio externo que é a
fonte de autoridade e retornar sua decisão; o workflow reproduz esse resultado
registrado. Nunca compare horários UTC com valores monotônicos nem subtraia
leituras monotônicas de processos ou hosts diferentes. Subtrair `ctx.now()`
não mede tempo de processamento ativo nem tempo de parede decorrido em Python.

#### Relógio de replay que avança {#advancing-replay-clock}

`ctx.replay_now()` é um relógio UTC adicional que avança com o histórico
consumido. Os SDKs de Rust (`WorkflowContext::replay_now()`) e de PHP no modo
de serviço (`WorkflowContext::replayNow()`) oferecem o mesmo relógio.

- Na entrada normal do workflow, antes de qualquer passo durável, ele retorna o
  início canônico do run (para um sucessor de redrive, o início do run original). O Server 3.6.0 e versões posteriores enviam esse
  instante em cada tarefa de workflow como `replay_clock`. Os horários de
  inserção no histórico, de despacho e de lease nunca são usados no lugar dele.
- Depois de um passo durável compatível, ele retorna o horário registrado desse
  passo: atividades, temporizadores, workflows filhos, grupos validados e
  seleções duráveis em todos os SDKs.
- Uma espera de condição marcada para o relógio de resolução v1 retorna seu
  instante de resolução registrado quando um sinal a satisfaz. Qualquer outra
  espera de condição satisfeita mantém o valor anterior. Uma espera de condição
  que expira retorna o horário registrado do seu temporizador de timeout. Veja
  [Esperas de condições](#condition-wait-clock). Uma espera de
  sinal satisfeita em Rust (Rust SDK 4.32.0 e posteriores) também mantém o valor
  anterior, pelo mesmo motivo.
- Leituras repetidas entre passos duráveis retornam o mesmo valor, e cada replay do run retorna os mesmos valores. Não há garantia de que o relógio seja monotônico: um limite comprovado posterior pode trazer um horário registrado anterior.

Em Python, um grupo paralelo concluído que contém apenas temporizadores duráveis
simples usa o horário de disparo registrado mais recente, com precisão de
milissegundos. Em caso de empate, o relógio retorna o horário registrado do
primeiro temporizador definido, com a precisão original.

As versões publicadas dos SDKs de PHP, Python e Rust e do executor do Workflow
para workers externos retornaram o mesmo horário de replay para um grupo misto
de atividade e temporizador. Se os horários registrados forem arredondados para
o mesmo milissegundo canônico, o relógio retorna o do primeiro elemento
definido com a precisão original.
[Teste de replay das versões publicadas](https://github.com/durable-workflow/.github/issues/215#issuecomment-7317452326)

Após uma seleção durável validada, todos os SDKs e o executor do Workflow para
workers externos retornam o horário registrado de `SelectionResolved`. O
horário conserva a precisão original quando outro membro termina mais tarde.
Isso requer PHP SDK 3.36.0, Python SDK 2.30.0, Rust SDK 4.29.0 ou Workflow
2.46.5; versões anteriores informam que o relógio está indisponível depois de
uma seleção.
[Verificação do PHP](https://github.com/durable-workflow/.github/issues/215#issuecomment-7309831205) · [Verificação do Python](https://github.com/durable-workflow/.github/issues/215#issuecomment-7317452326) · [Verificação do Rust](https://github.com/durable-workflow/.github/issues/215#issuecomment-7310763814) · [Verificação do Workflow](https://github.com/durable-workflow/.github/issues/215#issuecomment-7311923901)

##### Esperas de condições {#condition-wait-clock}

O que o relógio retorna após uma espera de condição satisfeita depende de a
espera estar marcada ou não para o relógio de resolução v1.

**Esperas marcadas.** Um worker que registra a capability
`condition_wait_resolution_clock` marca cada nova espera de condição raiz que
abre com `condition_wait_resolution_clock_policy: "task_start_v1"`, quando o
Server permite isso naquela tarefa de workflow. A abertura registra a política,
e cada reabertura da mesma espera a mantém. Uma espera dentro de um escopo de
cancelamento ou de uma seleção não é marcada.

Quando um sinal satisfaz uma espera marcada, a leitura após a espera retorna o
instante que o Server fixou para essa resolução. O Server fixa esse instante ao
criar a tarefa de workflow para o sinal ou para a avaliação do predicado que vem
em seguida, antes que qualquer código do workflow seja executado. Ele mantém
esse instante entre novas tentativas de poll, novos leases e novas tentativas
da tarefa, então a primeira execução consegue lê-lo. O worker confirma a espera
na primeira tarefa que avança além dela, e o Server registra o mesmo instante em
`ConditionWaitSatisfied`:

```json
{
  "condition_wait_resolution_clock": {
    "schema": "durable-workflow.condition-wait-resolution-clock/v1",
    "resolved_at": "2026-11-12T10:00:00.123456Z"
  }
}
```

O replay lê esse payload, então a primeira execução, um worker substituto e um
replay offline do histórico exportado leem o mesmo instante. O `recorded_at` do
evento continua registrando quando o evento foi inserido. No Server nativo, uma
atualização que satisfaz uma espera de entrada ordenada marcada usa o mesmo
instante por meio da resolução explícita da espera. Após qualquer outra espera,
uma atualização não move o relógio.

Uma espera marcada mantém o valor anterior, e sua satisfação é registrada sem
relógio, quando nenhum instante está vinculado a ela:

- um temporizador, um resultado de atividade ou qualquer outra tarefa que não
  seja o sinal dessa espera é a primeira tarefa a avançar além da espera;
- há mais de uma espera marcada aberta no momento do lease da tarefa;
- o instante fixado é anterior à abertura da espera.

Um despertar que deixa o predicado falso não registra satisfação e não move o
relógio. Se o `condition_wait_resolution_clock` registrado estiver presente,
mas for inválido, por exemplo com uma versão de schema desconhecida ou um
`resolved_at` que não esteja em UTC canônico com seis dígitos fracionários, o
relógio fica indisponível a partir desse ponto.

**Outras esperas satisfeitas.** Uma espera sem a política, e toda satisfação
registrada sem o relógio, deixa o relógio onde estava: a leitura após a espera
retorna o valor que o workflow leu logo antes dela, inclusive um valor
indisponível. Isso vale igualmente na primeira execução e em cada replay.
Abrange históricos registrados antes do relógio v1, esperas abertas por workers
ou Servers mais antigos, um predicado que já era verdadeiro e uma espera
reaberta antes de ser satisfeita. Sem o instante fixado, o Server grava
`ConditionWaitSatisfied` somente quando a tarefa de workflow que avaliou o
predicado é concluída. Nesse momento, o código após a espera já foi executado,
então a primeira execução não consegue ler esse horário.

**Timeouts.** Uma espera de condição que expira retorna o horário registrado do
seu `TimerFired` de timeout da condição. O Server registra esse evento quando o
temporizador dispara, antes da tarefa de workflow que retoma o código, então a
primeira execução e cada replay leem o mesmo instante. Um evento
`ConditionWaitTimedOut` do Core só é usado quando traz esse mesmo instante. Um
timeout registrado em outro momento mantém o valor anterior. Isso inclui uma
espera de entrada ordenada, cujo worker grava o timeout quando sua tarefa é
concluída.

**Versões.** O relógio de esperas marcadas requer PHP SDK 3.39.0, Python SDK
2.32.0 ou Rust SDK 5.1.0, com o Server nativo 3.34.0 ou o Workflow 2.48.0. A
regra de timeout e a regra do valor anterior requerem PHP SDK 3.37.0, Python SDK
2.31.0 ou Rust SDK 4.31.0. O relógio versionado do executor do Workflow para
workers externos segue as mesmas regras. A execução embutida no Workflow 2.48.0
registra o mesmo `condition_wait_resolution_clock` quando uma espera de condição
raiz é satisfeita, no instante que `Workflow::now()` lê, então um SDK do modo de
serviço que faz replay desse histórico lê o mesmo valor. Históricos embutidos
anteriores não têm relógio registrado, e os SDKs do modo de serviço mantêm o
valor anterior após essas esperas.

**Pools de workers mistos.** Um run que registra a política ou um relógio de
resolução precisa da capability `condition_wait_resolution_clock` para suas
tarefas de workflow, consultas e validações de atualização, inclusive depois que
um histórico embutido com um relógio registrado é importado. Enquanto a fila de
tarefas do run não tiver nenhum worker ativo com a capability para o seu tipo de
workflow, a tarefa aguarda e os diagnósticos do run informam
`condition_wait_resolution_clock_worker_unavailable`. Atualize todas as réplicas
do Server que atendem a fila antes de implantar workers que emitem a política.
No Workflow, execute `php artisan migrate` e atualize primeiro todas as réplicas
do Core.

**Ao atualizar.** Uma espera mantém a escolha registrada quando foi aberta,
então os runs em andamento fazem replay sem alteração. Depois da atualização,
uma espera satisfeita por sinal que um worker com a capability abre retorna seu
instante de resolução em vez do valor anterior. Versões do Python anteriores à
2.31.0 informam que o relógio está indisponível depois de uma espera de
condição. Versões do PHP anteriores à 3.37.0 e do Rust anteriores à 4.31.0
reproduzem o horário de `ConditionWaitSatisfied`, que a primeira execução delas
não conseguia ler. Um workflow em execução que ramifica com base na leitura após
uma espera de condição segue o outro ramo quando faz replay sob uma regra
diferente. Coloque esse código atrás de uma verificação de versão ou drene esses
runs primeiro.
[Caso de conformidade compartilhado](https://github.com/durable-workflow/.github/tree/main/conformance/replay-clock) ·
[Verificação publicada](https://github.com/durable-workflow/.github/pull/526#issuecomment-7357693913)

Por isso, um loop com prazo em torno de um temporizador durável termina, e a
diferença entre leituras feitas após dois passos duráveis mede o tempo
decorrido registrado entre eles:

```python
from datetime import timedelta

from durable_workflow import workflow


@workflow.defn(name="poll_until_deadline")
class PollUntilDeadline:
    def run(self, ctx):
        deadline = ctx.replay_now() + timedelta(minutes=10)
        while ctx.replay_now() < deadline:
            yield ctx.schedule_activity("check_status", [])
            yield ctx.start_timer(60)
        return "deadline reached"
```

Quando o SDK não consegue comprovar o horário, `ctx.replay_now()` lança
`ReplayClockUnavailable` em vez de usar qualquer outro horário:

- na entrada com uma tarefa sem portador: Servers anteriores ao 3.6.0, ou um
  run cujo início o Server não consegue comprovar;
- depois de operações inline e locais, como efeitos colaterais, marcadores de
  versão, atualizações de memo e de atributos de pesquisa, e atividades locais.
  Elas continuam indisponíveis até que o Core defina um horário persistido para
  esses passos;
- depois de outros modos de grupo e em escopos de cancelamento;
- depois de uma espera de condição satisfeita cujo relógio de resolução
  registrado está presente, mas é inválido;
- em handlers de consulta: sempre no PHP, e no Python e no Rust a menos que o histórico consultado termine em um limite escalar compatível (limites agrupados não fornecem horário de consulta).

Um `ReplayClockUnavailable` não tratado faz o workflow falhar como qualquer
outra exceção.

##### Leituras do relógio após passos inline não são portáveis {#inline-step-clock-reads}

Passos inline são efeitos colaterais, marcadores de versão, atualizações de memo
e de atributos de pesquisa, e atividades locais. Até que o Core defina um
horário persistido para eles, uma leitura do relógio logo depois de um deles não
é portável entre runners nem em frotas mistas:

- Os SDKs do modo de serviço (o SDK de PHP, Python e Rust) informam o relógio
  como indisponível nesse ponto.
- No motor embutido, `Workflow::now()` passa para o horário registrado do passo.
- No runner de workers externos (o `WorkflowFiberRunner` do protocolo de workers
  do pacote embutido, que workers PHP externos usam por meio do bridge), efeitos
  colaterais, atualizações de memo e de atributos de pesquisa e marcadores de
  versão se comportam da mesma forma: uma primeira execução mantém o horário do
  limite anterior, enquanto um replay lê o horário registrado do passo. Nos
  marcadores de versão, essa divergência é mantida de propósito: substituir o
  fixture de replay fixado `repeated-version-legacy-clock-boundaries` mudaria a
  saída do replay de runs que já estão em andamento.
- Por isso, a leitura diverge sempre que a primeira execução rodou no runner de
  workers externos, inclusive em uma frota só de workers externos, e sempre que
  um run puder passar de um runner para outro, porque primeiras execuções
  embutidas e externas leem horários diferentes.

Não dependa de uma leitura do relógio logo depois de um passo inline: leia o
relógio depois do próximo passo durável.

Python e Rust reconstroem o workflow a partir do histórico para responder a uma
consulta ou a uma validação de atualização antes da aceitação. Se o workflow
reconstruído ler o relógio na entrada e a tarefa não tiver `replay_clock` (os
Servers anteriores à 3.30.0 nunca o enviam nessas tarefas), a
consulta ou a validação falha em vez de responder com um estado que a tarefa de
workflow nunca calculou. O SDK de PHP nunca reconstrói o corpo do workflow para
consultas ou atualizações.

O replay offline (`replay()`, `Replayer.replay()`, `replay_history()`) recebe o objeto da tarefa como `replay_clock_entry`. O `WorkflowEnvironment` em memória não fornece portador, então leituras na entrada ficam indisponíveis nele.

**Status de lançamento.** O valor de entrada (os três SDKs) e a regra para consultas e validações (Python e Rust) chegam no SDK PHP 3.32.0, no SDK Python 2.24.0 e no SDK Rust 4.25.0 e exigem
Server 3.6.0 ou posterior. O portador nas tarefas de consulta e validação chega
no Server 3.30.0. O runner do protocolo de workers do pacote embarcado
(`WorkflowFiberRunner`) aceita o portador a partir do Workflow 2.42.0: quando o
código que constrói o runner o repassa, `Workflow::now()` na entrada retorna o
início canônico da execução. Versões anteriores dos SDKs informam a entrada
como indisponível.

**Atualização.** Um workflow em execução cujo código se ramifica conforme a
leitura de entrada esteja indisponível, por exemplo capturando
`ReplayClockUnavailable`, segue o outro ramo no replay depois da atualização, durante um deploy gradual que mistura workers antigos e novos, ou depois de atualizar o Server para 3.6.0.
Coloque esse código atrás de `ctx.get_version(...)` ou deixe esses runs
terminarem antes. `ctx.now()` mantém seu horário de início fixo, então os runs
que o leem fazem replay sem mudanças.

#### Diferenças entre os relógios dos SDKs {#clock-differences-across-sdks}

Essas APIs são determinísticas quando disponíveis, mas não compartilham um único relógio:

| Superfície de autoria | Chamadas repetidas e etapas duráveis | Sucessor continue-as-new |
| --- | --- | --- |
| PHP no modo de serviço `WorkflowContext::replayNow()` | Retorna a hora registrada nas etapas compatíveis. | Começa no início próprio do run sucessor. |
| Python `ctx.now()` | Fixo no horário de início persistido deste run, inclusive depois de um temporizador ou atividade. | Usa a referência inicial do run sucessor. |
| Python `ctx.replay_now()` | Começa no início do run e avança para o horário registrado de cada passo consumido compatível. Veja [Relógio de replay que avança](#advancing-replay-clock). | Começa no início próprio do run sucessor. |
| Rust no modo de serviço `WorkflowContext::replay_now()` | Retorna a hora registrada nas etapas compatíveis. | Começa no início próprio do run sucessor. |

Os relógios do modo de serviço compartilham um contrato. Ao portar um workflow da
biblioteca Laravel embutida, observe que o `Workflow::now()` dela também passa para o horário registrado de um passo
inline, como um efeito colateral, onde os relógios do modo de serviço informam
o horário como indisponível, então essa leitura não é portável (veja
[Leituras do relógio após passos inline não são portáveis](#inline-step-clock-reads)).
Ele também passa para o horário de resolução de uma espera de condição
satisfeita. Os relógios do modo de serviço leem esse horário somente quando a
satisfação registra um relógio de resolução v1 e, caso contrário, mantêm o
valor anterior (veja
[Esperas de condições](#condition-wait-clock)). Leve a operação durável e a política de prazo em
vez de presumir que todo helper de relógio se comporta igual.

#### Ordene eventos emitidos com valores de sequência {#order-emitted-events-with-sequence-values}

Um horário do workflow não é uma chave de ordenação de eventos. Eventos Python
marcados com `ctx.now()` podem ter todos o mesmo horário. Use os
[offsets de Workflow Streams](./workflow-streams.md) ou
um contador determinístico local ao workflow. Combine um contador local ao run
com `run_id`; passe-o explicitamente por continue-as-new se a aplicação
precisar de uma sequência lógica única. Streams ou runs independentes não
ganham uma ordem global a partir de seus horários.

Leituras repetidas de `ctx.replay_now()` entre passos duráveis também retornam um único valor; portanto, também não o use para ordenar eventos.

### Novas tentativas e timeouts de atividades {#activity-retries-and-timeouts}

A partir do Native Server 3.35.0, atividades remotas recém-agendadas sem prazo de início à conclusão, de agendamento à conclusão ou de heartbeat têm um prazo padrão de uma hora por tentativa. Consulte a [configuração do namespace e as regras de prazo](./activity-options.md#default-remote-activity-deadline). Sem uma política de novas tentativas, uma atividade tem [uma única tentativa](./activity-options.md#default-attempts).

Use `ActivityRetryPolicy` e argumentos nomeados de timeout em
`ctx.schedule_activity(...)` quando uma chamada precisar de orçamento de novas
tentativas ou prazo diferente do comportamento padrão de tentativa única:

```python
from durable_workflow import ActivityRetryPolicy

receipt = yield ctx.schedule_activity(
    "process_payment",
    [validated],
    retry_policy=ActivityRetryPolicy.exponential(
        max_attempts=4,
        initial_interval_seconds=1,
        backoff_coefficient=2,
        maximum_interval_seconds=30,
        non_retryable_error_types=["ValidationError"],
    ),
    start_to_close_timeout=120,
    schedule_to_close_timeout=300,
    heartbeat_timeout=15,
)
```

`ActivityRetryPolicy.exponential(...)` (Python SDK 2.18.0 e posteriores) gera os intervalos com um intervalo máximo padrão de 60 segundos. Com nove tentativas no total, as novas tentativas aguardam `1, 2, 4, 8, 16, 32, 60, 60` segundos. Passe um `maximum_interval_seconds` finito para escolher outro limite; `None`, infinitos e NaN são recusados. O construtor `ActivityRetryPolicy(...)` mantém o comportamento anterior: omitir `maximum_interval_seconds`, ou passar `None`, não aplica limite. Os intervalos gerados são registrados com a atividade agendada, então históricos registrados por versões anteriores do SDK fazem replay com seus intervalos originais. Para uma atividade local, passe `ActivityRetryPolicy.exponential(...).to_dict()` como `retry_policy`.

`start_to_close_timeout` limita uma tentativa após o worker iniciá-la.
`schedule_to_close_timeout` limita toda a execução da atividade entre todas as
tentativas. `heartbeat_timeout` exige que atividades de longa duração chamem
`activity.context().heartbeat(...)` antes de o intervalo expirar. A política
de novas tentativas é capturada na execução durável quando ela é agendada,
portanto implantações posteriores não alteram tentativas já em andamento.

`ctx.schedule_activity(..., queue="payments-v2")` seleciona a fila de uma nova execução de atividade. Atividades já registradas, suas novas tentativas e tarefas reparadas mantêm a fila original. Alterar `Worker.task_queue` não move essas tarefas nem a fila de workflow das execuções existentes. Mantenha o pool antigo compatível disponível até contabilizar todas as dependências; consulte as [filas de atividade registradas](./task-matching-dispatch.md#recorded-activity-queues).

### Regras de determinismo {#determinism-rules}

O código do workflow é reproduzido do histórico. Não deve realizar diretamente
operações não determinísticas:

- Sem E/S (chamadas HTTP, leitura de arquivos, consultas ao banco)
- Sem `datetime.now()` ou `time.time()`; use `ctx.now()` apenas como referência fixa do início do run e temporizadores duráveis para esperar.
- Sem `random.random()`; use `ctx.random()`
- Sem `uuid.uuid4()`; use `ctx.uuid4()`

Todo não determinismo deve passar pelo contexto ou ser capturado com `ctx.side_effect()`.

#### Blocos finally e gerenciadores de contexto {#workflow-cleanup}

**SDK 2.12.2 e posteriores.** Uma suspensão não é uma saída do workflow. Durante
o descarte de um replay suspenso, o Python pode executar blocos `finally` e as
saídas de `with`. O SDK descarta comandos duráveis e mensagens de `ctx.logger`
gerados apenas por esse descarte; as consultas veem o estado no comando
pendente. A conclusão, a falha ou o cancelamento cooperativo reais executam a
limpeza pelo histórico normal; o replay a frio utiliza os resultados registrados.

Evite E/S direta nesses blocos. Agende a limpeza externa como uma atividade com
`yield ctx.schedule_activity(...)` e envolva essa atividade em
`with ctx.cancellation_shield():` se ela precisar terminar após o cancelamento cooperativo.

### Fan-out {#fan-out}

Produza uma lista de comandos com yield para executá-los concorrentemente:

```python
@workflow.defn(name="fan-out-example")
class FanOutWorkflow:
    def run(self, ctx, *args):
        items = args[0]

        # Nested lists may mix activities, children, and timers.
        results = yield [
            ctx.schedule_activity("process_item", [items[0]]),
            [
                ctx.start_child_workflow("process-batch", [items[1:]]),
                ctx.start_timer(1),
            ],
        ]

        return results  # same nested shape and input order
```

O worker emite um comando comum por folha durável e anexa os campos estáveis
compartilhados `parallel_group_*` e o caminho completo de fora para dentro.
O histórico pode fechar membros em qualquer ordem; o replay ainda vincula
resultados e falhas pela posição durável da entrada. Entrega terminal
duplicada exata é ignorada. Histórico pendente após reinício e histórico
totalmente concluído reconstroem o mesmo grupo sem reagendar trabalho concluído.

### Seleção da primeira conclusão {#first-completion-selection}

Use `ctx.select()` quando dois membros independentes devam iniciar juntos, mas
o workflow possa avançar após a conclusão de um deles. O Native Server admite
apenas os pares que lista em `selection_member_pairs`, como uma atividade e um
temporizador ou uma condição e um temporizador, e recusa outras formas;
consulte [pares de seleção](../features/concurrency.md#selection-pairs):

```python
selected = yield ctx.select({
    "resolver": ctx.schedule_activity("resolve-request", [request_id]),
    "deadline": ctx.start_timer(2),
})

if selected.key == "deadline":
    yield selected.handles["resolver"].cancel()
    return {"status": "timed_out"}

yield selected.handles["deadline"].cancel()
return {"status": "resolved", "value": selected.result()}
```

O `SelectionResult` inclui chave estável do vencedor, índice da entrada, tipo
da operação, identidade durável, resultado tipado e todas as instâncias de
`DurableOperationHandle`. `yield handle.await_result()` aguarda um não vencedor
mais tarde; `yield handle.cancel()` registra uma solicitação explícita sem
valor de retorno. Somente o histórico confirmado `SelectionOperationCancelled`
prova que o cancelamento venceu; o replay avança além de uma solicitação sem
marcação, e `await_result()` ainda retorna uma conclusão confirmada primeiro.
O replay consome o vencedor persistido mesmo se o histórico posterior contiver
outra conclusão primeiro. Entrega externa duplicada e fora de ordem não pode
substituir um vencedor já confirmado.

### Compensação de saga {#saga-compensation}

```python
def forward(saga):
    flight = yield ctx.schedule_activity("trip.reserve-flight", [])
    saga.add_compensation("trip.cancel-flight", [flight])

    hotel = yield ctx.schedule_activity("trip.reserve-hotel", [])
    saga.add_compensation("trip.cancel-hotel", [hotel])

    yield ctx.schedule_activity("trip.charge", [])
    return {"status": "booked"}

return (yield from ctx.saga().run(forward))
```

A saga executa comandos comuns de atividade sequencialmente em ordem inversa
de registro após uma falha. O `cancel_workflow` terminal não retoma o workflow
para executar compensações. O auxiliar para na primeira falha de compensação.
`SagaCompensationFailed` preserva falha inicial, falha da compensação, tipo de
atividade da compensação e ordem determinística de registro como diagnósticos estruturados.

### Workflows filhos {#child-workflows}

```python
from durable_workflow import ChildWorkflowRetryPolicy

result = yield ctx.start_child_workflow(
    "child-workflow-type",
    [{"input": "data"}],
    task_queue="child-queue",
    parent_close_policy="terminate",
    retry_policy=ChildWorkflowRetryPolicy(
        max_attempts=3,
        initial_interval_seconds=2,
        backoff_coefficient=2,
        non_retryable_error_types=["ValidationError"],
    ),
    execution_timeout_seconds=600,
    run_timeout_seconds=120,
)
```

`execution_timeout_seconds` limita a execução lógica do workflow filho entre
novas tentativas e execuções de continuar como novo. `run_timeout_seconds`
limita cada tentativa de execução filha. O backoff é aplicado após falha da
execução filha; comandos de início inválidos são erros de protocolo e não
são repetidos como tentativas do filho.

Passe `workflow_id="order-42-shipment"` para dar ao filho esse ID em vez de um
atribuído pelo Server. O ID tem de 1 a 128 letras ASCII, dígitos ou `._:-`, e
não pode ser `.` nem `..`; qualquer outro valor lança `ValueError`. O Server
precisa anunciar `child_workflow_explicit_id`; caso contrário, o worker falha a
tarefa de workflow com `child_workflow_explicit_id_unavailable` antes de enviar
qualquer coisa. Um ID que já nomeia um workflow no namespace é recusado com
`409 child_workflow_id_unavailable`. O replay recusa um ID alterado com
`child_workflow_id_changed`. Consulte
[Workflows filhos](../features/child-workflows.md#child-options).

### Continuar como novo {#continue-as-new}

Para workflows de longa duração, use continuar como novo para reiniciar o histórico:

```python
from durable_workflow import ContinueAsNew

@workflow.defn(name="polling-workflow")
class PollingWorkflow:
    def run(self, ctx, *args):
        iteration = args[0] if args else 0

        result = yield ctx.schedule_activity("poll_source", [])

        if result.get("done"):
            return result

        # Continue with incremented iteration
        return ContinueAsNew(arguments=[iteration + 1])
```

## Definir atividades {#defining-activities}

Atividades são funções Python assíncronas decoradas com `@activity.defn`.
Diferentemente dos workflows, atividades podem fazer E/S livremente.

```python
from durable_workflow import activity

@activity.defn(name="send_email")
async def send_email(to: str, subject: str, body: str) -> dict:
    # Activities can do I/O: HTTP calls, database queries, etc.
    response = await some_email_client.send(to=to, subject=subject, body=body)
    return {"message_id": response.id, "sent": True}
```

O `name` é a chave de tipo compartilhada entre linguagens. Um workflow PHP
pode agendar uma atividade chamada `"send_email"` e um worker Python a
executará, e vice-versa.

### Contexto da atividade {#activity-context}

Dentro de uma atividade, acesse metadados de execução e heartbeat por `activity.context()`:

```python
@activity.defn(name="long_running_task")
async def long_running_task(items: list) -> dict:
    ctx = activity.context()

    print(f"Attempt #{ctx.info.attempt_number}")
    print(f"Task queue: {ctx.info.task_queue}")

    for i, item in enumerate(items):
        # Check for cancellation
        if ctx.is_cancelled:
            return {"partial": True, "processed": i}

        await process(item)

        # Heartbeat to keep the task alive
        await ctx.heartbeat({"progress": i + 1, "total": len(items)})

    return {"processed": len(items)}
```

#### Identidade da execução lógica de uma atividade {#activity-identity}

Python SDK 2.15.0 e posteriores expõem o campo opcional somente leitura
`activity.context().info.activity_execution_id`. Ele identifica uma execução
lógica de atividade entre tentativas. `info.workflow_id` e `info.run_id`
identificam a instância de workflow e a execução às quais ela pertence.
Use o ID da execução lógica como chave de idempotência do serviço externo.
Os IDs de tarefa e tentativa mudam ao tentar novamente e não devem substituí-lo.

IDs de execução ausentes, inválidos ou em branco continuam sendo `None`,
inclusive em claims antigos. Strings recebidas que não estão em branco
preservam a grafia exata. Se uma operação exigir essa chave, recuse-a antes
do efeito externo quando o ID estiver indisponível. Atividades roteadas por
sessão usam a identidade de seu claim comum. Atividades locais preparadas
usam o ID de execução de seu recibo de admissão validado. Atividades locais
inline não têm ID de execução admitido e expõem `None`, mas preservam os
IDs do workflow e da execução pai. Mocks sem Server não criam identidade
de atividade do Server.

Consulte o exemplo de modo serviço no [guia do SDK sobre o helper de chave de idempotência e a identidade de atividade](https://python.durable-workflow.com/sdk-reference/#activity-execution-identity).
Atribua sufixos de operação estáveis a operações externas diferentes e
garanta que o serviço de destino respeite a chave. Um ID de execução é
metadado público, não prova de um claim ativo nem autorização para um efeito
externo. Mantenha credenciais, fencing da tentativa atual e reconciliação de
resultados. O [recibo de nova tentativa comum com o pacote publicado](https://github.com/durable-workflow/.github/issues/211#issuecomment-6869562527)
vincula Python SDK 2.17.2 ao Server nativo 3.9.2. Ele comprova que os IDs de
execução lógica de atividade, instância de workflow e execução do workflow
permanecem estáveis, enquanto os IDs de tarefa e tentativa são distintos entre
as tentativas 1 e 2. Os comportamentos local e
de sessão mantêm seu escopo definido separadamente. Veja as
[garantias de execução](../constraints/execution-guarantees.md#service-activity-identity)
para o contrato compartilhado de idempotência.

#### Política de tentativas recebida e tentativa original {#activity-retry-metadata}

Requer Python SDK **2.12.0 ou posterior**. `info = activity.context().info`
expõe o `attempt_number` original e um snapshot imutável `retry_info`.
`info.retry_info.policy()` retorna uma nova cópia, incluindo campos desconhecidos.

Uma política ausente e `retry_policy: null` na raiz têm limite desconhecido.
`policy_provided` distingue os casos (`False` e `True`).
Um objeto de política recebido com `max_attempts: null` indica explicitamente
tentativas ilimitadas: `is_unlimited()` retorna `True`, enquanto
`max_attempts()` permanece `None`. Para um limite inteiro positivo,
`max_attempts()` retorna esse limite e `is_last_configured_attempt()` o compara
com a tentativa original. Um limite desconhecido retorna `None` nessa verificação.

A verificação descreve o orçamento recebido. Cancelamentos, prazos, encerramento
do workflow e falhas não repetíveis podem encerrar a execução antes desse limite.
Callbacks remotos comuns e supervisionados recebem o snapshot original.
Callbacks locais inline e preparados não herdam a política remota do pai.

```python
from durable_workflow import activity


@activity.defn(name="inspect_retry_budget")
async def inspect_retry_budget() -> dict:
    retry = activity.context().info.retry_info
    return {
        "attempt": retry.attempt_number,
        "max_attempts": retry.max_attempts(),
        "last_configured_attempt": retry.is_last_configured_attempt(),
    }
```

#### Enviar um sinal ao run original {#signal-originating-run}

`info.workflow_id` e `info.run_id` preservam as identidades originais recebidas
e podem ser `None`. Callbacks locais herdam apenas identidades conhecidas do pai.
O SDK nunca as substitui por um ID de tarefa. Passe um cliente autorizado da
aplicação para este helper; o handle fica vinculado ao run original:

```python
from durable_workflow import Client, activity


async def signal_originating_run(client: Client, business_event_id: str) -> dict:
    info = activity.context().info
    if info.workflow_id is None or info.run_id is None:
        raise RuntimeError("This activity has no known originating workflow run")
    handle = client.get_workflow_handle(info.workflow_id, run_id=info.run_id)
    return await handle.signal(
        "payment_recorded",
        [business_event_id],
        request_id=f"payment-recorded:{business_event_id}",
    )
```

Mantenha `business_event_id` estável entre tentativas e mantenha a chave
inteira dentro de 255 caracteres Unicode. No Server nativo 3.9.2 e posteriores,
uma repetição com a mesma chave e os mesmos argumentos retorna o recibo original
em vez de registrar outro sinal. A mesma chave com argumentos diferentes lança
`SignalFailed` com `reason == "request_id_conflict"`, e nada é registrado.
Servers mais antigos não retêm essas chaves em todos os caminhos de sinal.
Processe eventos de negócio de forma idempotente e reconcilie entregas
incertas. Consulte a
[referência canônica de atividades](https://python.durable-workflow.com/reference/activity/)
e as [chaves de comando de sinais e atualizações](./server-api-reference.md#command-keys).

### Requisições de heartbeat {#activity-heartbeat-requests}

Para atividades remotas, chame `await ctx.heartbeat(...)` durante trabalho de atividade limitado, bem antes de `heartbeat_timeout`. A primeira janela começa na reivindicação pelo runtime, antes de o Python receber a tarefa. Cada heartbeat registrado usa o horário em que o runtime o registra, não quando a resposta chega ao Python. Pausas, latência das requisições e novas tentativas de transporte consomem o orçamento. Siga as [orientações de cadência](../features/heartbeats.md#heartbeat-cadence-and-receipts).

A chamada direta a `Client.heartbeat_activity_task()` usa a `TransportRetryPolicy` configurada. Após essa política, erros de transporte podem se propagar como `httpx.TransportError`, e recusas HTTP se tornam exceções do SDK, como `ServerError`. São novas tentativas HTTP, não outra tentativa de atividade nem mais tempo para o heartbeat. `ActivityContext.heartbeat()` pode lançar `ActivityCancelled` quando o worker manda a atividade parar. Quando a supervisão cooperativa de processos está ativada, falhas de heartbeat ou de verificação de posse podem parar ou abandonar o callback. Não suponha que toda falha volte a um bloco de captura ou que a limpeza sempre seja executada.

Não suprima falhas de heartbeat ou de posse para continuar trabalho externo ou informar sucesso.

#### Retomar após um heartbeat confirmado {#resume-activity-checkpoint}

Quando o worker e o servidor oferecem a versão 1 da retomada por heartbeat, um heartbeat com dados da aplicação pode gravar um checkpoint para a execução lógica da atividade. No início de uma nova tentativa, use `ctx.last_heartbeat_checkpoint()` para ler o snapshot fixo e o horário original de confirmação. Uma tentativa compatível sem dados gravados retorna `None`. Um contexto incompatível informa `ActivityHeartbeatResumeUnavailable`.

Se a confirmação do heartbeat se perder, retome a partir do estado que o servidor gravou. A política de novas tentativas e os prazos continuam valendo. Use chaves de idempotência estáveis e confira o comprovante do provedor antes de repetir uma operação externa. A operação externa tem seu próprio commit. [Novas tentativas de atividades e idempotência](../constraints/execution-guarantees.md#activity-execution-is-at-least-once). [Exemplo de checkpoint do SDK](https://github.com/durable-workflow/sdk-python/blob/2.24.0/examples/checkpointed_batch.py).

Quando uma operação externa exige posse exclusiva, faça o provedor rejeitar tokens de fencing obsoletos.

### Recusas de heartbeat e saída do callback {#heartbeat-refusals-and-callback-exit}

No **Python SDK 2.9.0**, `ctx.heartbeat()` e `ctx.heartbeat_sync()` lançam `ActivityLeaseAuthorityLost` quando uma resposta de heartbeat informa `can_continue=false`. A exceção preserva o motivo original do Server, como `activity_deadline_elapsed`, `attempt_closed` ou `run_closed`. Uma solicitação de cancelamento lança `ActivityCancelled`. Consulte a [qualificação do SDK publicado](https://github.com/durable-workflow/sdk-python/issues/186#issuecomment-6361330674).

O heartbeat que observa a recusa é um ponto de saída cooperativa. Interrompa o trabalho externo e propague a exceção; não a capture para retornar sucesso. Código que nunca envia heartbeats pode continuar executando até retornar. Um heartbeat auxiliar não pode interromper à força uma chamada de biblioteca bloqueada: use prazos finitos de E/S e o mecanismo de cancelamento da própria chamada.

O slot físico da atividade permanece ocupado até a saída do callback/thread. Perder a autoridade da tentativa não libera essa thread para outro trabalho, e o worker não publica um resultado tardio da tentativa encerrada. Aplicar o timeout do runtime e parar o código da aplicação são limites distintos. Consulte os [timeouts de atividade](../features/timeouts.md#activity-timeouts) e a [orientação sobre a thread auxiliar](#heartbeat-helper-thread).

### Erros que não permitem nova tentativa {#non-retryable-errors}

Lance `NonRetryableError` para falhar a atividade sem novas tentativas:

```python
from durable_workflow import NonRetryableError

@activity.defn(name="validate")
async def validate(data: dict) -> dict:
    if "required_field" not in data:
        raise NonRetryableError("Missing required_field")
    return data
```

### Erros de negócio terminais {#terminal-business-errors}

`non_retryable_error_types` compara exatamente o nome curto (`exception_type`) ou o nome qualificado da classe (`exception_class`) da exceção **externa**. Por exemplo, `ValidationError` não corresponde a `SpecificValidationError`, mesmo sendo uma subclasse. Um nome qualificado como `app.errors.ValidationError` precisa corresponder à classe registrada. A política não percorre subclasses nem causas. `raise RuntimeError(...) from NonRetryableError(...)` informa o `RuntimeError` externo e ainda pode ser repetido.

Ao converter uma exceção de negócio conhecida, lance `NonRetryableError` como exceção externa e preserve a causa original do Python com `cause=error`. Isso marca a falha da atividade como não repetível sem depender de uma lista de nomes. Não faz o workflow inteiro falhar automaticamente: ele recebe `ActivityFailed` quando não há mais tentativas, por erro não repetível ou pelo esgotamento do orçamento de retries.

```python
from durable_workflow import ActivityFailed, NonRetryableError, activity, workflow

@activity.defn(name="validate_order")
async def validate_order(order: dict) -> dict:
    try:
        if order.get("amount", 0) <= 0:
            raise ValueError("amount must be positive")
    except ValueError as error:
        raise NonRetryableError("Order validation failed", cause=error) from error
    return order

@workflow.defn(name="place_order")
class PlaceOrderWorkflow:
    def run(self, ctx, order: dict):
        try:
            yield ctx.schedule_activity("validate_order", [order])
        except ActivityFailed as failure:
            if (
                failure.activity_type != "validate_order"
                or failure.exception_type != "NonRetryableError"
                or not failure.non_retryable
            ):
                raise
            return {"order_id": order["id"], "status": "rejected"}
        return {"order_id": order["id"], "status": "accepted"}
```

Com a entrada `{"id": "order-123", "amount": 0}`, a atividade falha uma vez e o workflow conclui normalmente com `status: rejected`. Trate apenas a falha de negócio pretendida; o exemplo relança as demais. Continue com outros passos duráveis se o fluxo exigir. Um `ActivityFailed` não tratado faz o workflow falhar. Preservar uma causa Python não significa que a política examine essa cadeia nem que todos os SDKs exponham um objeto de causa idêntico.

### Causas de falhas de atividade {#activity-failure-causes}

O Python SDK **2.45.0** e posteriores podem informar por que uma atividade falhou com uma cadeia de causas portáveis. Encadeie registros `FailureCause` sob a `ActivityFailure` com `raise ... from`, com a causa imediata primeiro:

```python
from durable_workflow import ActivityFailure, FailureCause

busy = FailureCause(
    "ledger.storage_busy", "Storage busy",
    cause=FailureCause("ledger.connection_reset", "Connection reset"),
)
raise ActivityFailure("ledger.limit_exceeded", "The ledger limit was exceeded") from busy
```

O código de workflow as lê em `ActivityFailed.causes`, uma tupla de valores `ActivityFailureCause` com `failure_type` e `message`:

```python
try:
    yield ctx.schedule_activity("post-ledger", [entry])
except ActivityFailed as error:
    for cause in error.causes:  # immediate cause first
        reasons.append(f"{cause.failure_type}: {cause.message}")
```

O worker só envia causas quando o Server anuncia a capacidade `activity_failure_cause_chain`, o que exige o Server nativo 3.54.0 ou posterior com `DW_ACTIVITY_FAILURE_CAUSES_ENABLED=true`. A lista para no primeiro elo que não é uma `FailureCause` e na primeira causa que não cabe nos limites anunciados. As strings nunca são aparadas nem truncadas. Se o Server recusar a lista, o worker informa a mesma falha mais uma vez sem causas. As causas nunca mudam o tipo informado, o indicador `non_retryable`, os detalhes nem a decisão de nova tentativa, então incluir o tipo de uma causa em `non_retryable_error_types` não tem efeito.

Os workers de workflow registram `activity_failure_cause_chain_reader`. Atualize-os antes de ativar a configuração do Server. Uma execução que guarda causas só é exportada como envelope portável: `client.export_portable_history(workflow_id, run_id)` o solicita e o verifica, e `Replayer.replay()` o reproduz. `export_history()` lança `PortableHistoryExportRequired` para uma execução assim. Veja a ordem de implantação em [Cadeias de causas de falhas de atividade](../failures-and-recovery.md#activity-failure-cause-chains).

### Atividades síncronas e assíncronas {#activity-execution}

Atividades remotas comuns com `def` executam em um pool de threads dedicado,
limitado por `max_concurrent_activity_tasks`. Cada função mantém seu contexto
de atividade. O polling, as tarefas de workflow e os heartbeats do worker podem
avançar enquanto uma função está bloqueada. Atividades com `async def` executam
no loop de eventos e devem usar E/S não bloqueante. Uma chamada bloqueante
dentro de uma função assíncrona também bloqueia esse loop.

Em uma função síncrona, chame
`activity.context().heartbeat_sync(details)` para enviar o progresso pelo loop
de eventos responsável, com as identidades originais da tarefa, da tentativa e
do worker. Funções assíncronas usam
`await activity.context().heartbeat(details)`.

Cancelar uma espera não interrompe uma thread Python que já está executando.
Seu slot físico continua ocupado até a função retornar, e um retorno tardio
não envia resultado após o cancelamento. Se uma função continuar executando
depois de `shutdown_timeout`, o encerramento lança `RuntimeError` e mantém o
registro do worker. Limite os tempos de espera de E/S dos serviços chamados e
use processos de worker isolados para trabalho intensivo de CPU. Consulte a
[referência de execução e encerramento do SDK](https://python.durable-workflow.com/reference/worker/).

### Heartbeats em uma thread auxiliar {#heartbeat-helper-thread}

Para uma chamada longa e bloqueante, capture `ctx = activity.context()` dentro
da atividade síncrona e passe esse contexto à thread auxiliar. Uma nova thread
não herda automaticamente o contexto da atividade. Chame
`ctx.heartbeat_sync(details)` na auxiliar, nunca no loop de eventos do worker.
Veja o [exemplo completo](https://python.durable-workflow.com/reference/activity/#heartbeats-during-one-blocking-call)
na referência do SDK.

Pare a auxiliar e aguarde seu término com `join()` quando a chamada retornar
ou lançar uma exceção. Se um heartbeat lançar `ActivityCancelled` ou
`ActivityLeaseAuthorityLost`, sinalize o cancelamento cooperativo à chamada e
relance a exceção original antes de retornar um resultado. Uma exceção na
auxiliar não interrompe à força uma chamada bloqueada. Defina um prazo finito
e um mecanismo de cancelamento para a chamada e limite os tempos e as
tentativas das requisições de heartbeat. Caso contrário, a auxiliar pode
continuar indicando atividade enquanto o trabalho está travado.

## Worker {#worker}

O `Worker` se registra no servidor, faz poll por tarefas e as despacha para
suas implementações de workflow e atividade.

Para processos independentes de workflow e atividade, siga o
[guia executável de separação de processos](https://python.durable-workflow.com/guides/separate-workers/)
do SDK Python. Ele cobre registros separados, filas compartilhadas ou
distintas, novas tentativas, slots por papel e encerramento gracioso.

```python
from durable_workflow import Client, Worker

async with Client("http://localhost:8080", token="secret") as client:
    worker = Worker(
        client,
        task_queue="default",
        workflows=[GreeterWorkflow, OrderWorkflow],
        activities=[greet, send_email, validate],
        max_concurrent_workflow_tasks=10,
        max_concurrent_activity_tasks=10,
    )

    await worker.run()  # blocks until worker.stop() is called
```

Para testes de fumaça e exemplos de um workflow,
`await worker.run_until(workflow_id="...", timeout=60.0)` registra o mesmo
worker e conduz um workflow a um estado terminal com polling sequencial. Use
`run()` para workers implantados que devam continuar fazendo polling.

| Parâmetro | Padrão | Descrição |
|-----------|---------|-------------|
| `task_queue` | obrigatório | Fila de tarefas a consultar |
| `workflows` | `()` | Classes de workflow a registrar |
| `activities` | `()` | Funções de atividade a registrar |
| `worker_id` | gerado automaticamente | Identificador único do worker. Pertence a um único processo em execução: nunca o compartilhe entre workers ativos |
| `poll_timeout` | `35.0` | Timeout de long poll em segundos |
| `max_concurrent_workflow_tasks` | `10` | Máximo de tarefas paralelas de workflow |
| `max_concurrent_activity_tasks` | `10` | Máximo de tarefas paralelas de atividade |
| `shutdown_timeout` | `30.0` | Segundos para drenar tarefas em andamento na parada |
| `metrics` | registrador do cliente | Registrador opcional de métricas para contadores/histogramas de polls e tarefas |
| `interceptors` | `()` | Wrappers ordenados de tarefas para instrumentação, tracing e hooks de política |

Os dois valores `max_concurrent_*` são anunciados no registro e aparecem nos
diagnósticos de admissão da fila. Trate-os como capacidade local do worker.
Use limites de [admissão de filas de tarefas](/docs/polyglot/task-queue-admission)
no servidor quando um namespace, fila ou grupo de orçamento downstream
precisar de um orçamento compartilhado rígido entre vários workers.

### Referência da API do worker {#worker-api-reference}

| Método | Retorno | Quando usar |
| --- | --- | --- |
| `await worker.run()` | `None` | Processo de longa duração supervisionado por systemd, Docker, Kubernetes ou shell local de desenvolvimento. Registra uma vez e consulta tarefas de workflow, atividade e consulta até parar ou ser cancelado. |
| `await worker.run_until(workflow_id=..., timeout=60.0, poll_interval=0.5)` | `WorkflowExecution` | Testes de fumaça e exemplos que iniciam um workflow e querem que o mesmo processo o conduza até um estado terminal. |
| `await worker.stop()` | `None` | Encerramento cooperativo. Para novos polls e drena tarefas em andamento até `shutdown_timeout`. |

`run()` valida a compatibilidade do servidor antes de fazer polling. O worker
exige que `control_plane.version`, `control_plane.request_contract`,
`worker_protocol.version` e `auth_composition_contract` publicados correspondam
às versões de contrato suportadas pelo SDK. Manifesto ausente ou incompatível
lança `RuntimeError` no registro, para que supervisores falhem rapidamente em
vez de executar um worker incapaz de concluir tarefas com segurança.

`run_until()` usa o mesmo caminho de registro e despacho de `run()`, mas faz
poll sequencialmente e retorna o `WorkflowExecution` final do workflow
nomeado. Lança `TimeoutError` se o workflow ainda não for terminal após o timeout.

Durante a execução de tarefas:

- tipos desconhecidos de workflow ou atividade são reportados ao servidor como
  falhas de tarefa, não ocultados em logs locais
- `NonRetryableError` marca falhas de atividade como não retentáveis
- `ActivityCancelled` se propaga como resultado de cancelamento
- exceções não tratadas de atividade são reportadas como falhas retentáveis,
  a menos que a política de novas tentativas ou prazo do servidor determine o contrário
- exceções de handlers de consulta são reportadas como `QueryFailed`

### Interceptadores de worker {#worker-interceptors}

Passe `interceptors=[...]` quando a execução precisar de tracing, métricas,
logs de auditoria ou verificações locais de política em torno das tarefas.
Interceptadores executam na ordem fornecida; o primeiro é o wrapper externo
e deve chamar `next` para continuar a cadeia.

```python
from durable_workflow import (
    ActivityInterceptorContext,
    PassthroughWorkerInterceptor,
)

class AuditInterceptor(PassthroughWorkerInterceptor):
    async def execute_activity(self, context: ActivityInterceptorContext, next):
        print("activity started", context.activity_type, context.worker_id)
        return await next(context)

worker = Worker(
    client,
    task_queue="orders",
    workflows=[OrderWorkflow],
    activities=[charge_card],
    interceptors=[AuditInterceptor()],
)
```

| Hook | Campos de contexto | Retorno de `next` |
| --- | --- | --- |
| `execute_workflow_task(context, next)` | `worker_id`, `task_queue`, `task` | comandos de workflow ou `None` |
| `execute_activity(context, next)` | `worker_id`, `task_queue`, `task`, `activity_type`, `args` | resultado decodificado da atividade |
| `execute_query_task(context, next)` | `worker_id`, `task_queue`, `task` | string do resultado codificado da consulta |

Use `PassthroughWorkerInterceptor` como classe base se precisar de um único
hook. Implemente `WorkerInterceptor` diretamente quando quiser que os
verificadores de tipo exijam todos os hooks.

### Sessões de worker {#worker-sessions}

Use `WorkerSessionOptions` quando atividades remotas sequenciais precisarem de um recurso local do mesmo worker. Este exemplo foi verificado com Python SDK **2.9.0** e Server **2.11.0**; consulte os [requisitos de versão da afinidade portátil](./portable-worker-affinity.md). Use um `job_id` único por execução do workflow para que uma nova execução não reutilize o identificador de uma sessão terminal.

O cache abaixo é descartável. Cada atividade pode reconstruí-lo a partir da entrada de negócio durável, de modo que o novo titular não dependa da memória do processo anterior:

```python
from durable_workflow import ActivityFailed, WorkerSessionOptions, activity, workflow

# Disposable process-local state. Rebuild it from durable business input.
documents = {}

def ensure_document(job_id):
    rebuilt = job_id not in documents
    if rebuilt:
        documents[job_id] = {"text": "document:" + job_id}
    return documents[job_id], rebuilt

@activity.defn(name="prepare_document")
async def prepare_document(job_id):
    document, rebuilt = ensure_document(job_id)
    return {"holder": activity.context().info.worker_id, "rebuilt": rebuilt}

@activity.defn(name="inspect_document")
async def inspect_document(job_id):
    document, rebuilt = ensure_document(job_id)
    return {"holder": activity.context().info.worker_id,
            "rebuilt": rebuilt, "text": document["text"]}

@workflow.defn(name="inspect_document_workflow")
class InspectDocumentWorkflow:
    def run(self, ctx, job_id):
        session = WorkerSessionOptions(
            session_id="documents:" + job_id,
            requirements=("fs:documents",),
            lease_seconds=5,
            ttl_seconds=60,
            max_concurrent_activities=1,
            allow_reacquire_after_failure=True,
        )
        options = dict(worker_session=session,
                       start_to_close_timeout=5,
                       schedule_to_start_timeout=12,
                       schedule_to_close_timeout=20,
                       retry_policy={"max_attempts": 1})
        try:
            prepared = yield ctx.schedule_activity("prepare_document", [job_id], **options)
            inspected = yield ctx.schedule_activity("inspect_document", [job_id], **options)
        except ActivityFailed as error:
            if error.activity_type not in {"prepare_document", "inspect_document"}:
                raise
            return {"status": "resource_unavailable", "job_id": job_id}
        return {"status": "inspected", "prepared": prepared, "inspected": inspected}
```

Registre as duas atividades e declare a capacidade exigida no worker:

```python
from durable_workflow import Worker

worker = Worker(
    client,
    task_queue="documents",
    workflows=[InspectDocumentWorkflow],
    activities=[prepare_document, inspect_document],
    capabilities=["fs:documents"],
)
await worker.run()
```

Inicie `inspect_document_workflow` na fila de tarefas `documents` com `[job_id]` como entrada. A primeira atividade adquire a sessão de forma tardia; a segunda usa o mesmo titular enquanto o lease estiver válido. `max_concurrent_activities=1` limita as atividades simultâneas nessa sessão. O roteamento de fila e as verificações de capacidade continuam valendo. Estes leases/timeouts curtos demonstram comportamento limitado; dimensione-os para o trabalho real e envie heartbeats bem antes da expiração.

Após a perda do titular ou a expiração do lease, `allow_reacquire_after_failure=True` permite que outro worker apto readquira a sessão. Ele precisa reconstruir o recurso local. Resultados de atividade já confirmados são reproduzidos, mas efeitos não confirmados podem se repetir: use identificadores duráveis e operações externas idempotentes. Uma sessão não migra memória, arquivos ou handles abertos.

O fechamento explícito e a expiração do TTL absoluto são terminais para esse identificador de sessão. Uma atividade posterior não pode reabri-lo e pode continuar sem admissão até que o timeout configurado seja aplicado. O Server nativo aplica os timeouts de atividade em seu próprio loop de manutenção, que a imagem publicada habilita. No PHP Server 2.x, execute a função de agendamento/manutenção da [receita de implantação PHP](https://github.com/durable-workflow/server/blob/2.11.8/docker-compose.published.yml); um processo PHP somente de API não basta para aplicar timeouts. O workflow trata a falha definitiva de atividade com `ActivityFailed` e retorna `resource_unavailable`; a aplicação pode então escolher uma sessão nova e reconstruir a partir da entrada de negócio. O exemplo não promete uma exceção imediata de sessão fechada nem reabre automaticamente uma sessão terminal.

Para operações explícitas do ciclo de vida do titular, use `worker.worker_session(options)` e os métodos `create()`, `renew()` e `close(reason)`. O encerramento normal do worker fecha as sessões que ele mantém. Consulte o [contrato de ciclo de vida compartilhado](../features/worker-sessions.md#lifecycle).

## Logging {#logging}

O SDK usa o módulo padrão `logging` do Python com nomes estruturados de logger:

| Nome do logger | O que registra |
|-------------|--------------|
| `durable_workflow.worker` | Registro de workers, polls de tarefas, conclusão de tarefas, erros |
| `durable_workflow.workflow.replay` | Eventos de replay de workflow (silencioso durante replay) |

### Configurar logging {#configuring-logging}

Defina o nível de logging no ponto de entrada da aplicação:

```python
import logging

# Show INFO-level worker events (registration, task completion)
logging.basicConfig(level=logging.INFO)

# Or configure specific loggers
logging.getLogger("durable_workflow.worker").setLevel(logging.DEBUG)
logging.getLogger("durable_workflow.workflow.replay").setLevel(logging.INFO)
```

### Níveis de log {#log-levels}

- **INFO**: registro de workers, início/conclusão de tarefas, conclusão de workflow
- **DEBUG**: payloads detalhados de tarefas (truncados), ciclos de poll
- **WARNING**: erros retentáveis (chamadas de API com falha, tipos de workflow desconhecidos)
- **ERROR**: falhas não retentáveis, falhas de replay

### Logging ciente de replay {#replay-aware-logging}

Dentro de workflows, use `ctx.logger` para logging ciente de replay:

```python
@workflow.defn(name="order_processor")
class OrderProcessor:
    def run(self, ctx, order_id: str):
        ctx.logger.info("Processing order %s", order_id)  # Only logs during execution, not replay
        result = yield ctx.schedule_activity("process_order", [order_id])
        ctx.logger.info("Order processed: %s", result)
        return result
```

Instruções de log ficam **silenciosas durante o replay** para evitar excesso
de logs duplicados quando workflows se recuperam ou continuam a execução.

### Logging estruturado {#structured-logging}

Para logs estruturados em JSON, configure o logger raiz da aplicação com um formatador JSON:

```python
import logging
import json

class JSONFormatter(logging.Formatter):
    def format(self, record):
        return json.dumps({
            "timestamp": self.formatTime(record),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        })

handler = logging.StreamHandler()
handler.setFormatter(JSONFormatter())
logging.getLogger("durable_workflow").addHandler(handler)
logging.getLogger("durable_workflow").setLevel(logging.INFO)
```

## Métricas {#metrics}

`Client(metrics=...)` e `Worker(metrics=...)` aceitam qualquer registrador com dois métodos:

```python
def increment(name: str, value: float = 1.0, tags: dict[str, str] | None = None) -> None: ...
def record(name: str, value: float, tags: dict[str, str] | None = None) -> None: ...
```

O registrador padrão não faz nada, portanto a coleta não exige configuração.
Use `InMemoryMetrics` para testes ou loops personalizados de exportação:

```python
from durable_workflow import Client, InMemoryMetrics, Worker

metrics = InMemoryMetrics()

async with Client("http://localhost:8080", token="secret", metrics=metrics) as client:
    worker = Worker(client, task_queue="default", workflows=[GreeterWorkflow], activities=[greet])
```

Para Prometheus, instale o extra opcional e passe `PrometheusMetrics`:

```bash
pip install 'durable-workflow[prometheus]'
```

```python
from durable_workflow import Client, PrometheusMetrics

metrics = PrometheusMetrics()
client = Client("http://localhost:8080", token="secret", metrics=metrics)
```

O SDK registra:

| Métrica | Tipo | Tags |
|--------|------|------|
| `durable_workflow_client_requests` | Contador | `method`, `route`, `plane`, `status_code`, `outcome` |
| `durable_workflow_client_request_duration_seconds` | Histograma | `method`, `route`, `plane`, `status_code`, `outcome` |
| `durable_workflow_worker_polls` | Contador | `task_kind`, `task_queue`, `outcome` |
| `durable_workflow_worker_poll_duration_seconds` | Histograma | `task_kind`, `task_queue`, `outcome` |
| `durable_workflow_worker_tasks` | Contador | `task_kind`, `task_queue`, `outcome` |
| `durable_workflow_worker_task_duration_seconds` | Histograma | `task_kind`, `task_queue`, `outcome` |

O histograma separado `durable_workflow_worker_task_schedule_to_start_seconds` não está no pacote estável selecionado. Seu [hook de código do SDK](https://github.com/durable-workflow/sdk-python/pull/264) foi integrado, mas não publicado. A publicação do Server e a aceitação instalada/exportada seguem pendentes em [#188](https://github.com/durable-workflow/sdk-python/issues/188). As seis métricas acima não fornecem essa medida. Use por enquanto os [sinais de idade da fila no guia de operação](/docs/operator-operating-envelope#worker-and-sdk-telemetry).

## Agendamentos {#schedules-1}

Crie e gerencie workflows agendados pelo cliente:

```python
from durable_workflow import ScheduleSpec, ScheduleAction

# Create a schedule
handle = await client.create_schedule(
    schedule_id="hourly-report",
    spec=ScheduleSpec(cron_expressions=["0 * * * *"]),
    action=ScheduleAction(
        workflow_type="generate-report",
        task_queue="default",
        input=[{"format": "pdf"}],
    ),
    overlap_policy="skip",
    jitter_seconds=30,
)

# List all schedules
schedule_list = await client.list_schedules()

# Describe a schedule
desc = await handle.describe()
print(f"Next fire: {desc.next_fire_at}")
print(f"Total fires: {desc.fires_count}")

# Pause and resume
await handle.pause(note="maintenance window")
await handle.resume(note="maintenance complete")

# Trigger immediately
result = await handle.trigger()

# Backfill missed runs
backfill = await handle.backfill(
    start_time="2024-01-01T00:00:00Z",
    end_time="2024-01-02T00:00:00Z",
)

# Update the schedule
await handle.update(
    spec=ScheduleSpec(cron_expressions=["*/30 * * * *"]),
    note="Changed to every 30 minutes",
)

# Read the audit history stream (paused/resumed/triggered/updated events)
page = await handle.history(limit=100)
for event in page.events:
    print(event.sequence, event.event_type, event.recorded_at)
while page.has_more and page.next_cursor is not None:
    page = await handle.history(limit=100, after_sequence=page.next_cursor)
    for event in page.events:
        print(event.sequence, event.event_type, event.recorded_at)

# Or iterate every event without managing cursors
async for event in handle.iter_history():
    print(event.sequence, event.event_type)

# Delete the schedule (history survives the delete for audit)
await handle.delete()
```

## Cliente síncrono {#synchronous-client}

Para scripts, notebooks e contextos não assíncronos, use o wrapper síncrono:

<!-- docs-example id="python.sync-client" -->
```python
import uuid

from durable_workflow.sync import Client as SyncClient

client = SyncClient("http://localhost:8080", token="secret")
workflow_id = f"sync-greeting-{uuid.uuid4().hex}"

handle = client.start_workflow(
    workflow_type="greeter",
    task_queue="default",
    workflow_id=workflow_id,
    input=["world"],
)

execution = client.describe_workflow(workflow_id)
print(execution.status)
```

O cliente síncrono espelha a API assíncrona, mas envolve cada chamada com `asyncio.run`.

## Tratamento de erros {#error-handling}

O SDK mapeia códigos de erro do servidor para exceções Python tipadas:

| Exceção | Quando |
|-----------|------|
| `WorkflowNotFound` | O ID de workflow não existe |
| `WorkflowAlreadyStarted` | ID de workflow duplicado com política conflitante |
| `WorkflowFailed` | A execução do workflow falhou |
| `WorkflowCancelled` | O workflow foi cancelado (herda de `BaseException`, não de `Exception`) |
| `WorkflowTerminated` | O workflow foi terminado |
| `ActivityCancelled` | A atividade foi cancelada durante a execução (herda de `BaseException`, não de `Exception`) |
| `ChildWorkflowFailed` | Um workflow filho falhou |
| `QueryFailed` | O handler de consulta retornou um erro |
| `UpdateRejected` | A atualização foi rejeitada pelo workflow |
| `ScheduleNotFound` | O ID de agendamento não existe |
| `ScheduleAlreadyExists` | ID de agendamento duplicado |
| `NamespaceNotFound` | O namespace não existe |
| `InvalidArgument` | Parâmetros de requisição inválidos |
| `Unauthorized` | Falha na autenticação |
| `ServerError` | O servidor retornou um erro inesperado |

<!-- docs-example id="python.duplicate-start-recovery" -->
```python
from durable_workflow import WorkflowNotFound, WorkflowAlreadyStarted

try:
    handle = await client.start_workflow(
        workflow_type="greeter",
        task_queue="default",
        workflow_id="existing-id",
        input=["world"],
    )
except WorkflowAlreadyStarted:
    handle = client.get_workflow_handle("existing-id")
except WorkflowNotFound:
    print("Workflow type not registered on any worker")
```

### Cancelamento intencionalmente não é capturado por `except Exception` {#cancellation-is-intentionally-uncatchable-by-except-exception}

`WorkflowCancelled` e `ActivityCancelled` herdam de `BaseException`, não de
`Exception`. Um bloco genérico `except Exception:` no corpo de uma atividade,
ou em código aguardando `client.get_result()`, **não** as captura. Isso é
deliberado: cancelamento é um resultado do plano de controle, e engoli-lo
silenciosamente em uma captura geral permitiria a uma atividade informar
sucesso depois de o workflow pedir que parasse.

Se uma atividade precisar de limpeza local ao ser cancelada, capture a classe
pelo nome e lance novamente. Isso não retoma o workflow fechado para compensação:

```python
from durable_workflow import ActivityCancelled, activity

@activity.defn(name="long_task")
async def long_task(items: list) -> dict:
    ctx = activity.context()
    try:
        for i, item in enumerate(items):
            await process(item)
            await ctx.heartbeat({"progress": i + 1})
        return {"done": True}
    except ActivityCancelled:
        await cleanup_partial_state()
        raise
```

Isso segue o precedente da biblioteca padrão com `asyncio.CancelledError` e `KeyboardInterrupt`.

## Testes {#testing}

Autores devem poder testar código de workflow sem servidor ou worker em
execução. O módulo `durable_workflow.testing` fornece duas entradas:

- `WorkflowEnvironment` conduz um workflow até a conclusão em um único processo
  Python com mocks de atividades registrados pelo usuário.
- `replay_history` e `replay_history_file` reproduzem um histórico de produção
  capturado com o código atual e lançam erro em qualquer não determinismo.

Ambas reutilizam o mesmo mecanismo `durable_workflow.workflow.replay` usado
pelo worker em runtime, de modo que um workflow aprovado no ambiente de testes
se comporta da mesma forma em um worker real.

### WorkflowEnvironment {#workflowenvironment}

`WorkflowEnvironment` despacha comandos produzidos por yield para mocks
registrados e dispara automaticamente temporizadores, efeitos colaterais e
upserts de atributos de busca. Testes não precisam de relógio real, Redis ou servidor.

```python
from durable_workflow import workflow
from durable_workflow.testing import WorkflowEnvironment

@workflow.defn(name="greeter")
class Greeter:
    def run(self, ctx, name: str):
        greeting = yield ctx.schedule_activity("greet", [name])
        return greeting


def test_greeter_returns_activity_result() -> None:
    env = WorkflowEnvironment()
    env.register_activity_result("greet", "hello, world")

    result = env.execute_workflow(Greeter, "world")

    assert result == "hello, world"
```

| Método | Finalidade |
| --- | --- |
| `register_activity_result(name, result)` | Retorna `result` em toda chamada à atividade `name`. Use quando os argumentos não importam ao teste. |
| `register_activity(name, fn)` | Chama `fn(*arguments)` em cada invocação agendada de `name`. Use quando o mock deve variar por argumentos ou capturar invocações. |
| `register_child_workflow_result(workflow_type, result)` | Retorna `result` quando o workflow inicia um filho do tipo `workflow_type`. |
| `signal(name, args=None, run=None)` | Enfileira um sinal para entrega antes da próxima iteração de replay. Injeta um evento `SignalReceived` e o despacha ao handler `@workflow.signal`. Passe `run=N` para selecionar o elo `N` de uma cadeia de continuar como novo. |
| `register_workflow(workflow_cls)` | Permite resolver outra classe de workflow por nome. Necessário quando uma cadeia chama `continue_as_new(workflow_type=...)` com tipo diferente do inicial. |
| `execute_workflow(workflow_cls, *args, run_id="test-run")` | Conduz o workflow ao estado terminal e retorna seu resultado. Segue elos `continue_as_new` até a execução final e retorna seu resultado. Lança `WorkflowFailed` se o workflow termina no estado de falha. |
| `runs` / `run_count` | Após `execute_workflow`, expõem um `WorkflowRunRecord` por elo da cadeia (entrada, tipo de workflow, eventos de histórico e comando terminal) para validar toda a cadeia. |

O ambiente falha explicitamente em fixtures ausentes:

- agendar uma atividade sem mock registrado lança `KeyError`
- iniciar um workflow filho sem mock registrado lança `KeyError`
- um workflow que não chega a um estado terminal no limite de iterações
  (padrão `1000`) lança `RuntimeError`

Passe `iteration_limit=...` a `WorkflowEnvironment(...)` para ajustar o teto
de workflows que legitimamente iteram mais que o padrão.

#### Mocks de atividade com callable {#callable-activity-mocks}

Use `register_activity` quando o mock precisar responder com base nos argumentos
ou registrar chamadas:

```python
def test_callable_mock_captures_arguments() -> None:
    captured: list[str] = []

    def record_greet(name: str) -> str:
        captured.append(name)
        return f"greeted:{name}"

    env = WorkflowEnvironment()
    env.register_activity("greet", record_greet)

    assert env.execute_workflow(Greeter, "alice") == "greeted:alice"
    assert captured == ["alice"]
```

#### Sinais {#signals}

Sinais enfileirados com `env.signal(...)` são drenados antes da próxima
iteração de replay. O payload é envolvido no mesmo envelope `{codec, blob}`
visto pelo worker em runtime e despachado ao handler `@workflow.signal` registrado:

```python
@workflow.defn(name="approval")
class Approval:
    def __init__(self) -> None:
        self.approved_by: str | None = None

    @workflow.signal("approve")
    def on_approve(self, by: str) -> None:
        self.approved_by = by

    def run(self, ctx):
        yield ctx.schedule_activity("wait", [])
        return {"approved_by": self.approved_by}


def test_signal_is_delivered_before_run_returns() -> None:
    env = WorkflowEnvironment()
    env.register_activity_result("wait", None)
    env.signal("approve", ["alice"])

    result = env.execute_workflow(Approval)

    assert result == {"approved_by": "alice"}
```

#### Temporizadores, efeitos colaterais e atributos de busca {#timers-side-effects-and-search-attributes}

O ambiente dispara automaticamente o evento correspondente de histórico para
cada um destes comandos, para que workflows não bloqueiem no relógio real nos testes:

- `ctx.sleep(seconds)` → `TimerFired`
- `ctx.side_effect(...)` → `SideEffectRecorded`
- `ctx.upsert_search_attributes(...)` → `SearchAttributesUpserted`
- marcadores `workflow.version(...)` → `VersionMarkerRecorded`

#### Cadeias de continuar como novo {#continue-as-new-chains}

Quando um workflow retorna `ctx.continue_as_new(...)`, o ambiente acrescenta
um evento `WorkflowContinuedAsNew` à execução que termina, reinicia o histórico
e inicia uma nova execução com os argumentos do comando. O retorno de
`execute_workflow` é o resultado terminal do último elo.

```python
@workflow.defn(name="countdown")
class Countdown:
    def run(self, ctx, counter: int):
        yield ctx.schedule_activity("emit", [counter])
        if counter > 0:
            return ctx.continue_as_new(counter - 1)
        return {"final_counter": counter}


def test_chain_returns_final_run_result() -> None:
    env = WorkflowEnvironment()
    env.register_activity_result("emit", None)

    result = env.execute_workflow(Countdown, 3)

    assert result == {"final_counter": 0}
    assert env.run_count == 4
    assert [r.input for r in env.runs] == [[3], [2], [1], [0]]
```

Quando a cadeia troca tipos de workflow, registre primeiro a classe seguinte:

```python
@workflow.defn(name="stage-one")
class StageOne:
    def run(self, ctx):
        yield ctx.schedule_activity("stage_one", [])
        return ctx.continue_as_new(workflow_type="stage-two")


@workflow.defn(name="stage-two")
class StageTwo:
    def run(self, ctx):
        return (yield ctx.schedule_activity("stage_two", []))


def test_chain_can_switch_workflow_type() -> None:
    env = WorkflowEnvironment()
    env.register_workflow(StageTwo)
    env.register_activity_result("stage_one", None)
    env.register_activity_result("stage_two", "done")

    assert env.execute_workflow(StageOne) == "done"
    assert [r.workflow_type for r in env.runs] == ["stage-one", "stage-two"]
```

Direcione um sinal a um elo específico com `run=N`:

```python
env.signal("approve", ["alice"], run=2)  # delivered to the second run
```

O comprimento da cadeia é limitado por `continue_as_new_limit` (padrão `50`).
Excedê-lo lança `RuntimeError`, para que testes detectem continuações fora de
controle em vez de executar indefinidamente; ajuste com
`WorkflowEnvironment(continue_as_new_limit=...)` quando uma cadeia for
legitimamente maior.

#### Asserções de falha {#failure-assertions}

Workflows que lançam uma exceção Python aparecem como `WorkflowFailed`:

```python
import pytest
from durable_workflow.errors import WorkflowFailed

@workflow.defn(name="failing")
class Failing:
    def run(self, ctx):
        yield ctx.schedule_activity("step", [])
        raise RuntimeError("boom")


def test_workflow_failure_surfaces_as_workflow_failed() -> None:
    env = WorkflowEnvironment()
    env.register_activity_result("step", None)

    with pytest.raises(WorkflowFailed) as exc_info:
        env.execute_workflow(Failing)

    assert "boom" in str(exc_info.value)
```

### Testes de replay com histórico de produção {#replay-testing-against-production-history}

Use `replay_history` para testar regressões de uma mudança com histórico real
capturado do servidor. O replayer executa o código atual contra a sequência
registrada e lança erro se produzir comando diferente do registrado, a
definição de um bug de não determinismo.

```python
from durable_workflow import Client
from durable_workflow.testing import replay_history

async with Client("http://localhost:8080") as client:
    history = await client.get_history("order-42", run_id="...")

replay_history(OrderWorkflow, history["events"], start_input=["order-42"])
```

Um workflow que concluiu antes deve continuar concluindo com o mesmo histórico.
Se o código divergir da sequência registrada (chamadas reordenadas de
atividades, ramos removidos ou tipos alterados), `replay_history` lança erro
para detectar a regressão na CI em vez de produção.

`replay_history_file` é um wrapper que lê um arquivo JSON em dois formatos:
lista de eventos no topo ou dict com chave `events` correspondente à resposta
de `get_history`:

```python
from durable_workflow.testing import replay_history_file

replay_history_file(
    OrderWorkflow,
    "tests/histories/order-42.json",
    start_input=["order-42"],
)
```

Ambas as funções aceitam uma indicação opcional de validação `payload_codec`.
Deixe-a sem valor para usar a tag registrada no histórico. Uma tag explícita
ou registrada deve ser `avro`; payloads duráveis `json`, desconhecidos ou sem
tag falham antes de decodificar.

#### Replayer baseado em classe {#class-based-replayer}

Quando uma passagem de teste reproduzir históricos de vários tipos ou quando
o evento capturado `WorkflowStarted` deva decidir qual workflow reproduzir,
use a classe `Replayer`. Registre previamente todas as classes e chame
`replay(...)` uma vez por histórico capturado:

```python
from durable_workflow import Replayer, ReplayOutcome

replayer = Replayer(workflows=[OrderWorkflow, RefundWorkflow])

# Explicit type and input — equivalent to replay_history(OrderWorkflow, ...).
outcome: ReplayOutcome = replayer.replay(
    history["events"],
    start_input=["order-42"],
    workflow_type="order",
)

# Type and start input inferred from a WorkflowStarted event in the history.
outcome = replayer.replay(history)  # history may be an events list or a
                                    # dict with an "events" key

for command in outcome.commands:
    # Inspect commands the replayed workflow would have emitted next.
    ...
```

`Replayer(workflows=[...])` rejeita conjunto vazio ou registro duplicado com
`ValueError`. `replay(...)` lança `ValueError` quando o histórico pede tipo
não registrado ou quando há vários workflows registrados, o chamador não
fornece `workflow_type` e o histórico não contém `WorkflowStarted`.

`ReplayOutcome.commands` é a mesma lista retornada pelos auxiliares funcionais
`replay_history`; a entrada baseada em classe existe para uma suíte compartilhar
um registro entre muitos históricos.

### Referência do ambiente de testes {#test-harness-reference}

| Símbolo | Finalidade |
| --- | --- |
| `durable_workflow.testing.WorkflowEnvironment` | Ambiente de testes no processo. Conduz um workflow à conclusão com mocks registrados de atividades e workflows filhos. |
| `durable_workflow.testing.replay_history(workflow_cls, events, start_input=None, *, run_id="", payload_codec=None)` | Reproduz uma sequência de histórico com o código atual. Lança erro em não determinismo. |
| `durable_workflow.testing.replay_history_file(workflow_cls, path, start_input=None, *, run_id="", payload_codec=None)` | Carrega histórico JSON do disco e o reproduz. Aceita lista no topo ou dict com chave `events`. |
| `durable_workflow.Replayer(*, workflows=[...])` | Replayer baseado em classe. Registre classes e chame `replay(history, start_input=None, *, workflow_type=None, workflow_id=None, run_id="", payload_codec=None)` por histórico. Infere `workflow_type` e `start_input` de `WorkflowStarted` quando presente. |
| `durable_workflow.ReplayOutcome` | Dataclass retornada por `Replayer.replay`. Contém `commands: list[Command]`, os comandos que o workflow reproduzido emitiria em seguida. |
| `durable_workflow.errors.WorkflowFailed` | Lançada por `execute_workflow` quando o workflow termina em falha. |
| `durable_workflow.errors.WorkflowCancelled` | Estado terminal quando o workflow foi cancelado. Herda de `BaseException`. |
| `durable_workflow.errors.WorkflowTerminated` | Estado terminal quando o workflow foi terminado pelo servidor. Herda de `BaseException`. |

## Codec de payload {#payload-codec}

<div
  data-public-payload-codec-contract="avro-only"
  data-payload-codec="avro"
  data-authority-manifest="https://durable-workflow.github.io/sdk-neutrality-contract.json"
  data-legacy-v1-import-drain="none">
  Todo payload que cruza o limite do protocolo de workers tem uma tag de codec.
  O Durable Workflow tem um único codec público de payload: <code data-payload-codec-field="codec">avro</code>.
  O SDK Python rejeita payloads duráveis com tag JSON, desconhecidos e sem tag
  em vez de selecionar outro decodificador. Veja o <a href="/docs/polyglot/avro-value-protocol/">protocolo Avro Value</a>.
</div>

### O suporte a Avro é integrado {#avro-support-is-built-in}

O artefato fixado do SDK 2.0 inclui `fastavro` como dependência de runtime,
portanto toda interface de saída (`start_workflow`, `signal_workflow`,
`query_workflow`, `update_workflow`, codificação de resultado de atividade,
ações de agendamento) emite payloads com tag Avro pelo caminho otimizado de
produção. Não há extra opcional de codec a instalar.

### Limites de decodificação {#avro-decode-limits}

A partir da 2.52.0, o SDK decodifica todo payload Avro binário, incluindo
resultados do cliente, argumentos de tarefas do worker, replay de histórico e
payloads protegidos e externos, dentro dos limites que todos os SDKs do
Durable Workflow compartilham. Um payload que declara mais de 1.048.576 valores
(o valor de nível superior, cada item de array e cada chave e valor de mapa
contam uma vez cada), ou um bloco de array ou de mapa com mais itens do que os
bytes restantes, lança `AvroDecodeLimitExceeded`, um `ValueError` cujo
`codec_error` é `avro_value_limit_exceeded` ou
`avro_block_count_exceeds_input`. Arrays e mapas aninhados em mais de 1.024
níveis são recusados como `invalid_payload_framing`. Altere os limites para o
processo com `serializer.set_avro_decode_limits(AvroDecodeLimits(...))`, ou
para um bloco de código com `serializer.avro_decode_limits(...)`. `max_depth`
só pode ser reduzido, e limites menores também recusam valores já registrados
em históricos de workflow.

### Valores tipados fixos {#fixed-typed-values}

O SDK seleciona explicitamente variantes nomeadas no schema compartilhado
`durable_workflow.protocol.Value`. Não codifica o valor em JSON dentro de
Avro. Assim, inteiros e doubles, strings e bytes, booleanos e inteiros e
listas e mapas permanecem distintos entre SDKs. A transmissão usa frames de
objeto único Avro e o fingerprint do schema; fingerprints desconhecidos
falham com `unsupported_payload_schema`.

Toda interface de cliente e worker funciona de ponta a ponta com o padrão Avro:

- **Inícios, sinais, consultas e atualizações do cliente**: `start_workflow`,
  `signal_workflow`, `query_workflow` e `update_workflow` emitem payloads
  `payload_codec = "avro"` pelo schema Value fixo. Um cliente Python pode
  conduzir workflows que PHP e outros SDKs poliglotas reproduzirão e vice-versa.
- **Worker de atividade**: argumentos com tag Avro decodificam transparentemente.
  O worker codifica resultados em Avro para que PHP, Python e futuros SDKs
  compartilhem um limite de payload.
- **Falhas de atividade**: `fail_activity_task(..., details=...)` envia
  `failure.details` como envelope `{codec, blob}`. O servidor registra o blob
  e `details_payload_codec`, mantendo dados de diagnóstico Python independentes
  de linguagem em exportações e visualizações de observabilidade.
- **Replay de histórico do worker de workflow**: entradas iniciais e eventos
  de resultado de atividade com tag Avro são decodificados no replay,
  permitindo que um workflow Python participe de uma execução codificada em Avro.
- **Tarefas de consulta de workflow**: consultas roteadas pelo servidor contêm
  argumentos de workflow, argumentos de consulta e histórico de replay com tag
  Avro. O worker retorna o resultado da consulta como envelope Avro.

### Executar um worker de atividade Python em uma execução v2 {#running-a-python-activity-worker-against-a-v2-run}

Nenhuma configuração de codec é necessária. O SDK valida `payload_codec` antes
de decodificar cada reserva, aceita somente `avro`, executa a atividade e
retorna um resultado com tag Avro. Qualquer outra tag é rejeitada com
`unsupported_payload_codec`; o worker nunca inspeciona o conteúdo para adivinhar o formato.

### Tipos preservados na ida e volta entre Python e PHP {#types-that-round-trip-cleanly-across-python-and-php}

| Tipo Python | Variante Avro Value | Tipo PHP |
|-------------|------|----------|
| `str` | `StringValue` | `string` |
| `bytes` | `BytesValue` | `AvroBinaryValue` |
| `int` | `LongValue` | `int` |
| `float` | `DoubleValue` | `float` |
| `bool` | `BooleanValue` | `bool` |
| `None` | `null` | `null` |
| `list` | `ArrayValue` | `array` (lista) |
| `dict[str, ...]` | `MapValue` | `array` (mapa com chaves string) |

### Valores tipados de atividades {#typed-activity-values}

O SDK estável selecionado aceita dataclasses e enums nos limites de atividade. Envia uma dataclass como mapa dos campos com chaves string e um `Enum` como `.value`, preservando os mesmos bytes Avro dos valores neutros explícitos.

| Limite | Comportamento publicado com ativação explícita |
| --- | --- |
| Argumentos de atividade | `@activity.defn(..., typed=True)` decodifica argumentos posicionais pelas anotações dos parâmetros. |
| Resultados de atividade | `ctx.schedule_activity(..., result_type=T)` decodifica o resultado concluído no yield do workflow, inclusive em grupos paralelos e `ctx.select(...)`. |
| Valores de workflow, filho, cliente, sinal, consulta, atualização e validador | Os adaptadores ampliados do [SDK #255](https://github.com/durable-workflow/sdk-python/pull/255) foram integrados, mas não publicados. Mantenha a conversão explícita para valores neutros nesses limites. |

As anotações de recebimento aceitas são dataclasses, `Enum` (incluindo `IntEnum` e `StrEnum`), `Optional[T]` / `T | None`, `list[T]`, `dict[str, T]`, `str`, `int`, `float`, `bool`, `bytes` e `Any`. Outras anotações, inclusive união de dois tipos diferentes de `None`, geram `TypeError` na declaração ou chamada. A decodificação continua explícita. `result_type` é local e nunca é enviado, comparado ou gravado no histórico. A [referência publicada do SDK](https://github.com/durable-workflow/sdk-python/blob/2.14.1/docs/sdk-reference.md#typed-activity-values) detalha padrões, campos desconhecidos e `TypedValueError`.

Conjuntos, tuplas e objetos datetime, UUID, Decimal, pydantic e attrs ainda precisam de adaptadores explícitos para strings, números, mapas ou listas canônicos. Mudar essa forma durável é uma mudança de compatibilidade do workflow.

## Executar em um servidor compartilhado {#running-against-a-shared-server}

O [Início rápido](#quickstart) acima mostra como iniciar um servidor local com
a imagem Docker publicada. Em equipe, normalmente você aponta o worker Python
para um servidor existente (staging, produção ou desenvolvimento compartilhado):

```python
from durable_workflow import Client

client = Client(
    "https://workflow.example.internal",
    control_token="team-orders-operator-token",
    worker_token="team-orders-worker-token",
    namespace="team-orders",
)
```

Defina `namespace` para o namespace de tenant provisionado para sua equipe no
servidor compartilhado e use as credenciais emitidas para ele. O operador do
Server gerencia a criação de namespaces; veja o
[guia do Server](/docs/polyglot/server) para detalhes.

Para manter a URL, as credenciais e o namespace fora do código, defina as
[variáveis de ambiente compartilhadas por todos os SDKs](./sdk-environment.md) e
crie o cliente com `Client.from_env()`. Isso exige o SDK Python 2.44.0 ou
posterior. `EnvironmentConfig.from_env()` retorna os valores resolvidos,
incluindo a fila de tarefas:

```python
from durable_workflow import Client, EnvironmentConfig, Worker

config = EnvironmentConfig.from_env()
async with Client.from_env() as client:
    worker = Worker(
        client,
        task_queue=config.task_queue or "orders",
        workflows=[OrderWorkflow],
    )
```

Argumentos passados a `from_env()` prevalecem sobre o ambiente, e os demais
argumentos nomeados vão para o construtor. `durable_workflow.sync.Client.from_env()`
faz o mesmo para o cliente síncrono. Construir `Client(...)` diretamente não lê
nenhuma variável de ambiente.

## Páginas de lista e histórico de workflows {#workflow-list-and-history-pages}

O SDK Python estável selecionado fornece os iteradores sob demanda `Client.iter_workflows`, `Client.iter_history` e `WorkflowHandle.iter_history`. Use `async for` para consumir execuções de workflows ou dicionários de eventos de histórico na ordem do Server. Veja os [exemplos e a referência de paginação do SDK](https://python.durable-workflow.com/sdk-reference/#whole-run-histories-and-workflow-lists) e o [código publicado do cliente](https://github.com/durable-workflow/sdk-python/blob/2.17.2/src/durable_workflow/client.py).

Cada iterador busca uma página por vez sem reter as páginas de resultados anteriores. Ele segue páginas vazias que tenham continuação e termina quando a continuação está ausente, é `None` ou está vazia. Encerrar a iteração não busca páginas seguintes. Erros HTTP, cancelamento, páginas de histórico cujo campo `events` não é uma lista de dicionários e continuações malformadas ou cíclicas são propagados. Os itens já entregues não são revertidos, portanto trate uma travessia interrompida como incompleta.

Mantenha namespace, filtros e tamanho de página fixos durante a travessia. O histórico também exige os mesmos `workflow_id` e `run_id` explícitos. O helper do handle recusa um handle sem `run_id`. Uma mudança de namespace é recusada antes da próxima solicitação. Forneça `next_page_token` para retomar em uma continuação opaca da mesma seleção. Não analise, altere ou reutilize esse token com outros filtros, namespaces ou execuções. Percorrer uma lista de workflows que muda não cria um snapshot.

As chamadas existentes `await client.list_workflows(...)` e `await client.get_history(workflow_id, run_id, ...)` continuam retornando **uma página**. Para paginação manual, passe o `next_page_token` retornado à próxima chamada e termine quando o token final estiver ausente, for nulo ou estiver vazio. Uma página parcial ou sequência de dicionários de eventos não é um bundle de replay. Use `await client.export_history(workflow_id, run_id)` ou `await handle.export_history()` para replay offline.

A [verificação de paginação com SDK 2.17.2 instalado / Server nativo 3.9.2](https://github.com/durable-workflow/sdk-python/pull/332#issuecomment-6877331165) cobriu listas filtradas, histórico de uma execução selecionada, retomada opaca, fechamento antecipado e recusa de mudança de namespace, com [aceitação independente](https://github.com/durable-workflow/sdk-python/pull/332#issuecomment-6877373099).
