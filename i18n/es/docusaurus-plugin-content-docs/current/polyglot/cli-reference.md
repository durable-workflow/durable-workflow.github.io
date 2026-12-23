---
sidebar_position: 4
title: Referencia de comandos de CLI
description: Todos los comandos de dw con sus argumentos, opciones y ejemplos.
toc_max_heading_level: 2
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - referencia de comandos dw
  - opciones de CLI
  - dw list
---
import CliCommands from '@site/src/generated/cli-commands.mdx';

# Referencia de comandos de CLI {#cli-command-reference}

Esta lista procede del propio `dw` %%artifact.cliVersion%%.
`dw <command> --help` muestra lo mismo en tu terminal. Para instalar y conectar
`dw`, consulta [El comando dw](./cli.mdx).

## Opciones de todos los comandos {#global-options}

| Opción | Significado |
| --- | --- |
| `--output=table`, `--output=json` | Una tabla para leer o un único documento JSON. Los comandos que muestran listas también aceptan `jsonl`, con un objeto por línea |
| `--json` | Forma corta de `--output=json` |
| `-h`, `--help` | Mostrar el texto de ayuda |
| `-q`, `--quiet` | Mostrar solo los errores |
| `-n`, `--no-interaction` | No hacer nunca preguntas |

Los comandos que se comunican con un Server aceptan además estas:

| Opción | Significado |
| --- | --- |
| `--env` | El [perfil](./cli.mdx#configure) que se usa |
| `-s`, `--server` | La dirección del Server |
| `--namespace` | El espacio de nombres |
| `--token` | El token. Otros usuarios de la máquina pueden verlo en la lista de procesos, así que es mejor un perfil |
| `--tls-verify=false` | No comprobar el certificado del Server |

Las descripciones están en inglés porque proceden del propio `dw`.

<CliCommands />
