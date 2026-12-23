---
sidebar_position: 4
title: Довідник команд CLI
description: Усі команди dw з аргументами, параметрами та прикладами.
toc_max_heading_level: 2
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - довідник команд dw
  - параметри CLI
  - dw list
---
import CliCommands from '@site/src/generated/cli-commands.mdx';

# Довідник команд CLI {#cli-command-reference}

Цей список походить із самої `dw` %%artifact.cliVersion%%. `dw <command> --help`
показує те саме у вашому терміналі. Про встановлення й підключення `dw`
розповідає сторінка [Команда dw](./cli.mdx).

## Параметри всіх команд {#global-options}

| Параметр | Значення |
| --- | --- |
| `--output=table`, `--output=json` | Таблиця для читання або один документ JSON. Команди, що виводять списки, приймають і `jsonl`, де кожен об’єкт на окремому рядку |
| `--json` | Скорочення для `--output=json` |
| `-h`, `--help` | Показати довідку |
| `-q`, `--quiet` | Показувати лише помилки |
| `-n`, `--no-interaction` | Ніколи не ставити запитань |

Команди, які звертаються до Server, приймають ще й такі:

| Параметр | Значення |
| --- | --- |
| `--env` | [Профіль](./cli.mdx#configure), який слід використати |
| `-s`, `--server` | Адреса Server |
| `--namespace` | Namespace |
| `--token` | Токен. Інші користувачі машини можуть побачити його у списку процесів, тож краще використовувати профіль |
| `--tls-verify=false` | Не перевіряти сертифікат Server |

Описи наведено англійською, бо вони походять із самої `dw`.

<CliCommands />
