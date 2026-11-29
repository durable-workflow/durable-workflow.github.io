---
tags:
  - payloads
  - encryption
---

# Proteja os payloads no modo de serviço

Use a proteção de payloads quando o ambiente de execução e seus operadores não devem ler os dados de negócio de um workflow. Um cliente do SDK configurado criptografa os valores compatíveis antes de enviá-los ao Server nativo. Os workers abrem as entradas e criptografam os novos valores com chaves mantidas pela aplicação. Ative a proteção apenas nos clientes e workers que atendem à carga de trabalho escolhida.

Use Server nativo 3.33.1 ou posterior que anuncie `protected_signal_validation_v1` nas informações do cluster e a versão correspondente do SDK. Os exemplos iniciam um workflow protegido com uma chave, param seu worker e iniciam um substituto com ambas as chaves antes de enviar um sinal com a nova chave de gravação.

## Execute um exemplo de troca de chaves

- [PHP SDK 3.35.0](https://php.durable-workflow.com/build/payload-protection/)
- [Python SDK 2.27.0](https://python.durable-workflow.com/guides/payload-protection/)
- [Rust SDK 4.27.0](https://rust.durable-workflow.com/durable_workflow/payload_protection/index.html#protect-workflow-payloads-and-rotate-keys)

## Troque a chave e preserve o acesso para reprodução

Gere a nova chave e distribua as duas chaves a todos os clientes e workers no namespace. Mude a chave de gravação ativa quando todos esses processos puderem ler as duas versões. Reinicie os processos que carregam as chaves na inicialização. O worker substituto reproduz as entradas retidas com a chave antiga e criptografa seu resultado com a nova.

Mantenha as chaves anteriores enquanto algum histórico, objeto externo ou backup necessário para recuperação ainda depender delas. A ausência de uma chave gera `payload_key_unavailable`. Os payloads retidos preservam o texto cifrado e os IDs de chave originais.

## O que recebe proteção

A proteção abrange entradas e resultados duráveis de workflows e atividades comuns, resultados de efeitos colaterais gravados e valores de sinais, atualizações e consultas executadas por workers. Execuções filhas e operações de continuação como nova execução herdam a proteção. O armazenamento externo de payloads recebe dados criptografados. As ferramentas de operação podem indicar que um valor está protegido.

IDs, nomes, namespaces, filas, campos de pesquisa e de memo e o texto de erros da aplicação permanecem visíveis. Os detalhes de heartbeat de atividades, checkpoints e a entrada gerenciada ficam fora do escopo. Evite gravar dados sensíveis nesses campos ou nos logs.
