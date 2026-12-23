---
sidebar_position: 15
description: 在哪里提出有关 Durable Workflow 的问题、哪些部署可以自己运行、商业支持，以及如何赞助本项目。
---

# 支持 {#support}

Durable Workflow 是采用 MIT 许可证的开源软件。无论是用它开发，还是在生产环境中运行，都不需要签订合同。

## 向社区提问 {#community-support}

- **[GitHub Discussions](https://github.com/durable-workflow/workflow/discussions)**：适合提问和分享想法。以后有同样问题的人可以在那里找到答案。
- **[Discord](https://discord.gg/xu5aDDpqVy)**：适合简短的问题。
- **Issue**：发现错误时，请在 Server、CLI 或你所用 SDK 的[仓库](https://github.com/durable-workflow)中提交。请说明你使用的版本；如果工作流的行为不符合预期，请附上 `dw debug workflow <workflow-id>` 的输出。

回答问题的是志愿者，因此无法保证回复时间。

## 无需我们协助即可运行的部署 {#deployment-support-boundary}

文档完整涵盖以下部署方式：

- **[一个 Server](./deployment.md#single-node-production)**：在你的机器上或生产环境中，使用 Docker Compose
- **[两到三个 Server](./deployment.md#small-clustered-deployments)**：共用一个数据库
- **[Kubernetes](./deployment.md#helm-chart-for-kubernetes)**：使用 Helm Chart

如果你需要多个区域、数据库自动故障转移，或自己的服务等级协议，请先与我们联系。这些取决于你的环境，没有适合所有人的现成方案。

## 商业支持 {#commercial-support-optional}

项目维护者提供付费帮助。常见内容包括：

- **开始之前：** 审查你的工作流和部署，包括部署的安全性
- **规模增长：** 容量规划、备份、升级和更大规模的部署
- **问题排查：** 卡住的工作流、重放错误，以及其他难以解释的行为
- **为你定制的改动：** 针对你所用版本的修复，以及与你的系统集成

请发邮件到 **support@durable-workflow.com**，介绍你正在构建的内容。我们很乐意先简短地聊一聊。

## 赞助者 {#sponsors}

项目的持续发展离不开赞助者和志愿者。感谢：

- <a href="https://freispace.com" target="_blank" rel="noopener sponsored">Freispace Resource Scheduling</a>
- <a href="https://translateabook.com" target="_blank" rel="noopener sponsored">Translate a Book</a>

你可以通过 [GitHub Sponsors](https://github.com/sponsors/durable-workflow) 加入他们。
