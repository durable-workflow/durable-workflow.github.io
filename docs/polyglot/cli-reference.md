---
sidebar_position: 4
title: CLI Command Reference
description: Every dw command with its arguments, options and examples.
toc_max_heading_level: 2
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - dw command reference
  - CLI options
  - dw list
---
import CliCommands from '@site/src/generated/cli-commands.mdx';

# CLI Command Reference

This list comes from `dw` %%artifact.cliVersion%% itself. `dw <command> --help` shows the same in your
terminal. To install and connect `dw`, see [The dw command](./cli.mdx).

## Options of every command {#global-options}

| Option | Meaning |
| --- | --- |
| `--output=table`, `--output=json` | A table to read, or one JSON document. Commands that list something also take `jsonl`, for one object per line |
| `--json` | Short for `--output=json` |
| `-h`, `--help` | Show the help text |
| `-q`, `--quiet` | Show only errors |
| `-n`, `--no-interaction` | Never ask a question |

Commands that talk to a Server also take these:

| Option | Meaning |
| --- | --- |
| `--env` | The [profile](./cli.mdx#configure) to use |
| `-s`, `--server` | The address of the Server |
| `--namespace` | The namespace |
| `--token` | The token. Other users of the machine can see it in the list of processes, so a profile is better |
| `--tls-verify=false` | Don't check the certificate of the Server |

<CliCommands />
