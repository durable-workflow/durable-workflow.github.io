---
sidebar_position: 4
title: CLI 命令参考
description: 所有 dw 命令及其参数、选项和示例。
toc_max_heading_level: 2
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - dw 命令参考
  - CLI 选项
  - dw list
---
import CliCommands from '@site/src/generated/cli-commands.mdx';

# CLI 命令参考 {#cli-command-reference}

此列表来自 `dw` %%artifact.cliVersion%% 本身。在终端中运行 `dw <command> --help` 会显示相同的内容。有关安装和连接 `dw` 的说明，请参阅 [dw 命令](./cli.mdx)。

## 所有命令的选项 {#global-options}

| 选项 | 含义 |
| --- | --- |
| `--output=table`, `--output=json` | 供阅读的表格，或单个 JSON 文档。列表类命令还支持 `jsonl`，每行输出一个对象 |
| `--json` | `--output=json` 的简写 |
| `-h`, `--help` | 显示帮助文本 |
| `-q`, `--quiet` | 只显示错误 |
| `-n`, `--no-interaction` | 从不提问 |

与 Server 通信的命令还支持以下选项：

| 选项 | 含义 |
| --- | --- |
| `--env` | 要使用的[配置档](./cli.mdx#configure) |
| `-s`, `--server` | Server 的地址 |
| `--namespace` | 命名空间 |
| `--token` | 令牌。机器上的其他用户可以在进程列表中看到它，因此最好使用配置档 |
| `--tls-verify=false` | 不检查 Server 的证书 |

说明文字直接来自 `dw`，因此为英文。

<CliCommands />
