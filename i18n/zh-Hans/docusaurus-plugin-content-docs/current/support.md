---
sidebar_position: 15
---

# 支持 {#support}

Durable Workflow 是一个开源项目，可依据 MIT 许可证免费使用。运行、交付它或用它构建生产系统都不需要商业协议。

## 社区支持 {#community-support}

获取 Durable Workflow 帮助的主要途径是社区。社区支持适合公开提问、设计讨论、错误报告以及分享运维模式。

这里最适合讨论：

- 使用问题
- 工作流建模建议
- 如何理解确定性与重放
- 分享想法和模式
- 报告错误或意外行为

### GitHub Discussions {#github-discussions}

对于篇幅较长的问题、设计讨论，以及可能对其他人有帮助的议题，首选 GitHub Discussions。

https://github.com/durable-workflow/workflow/discussions

### Discord {#discord}

Discord 适合：

- 简短提问
- 非正式讨论
- 早期反馈
- 社区协作

https://discord.gg/xu5aDDpqVy

社区支持以尽力而为的方式提供，通常足以满足开发、实验以及许多生产场景的需要。

## 无需我们协助即可运行的部署 {#deployment-support-boundary}

文档完整涵盖以下部署方式：

- **[一个 Server](./deployment.md#single-node-production)**：在你的机器上或生产环境中，使用 Docker Compose
- **[两到三个 Server](./deployment.md#small-clustered-deployments)**：共用一个数据库
- **[Kubernetes](./deployment.md#helm-chart-for-kubernetes)**：使用 Helm Chart

如果你需要多个区域、数据库自动故障转移，或自己的服务等级协议，请先与我们联系。这些取决于你的环境，没有适合所有人的现成方案。

## 商业支持（可选） {#commercial-support-optional}

对于需要更多保障或维护者级别专业知识的团队，我们提供商业支持和咨询。

使用 Durable Workflow **不需要**商业协议，无论是否购买商业支持，全部功能始终完全开源。

商业支持面向在生产系统中运行 Durable Workflow，并重视正确性、升级安全、部署拓扑和长时间运行执行语义的团队。

## 商业支持范围 {#what-commercial-support-covers}

商业支持由项目维护者主导，通常包括：

- **生产部署规划**  
  就单节点、精简小型集群、Kubernetes 以及由支持主导的部署模型之间的选择提供建议，涵盖数据库、共享存储、反向代理、负载均衡器和 Worker 拓扑。

- **容量、可靠性和升级规划**  
  协助审视容量假设、备份与恢复策略、引导与迁移顺序、发布安全和运维手册。

- **安全审查**  
  协助审查按角色限定权限的凭据、网络暴露、内部与公开端点、TLS 终止以及操作人员和 Worker 的访问边界。

- **工作流架构与设计审查**  
  指导正确建模工作流，包括活动边界、信号、收件箱/发件箱用法以及长时间运行的执行模式。

- **确定性与重放安全指导**  
  协助识别和避免非确定性行为、重放问题，以及可能随时间显现的细微正确性问题。

- **升级与版本策略**  
  协助安全升级、工作流版本管理，以及判断何时需要 `continue-as-new` 等模式。

- **复杂工作流行为调试**  
  协助诊断卡住的工作流、意外循环、信号处理问题及其他难以推断的运行时行为。

- **回移与补丁**  
  为受支持版本提供修复和回移，帮助避免维护私有分支。

- **自定义集成（另行约定）**  
  协助将 Durable Workflow 接入聊天平台、审批系统、内部 API 或可观测性工具等现有系统。

## 哪些团队适合商业支持 {#who-commercial-support-is-for}

以下情况通常适合商业支持：

- 在**生产环境**运行 Durable Workflow
- 为**多个团队或服务**部署独立 Server
- 构建**长时间运行或有人参与的工作流**
- 设计超出已验证单区域运行边界的**集群、提供商特定或定制的 Kubernetes/Helm、主备或双活多区域，或自托管自动故障转移拓扑**
- 所在环境重视**正确性和升级安全**
- 需要**维护者级别专业知识**，而非通用咨询
- 希望避免分叉和长期维护风险

## 联系方式 {#contact}

如需讨论商业支持或咨询，请联系：

**support@durable-workflow.com**

我们愿意先进行一次简短交流，了解你的使用场景并确定后续步骤。
