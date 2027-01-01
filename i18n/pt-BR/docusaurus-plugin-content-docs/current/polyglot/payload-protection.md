---
tags:
  - payloads
  - encryption
---

# Proteja os payloads

Use a proteção de payloads quando o ambiente de execução e seus operadores não devem ler os dados de negócio de um workflow. Um cliente do SDK configurado criptografa os valores compatíveis antes de enviá-los ao Server nativo. Os workers abrem as entradas e criptografam os novos valores com chaves mantidas pela aplicação. Ative a proteção apenas nos clientes e workers que atendem à carga de trabalho escolhida.

Os exemplos iniciam um workflow protegido com uma chave, param seu worker e iniciam um substituto com ambas as chaves antes de enviar um sinal com a nova chave de gravação.

## Execute um exemplo de troca de chaves {#run-a-key-rotation-example}

- [Go SDK](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring) com `payloadcrypto`, como mostrado [abaixo](#configure-the-go-sdk)
- [PHP SDK](https://php.durable-workflow.com/build/payload-protection/)
- [Python SDK](https://python.durable-workflow.com/guides/payload-protection/)
- [Rust SDK](https://rust.durable-workflow.com/durable_workflow/payload_protection/index.html#protect-workflow-payloads-and-rotate-keys)

## Configure o SDK Go {#configure-the-go-sdk}

O SDK Go recebe um `payload.Codec` em `client.Config` e `worker.Config`. O módulo opcional `go.durable-workflow.com/sdk/payloadcrypto` fornece o chaveiro. Para trocar a chave, os processos substitutos criam um chaveiro que contém as duas chaves e indica a nova como a chave de gravação:

```go
keyring, err := payloadcrypto.NewKeyring("orders-2026-12", []payloadcrypto.Key{
	{ID: "orders-2026-06", Bytes: oldKey},
	{ID: "orders-2026-12", Bytes: newKey},
})
if err != nil {
	return err
}
codec := payload.Codec{Protector: keyring}
clientConfig.PayloadCodec = codec
workerConfig.PayloadCodec = codec
```

Defina `Namespace` nas duas configurações exatamente com o nome do namespace registrado no Server. Cada chave tem 32 bytes vindos do seu armazenamento de segredos. Um ID de gravação vazio cria um chaveiro somente leitura, por exemplo para replay offline com `worker.ReplayOptions.PayloadCodec` e `PayloadNamespace`. Sinais com chave e todas as atualizações devem ser preparados com `client.PrepareSignal` ou `client.PrepareUpdate`, para que as novas tentativas enviem o texto cifrado original. Consulte o [documentação do Go](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring).

## Troque a chave e preserve o acesso para reprodução {#rotate-without-losing-replay-access}

Gere a nova chave e distribua as duas chaves a todos os clientes e workers no namespace. Mude a chave de gravação ativa quando todos esses processos puderem ler as duas versões. Reinicie os processos que carregam as chaves na inicialização. O worker substituto reproduz as entradas retidas com a chave antiga e criptografa seu resultado com a nova.

Mantenha as chaves anteriores enquanto algum histórico, objeto externo ou backup necessário para recuperação ainda depender delas. A ausência de uma chave gera `payload_key_unavailable`. Os payloads retidos preservam o texto cifrado e os IDs de chave originais.

## O que recebe proteção {#know-what-is-protected}

A proteção abrange entradas e resultados duráveis de workflows e atividades comuns, resultados de efeitos colaterais gravados e valores de sinais, atualizações e consultas executadas por workers. Execuções filhas e operações de continuação como nova execução herdam a proteção. O armazenamento externo de payloads recebe dados criptografados. As ferramentas de operação podem indicar que um valor está protegido.

IDs, nomes, namespaces, filas e campos de pesquisa e de memo permanecem visíveis. Em Go e PHP, o texto de um erro da aplicação fica no worker, que o registra no log: o Server recebe o tipo do erro e uma frase fixa, portanto workflows e clientes devem se orientar pelo tipo. Python e Rust enviam o texto legível; ali, não coloque valores sensíveis em mensagens de erro. Os detalhes de um erro ou de um heartbeat não são enviados, e o worker registra isso uma vez no log. A entrada gerenciada fica fora do escopo. Evite gravar dados sensíveis nesses campos ou nos logs.

Algumas etapas não são cobertas, porque o código do workflow grava nelas valores que continuariam legíveis. Com a proteção ativada, um workflow falha assim que executa uma atividade local, envia um sinal a outro workflow, chama uma operação do Nexus, grava em um stream de workflow ou lê de um fluxo de mensagens. O erro indica a etapa. O código do workflow não consegue capturá-lo, então uma saga não desfaz as etapas anteriores. Quando um workflow cancela um de seus escopos, o worker omite o motivo e registra isso uma vez no log.

O motivo que um cliente informa ao cancelar um workflow não é criptografado, porque os operadores o veem no Waterline e no `dw`.

Se houver workflows em execução quando você ativar a proteção, permita que os workers leiam payloads sem criptografia até que esses workflows terminem. O guia do seu SDK informa a opção. As etapas que eles já executaram continuam valendo, e um fluxo de mensagens que já leram continua.
