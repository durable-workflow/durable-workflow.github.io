---
tags:
  - payloads
  - encryption
---

# 保护载荷

如果运行时及其运维人员不应读取工作流的业务数据，请启用载荷保护。配置了保护的 SDK 客户端会加密支持的值，再将其发送给原生 Server。工作进程使用应用保管的密钥解密输入，并加密新值。仅在处理目标工作负载的客户端和工作进程中启用保护。

示例先用一把密钥启动受保护的工作流，然后停止其工作进程，启动持有两把密钥的新进程，最后用新的写入密钥发送信号。

## 运行密钥轮换示例 {#run-a-key-rotation-example}

- [Go SDK](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring) 搭配 `payloadcrypto`，见[下文](#configure-the-go-sdk)
- [PHP SDK](https://php.durable-workflow.com/build/payload-protection/)
- [Python SDK](https://python.durable-workflow.com/guides/payload-protection/)
- [Rust SDK](https://rust.durable-workflow.com/durable_workflow/payload_protection/index.html#protect-workflow-payloads-and-rotate-keys)

## 配置 Go SDK {#configure-the-go-sdk}

Go SDK 在 `client.Config` 和 `worker.Config` 上接受 `payload.Codec`。可选的 `go.durable-workflow.com/sdk/payloadcrypto` 模块提供密钥环。轮换时，替换进程构建一个同时持有两把密钥的密钥环，并将新密钥指定为写入密钥：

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

在两个配置上都将 `Namespace` 设为与 Server 注册时完全一致的命名空间。每把密钥是来自密钥存储的 32 字节。写入 ID 为空会生成只读密钥环，例如用于通过 `worker.ReplayOptions.PayloadCodec` 和 `PayloadNamespace` 进行离线重放。带键的信号和所有更新都必须通过 `client.PrepareSignal` 或 `client.PrepareUpdate` 预备，这样重试时会发送原始密文。参见 [Go 文档](https://go.durable-workflow.com/sdk/payloadcrypto/#Keyring)。

## 轮换密钥并保留重放能力 {#rotate-without-losing-replay-access}

生成新密钥，并将两把密钥分发给命名空间内的所有客户端和工作进程。等这些进程都能读取两个版本后，再切换当前写入密钥。重启在启动时加载密钥的进程。替换后的工作进程使用旧密钥重放已保留的输入，并用新密钥加密结果。

只要已保留的历史记录、外部对象或恢复所需的备份仍依赖旧密钥，就要继续保留该密钥。缺少密钥会产生 `payload_key_unavailable`。已保留载荷的原始密文及密钥 ID 不会改变。

## 保护范围 {#know-what-is-protected}

保护范围包括工作流和普通活动的持久化输入和结果、已记录的副作用结果，以及应用信号、更新和由工作进程执行的查询值。子运行和继续为新运行会继承保护。外部载荷存储收到的是密文。运维工具可以标记受保护的值。

ID、名称、命名空间、队列、可搜索字段和备注仍然可见。在 Go 和 PHP 中，应用错误的文本留在工作进程中，并由其写入日志：Server 只收到错误的类型和一句固定的文字，因此工作流和客户端应根据错误类型进行判断。Python 和 Rust 会以可读形式发送该文本，因此请勿在错误消息中包含敏感值。错误或心跳的详情不会发送，工作进程会在日志中记录一次。托管入口不在保护范围内。请勿将敏感数据写入这些字段和日志。

部分步骤不受保护，因为工作流代码写入其中的值会保持可读。启用保护后，工作流一旦运行本地活动、向其他工作流发送信号、调用 Nexus 操作、写入工作流输出流或读取消息流，就会失败。错误信息会指明该步骤。工作流代码无法捕获此错误，因此 Saga 不会撤销之前的步骤。当工作流取消自己的某个作用域时，工作进程不会发送原因，并在日志中记录一次。

客户端取消工作流时给出的原因不会加密，因为运维人员会在 Waterline 和 `dw` 中看到它。

如果启用保护时仍有工作流在运行，请允许工作进程读取未加密的载荷，直到这些工作流结束。选项名称见所用 SDK 的指南。这些工作流之前执行的步骤仍然有效，已经读取过的消息流也会继续。
