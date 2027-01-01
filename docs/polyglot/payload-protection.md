---
tags:
  - payloads
  - encryption
---

# Protect Payloads

Use payload protection when a workflow's business values should stay unreadable to the runtime and its operators. A configured SDK client seals supported values before sending them to Native Server. Workers open inputs and seal new values using keys held by your application. Enable protection only on the clients and workers serving the chosen workload.

The examples start a protected workflow with one key, stop its worker, then start a replacement with both keys and send a signal using the new write key.

## Run a key rotation example

- [Go SDK](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring) with `payloadcrypto`, as shown [below](#configure-the-go-sdk)
- [PHP SDK](https://php.durable-workflow.com/build/payload-protection/)
- [Python SDK](https://python.durable-workflow.com/guides/payload-protection/)
- [Rust SDK](https://rust.durable-workflow.com/durable_workflow/payload_protection/index.html#protect-workflow-payloads-and-rotate-keys)

## Configure the Go SDK {#configure-the-go-sdk}

The Go SDK takes a `payload.Codec` on `client.Config` and `worker.Config`. The optional `go.durable-workflow.com/sdk/payloadcrypto` module provides the keyring. To rotate, the replacement processes build a keyring that holds both keys and names the new one as the writer:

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

Set `Namespace` on both configurations to the namespace exactly as the Server registers it. Each key is 32 bytes from your secret storage. An empty writer ID makes a read-only keyring, for example for offline replay with `worker.ReplayOptions.PayloadCodec` and `PayloadNamespace`. Keyed signals and all updates must be prepared with `client.PrepareSignal` or `client.PrepareUpdate` so that retries send the original ciphertext. See the [Go documentation](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring).

## Rotate without losing replay access

Generate the new key and distribute both keys to every caller and worker in the namespace. Switch the active write key only after those processes can read both versions. Restart processes that load keys at startup. A replacement worker uses the old key to replay retained input and the new key to seal its result.

Keep old keys while any retained history, external object or backup needed for restoration still uses them. A missing key produces `payload_key_unavailable`. Retained payloads keep their original ciphertext and key IDs.

## Know what is protected

Protection covers durable workflow and ordinary activity inputs and results, recorded side-effect results, and application signals, updates and worker-backed queries. Child and continue-as-new runs inherit protection. External payload storage receives ciphertext. Operator tools can indicate that a value is protected.

IDs, names, namespaces, queues, searchable fields and memo stay visible. In Go and PHP, the text of an application's error stays in the worker, which logs it: the Server gets the error's type and a fixed sentence, so workflows and clients should go by the type. Python and Rust send the text readable, so keep sensitive values out of error messages there. The details of an error or a heartbeat aren't sent at all, and the worker logs that once. Managed ingress falls outside this protection scope. Keep sensitive data out of those fields and logs.

Some steps aren't covered, because workflow code writes values into them that would stay readable. With protection on, a workflow fails as soon as it runs a local activity, signals another workflow, calls a Nexus operation, writes to a workflow stream or reads from a message stream. The error names the step. Workflow code can't catch it, so a saga doesn't undo the steps before it. When a workflow cancels one of its scopes, the worker leaves out the reason and logs that once.

The reason that a client gives when it cancels a workflow isn't encrypted, because operators see it in Waterline and `dw`.

If workflows are running when you turn protection on, let the workers read plain payloads until those workflows have ended. The guide of your SDK names the option. Steps they took before still count, and a message stream they already read goes on.
