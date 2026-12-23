---
sidebar_position: 4
title: CLI コマンドリファレンス
description: dw の全コマンドと、その引数、オプション、例。
toc_max_heading_level: 2
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - dw コマンドリファレンス
  - CLI オプション
  - dw list
---
import CliCommands from '@site/src/generated/cli-commands.mdx';

# CLI コマンドリファレンス {#cli-command-reference}

この一覧は、`dw` %%artifact.cliVersion%% 自体が出力したものです。ターミナルで `dw <command> --help` を実行しても、同じ内容が表示されます。`dw` のインストールと接続については、[dw コマンド](./cli.mdx)を参照してください。

## 全コマンド共通のオプション {#global-options}

| オプション | 意味 |
| --- | --- |
| `--output=table`, `--output=json` | 読むための表、または一つの JSON ドキュメント。一覧を表示するコマンドでは、1 行に 1 オブジェクトを出力する `jsonl` も使える |
| `--json` | `--output=json` の短縮形 |
| `-h`, `--help` | ヘルプを表示する |
| `-q`, `--quiet` | エラーだけを表示する |
| `-n`, `--no-interaction` | 質問を一切しない |

Server と通信するコマンドでは、次のオプションも使えます。

| オプション | 意味 |
| --- | --- |
| `--env` | 使用する[プロファイル](./cli.mdx#configure) |
| `-s`, `--server` | Server のアドレス |
| `--namespace` | 名前空間 |
| `--token` | トークン。同じマシンのほかのユーザーがプロセス一覧で見られるため、プロファイルのほうが安全 |
| `--tls-verify=false` | Server の証明書を検証しない |

説明は `dw` 自体の出力なので、英語のままです。

<CliCommands />
