---
sidebar_position: 4
title: CLI-Befehlsreferenz
description: Alle dw-Befehle mit ihren Argumenten, Optionen und Beispielen.
toc_max_heading_level: 2
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - dw-Befehlsreferenz
  - CLI-Optionen
  - dw list
---
import CliCommands from '@site/src/generated/cli-commands.mdx';

# CLI-Befehlsreferenz {#cli-command-reference}

Diese Liste stammt aus `dw` %%artifact.cliVersion%% selbst.
`dw <command> --help` zeigt dasselbe in Ihrem Terminal. Wie Sie `dw`
installieren und verbinden, steht unter [Der Befehl dw](./cli.mdx).

## Optionen aller Befehle {#global-options}

| Option | Bedeutung |
| --- | --- |
| `--output=table`, `--output=json` | Eine Tabelle zum Lesen oder ein JSON-Dokument. Befehle, die etwas auflisten, verstehen auch `jsonl` mit einem Objekt pro Zeile |
| `--json` | Kurzform von `--output=json` |
| `-h`, `--help` | Den Hilfetext anzeigen |
| `-q`, `--quiet` | Nur Fehler anzeigen |
| `-n`, `--no-interaction` | Nie eine Frage stellen |

Befehle, die mit einem Server sprechen, verstehen außerdem diese Optionen:

| Option | Bedeutung |
| --- | --- |
| `--env` | Das zu verwendende [Profil](./cli.mdx#configure) |
| `-s`, `--server` | Die Adresse des Servers |
| `--namespace` | Der Namespace |
| `--token` | Das Token. Andere Benutzer des Rechners können es in der Prozessliste sehen, ein Profil ist deshalb besser |
| `--tls-verify=false` | Das Zertifikat des Servers nicht prüfen |

Die Beschreibungen sind auf Englisch, weil sie aus `dw` selbst stammen.

<CliCommands />
