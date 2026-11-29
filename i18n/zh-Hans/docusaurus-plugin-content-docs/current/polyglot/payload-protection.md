---
tags:
  - payloads
  - encryption
---

# 保护服务模式的载荷

如果运行时及其运维人员不应读取工作流的业务数据，请启用载荷保护。配置了保护的 SDK 客户端会加密支持的值，再将其发送给原生 Server。工作进程使用应用保管的密钥解密输入，并加密新值。仅在处理目标工作负载的客户端和工作进程中启用保护。

使用在集群信息中声明 `protected_signal_validation_v1` 的原生 Server 3.33.1 或更高版本，以及对应的 SDK 版本。示例先用一把密钥启动受保护的工作流，然后停止其工作进程，启动持有两把密钥的新进程，最后用新的写入密钥发送信号。

## 运行密钥轮换示例

- [PHP SDK 3.35.0](https://php.durable-workflow.com/build/payload-protection/)
- [Python SDK 2.27.0](https://python.durable-workflow.com/guides/payload-protection/)
- [Rust SDK 4.27.0](https://rust.durable-workflow.com/durable_workflow/payload_protection/index.html#protect-workflow-payloads-and-rotate-keys)

## 轮换密钥并保留重放能力

生成新密钥，并将两把密钥分发给命名空间内的所有客户端和工作进程。等这些进程都能读取两个版本后，再切换当前写入密钥。重启在启动时加载密钥的进程。替换后的工作进程使用旧密钥重放已保留的输入，并用新密钥加密结果。

只要已保留的历史记录、外部对象或恢复所需的备份仍依赖旧密钥，就要继续保留该密钥。缺少密钥会产生 `payload_key_unavailable`。已保留载荷的原始密文及密钥 ID 不会改变。

## 保护范围

保护范围包括工作流和普通活动的持久化输入和结果、已记录的副作用结果，以及应用信号、更新和由工作进程执行的查询值。子运行和继续为新运行会继承保护。外部载荷存储收到的是密文。运维工具可以标记受保护的值。

ID、名称、命名空间、队列、可搜索字段、备注及应用错误文本仍然可见。活动心跳详情、检查点和托管入口不在保护范围内。请勿将敏感数据写入这些字段和日志。
