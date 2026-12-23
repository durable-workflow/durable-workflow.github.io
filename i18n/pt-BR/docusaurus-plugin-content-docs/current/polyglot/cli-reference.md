---
sidebar_position: 4
title: Referência de comandos da CLI
description: Todos os comandos do dw com seus argumentos, opções e exemplos.
toc_max_heading_level: 2
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - referência de comandos dw
  - opções da CLI
  - dw list
---
import CliCommands from '@site/src/generated/cli-commands.mdx';

# Referência de comandos da CLI {#cli-command-reference}

Esta lista vem do próprio `dw` %%artifact.cliVersion%%. `dw <command> --help`
mostra o mesmo no seu terminal. Para instalar e conectar o `dw`, veja [O comando
dw](./cli.mdx).

## Opções de todos os comandos {#global-options}

| Opção | Significado |
| --- | --- |
| `--output=table`, `--output=json` | Uma tabela para ler ou um único documento JSON. Os comandos que mostram listas também aceitam `jsonl`, com um objeto por linha |
| `--json` | Forma curta de `--output=json` |
| `-h`, `--help` | Mostrar o texto de ajuda |
| `-q`, `--quiet` | Mostrar só os erros |
| `-n`, `--no-interaction` | Nunca fazer perguntas |

Os comandos que se comunicam com um Server também aceitam estas:

| Opção | Significado |
| --- | --- |
| `--env` | O [perfil](./cli.mdx#configure) a usar |
| `-s`, `--server` | O endereço do Server |
| `--namespace` | O namespace |
| `--token` | O token. Outros usuários da máquina podem vê-lo na lista de processos, então um perfil é melhor |
| `--tls-verify=false` | Não verificar o certificado do Server |

As descrições estão em inglês porque vêm do próprio `dw`.

<CliCommands />
