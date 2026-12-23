---
sidebar_position: 4
title: Référence des commandes CLI
description: Toutes les commandes dw avec leurs arguments, leurs options et des exemples.
toc_max_heading_level: 2
tags:
  - CLI
  - reference
  - control-plane
  - automation
keywords:
  - référence des commandes dw
  - options CLI
  - dw list
---
import CliCommands from '@site/src/generated/cli-commands.mdx';

# Référence des commandes CLI {#cli-command-reference}

Cette liste vient de `dw` %%artifact.cliVersion%% lui-même.
`dw <command> --help` affiche la même chose dans votre terminal. Pour installer
et connecter `dw`, consultez [La commande dw](./cli.mdx).

## Options de toutes les commandes {#global-options}

| Option | Signification |
| --- | --- |
| `--output=table`, `--output=json` | Un tableau à lire, ou un seul document JSON. Les commandes qui affichent des listes acceptent aussi `jsonl`, avec un objet par ligne |
| `--json` | Forme courte de `--output=json` |
| `-h`, `--help` | Afficher le texte d’aide |
| `-q`, `--quiet` | Afficher seulement les erreurs |
| `-n`, `--no-interaction` | Ne jamais poser de question |

Les commandes qui communiquent avec un Server acceptent aussi celles-ci :

| Option | Signification |
| --- | --- |
| `--env` | Le [profil](./cli.mdx#configure) à utiliser |
| `-s`, `--server` | L’adresse du Server |
| `--namespace` | L’espace de noms |
| `--token` | Le jeton. Les autres utilisateurs de la machine peuvent le voir dans la liste des processus, il vaut donc mieux utiliser un profil |
| `--tls-verify=false` | Ne pas vérifier le certificat du Server |

Les descriptions sont en anglais, car elles viennent de `dw` lui-même.

<CliCommands />
