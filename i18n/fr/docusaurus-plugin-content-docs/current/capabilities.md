---
sidebar_position: 2
title: Ce que prend en charge chaque SDK
description: Les fonctionnalités communes aux cinq SDK de Durable Workflow, celles qui diffèrent et la version du langage requise par chaque SDK.
tags:
  - capabilities
  - compatibility
  - polyglot
keywords:
  - capacités de Durable Workflow
  - SDK Go PHP Python Rust TypeScript
  - comparatif des fonctionnalités de moteurs de workflows
---

import SdkSupport from '@site/src/components/SdkSupport';

# Ce que prend en charge chaque SDK {#capability-index}

Les cinq SDK utilisent le même Server, et un workflow dans un langage peut
appeler des activités et des workflows dans un autre. La plupart des
fonctionnalités existent dans tous les SDK.

## Ce qu’il vous faut {#supported-installable-channels}

| SDK | Fonctionne avec |
| --- | --- |
| [Go](./polyglot/go.md) | Go 1.26 ou plus récent |
| [PHP](./polyglot/php.md) | PHP 8.1 ou plus récent. Pour Laravel 12, PHP 8.2 ou plus récent, et pour Laravel 13, PHP 8.3 ou plus récent |
| [Python](./polyglot/python.md) | Python 3.10 ou plus récent |
| [Rust](./polyglot/rust.md) | Rust 1.89 ou plus récent |
| [TypeScript](./polyglot/typescript.md) | Node.js 22.18 ou plus récent, Bun ou Deno. Le client fonctionne aussi sur Cloudflare Workers et dans les navigateurs |

La page [Quelles versions fonctionnent ensemble](./compatibility.md) indique la
version actuelle de chacun.

## Dans les cinq SDK {#capability-and-sdk-floors}

| | |
| --- | --- |
| **Étapes** | [Activités](./defining-workflows/activities.md) avec relances et délais, [workflows enfants](./features/child-workflows.md), [plusieurs étapes à la fois ou une course entre deux](./features/concurrency.md), [effets de bord](./features/side-effects.md) |
| **Attente** | [Temporisateurs](./features/timers.md), [conditions](./features/condition-waits.md), [planifications](./features/schedules.md) |
| **Messages** | [Signaux](./features/signals.md), [requêtes de lecture](./features/queries.md), [mises à jour](./features/updates.md), [flux de messages](./features/message-streams.md) |
| **En cas de problème** | [Annulation](./features/cancel-and-terminate.md) avec nettoyage, [sagas](./features/sagas.md), [réparation et redrive](./failures-and-recovery.md) |
| **Workflows de longue durée** | [Marqueurs de version](./features/versioning.md), [continuer dans une nouvelle exécution](./features/continue-as-new.md), [identifiants de build](./polyglot/worker-build-id-rollout.md#build-ids) |
| **Données** | [Attributs de recherche](./features/search-attributes.md), [mémos](./features/memo.md), [grandes valeurs](./features/external-payload-storage.md), [chiffrement](./polyglot/payload-protection.md) |
| **Tests** | [Relecture d’exécutions enregistrées](./testing.md#service-sdk-replay) et tests avec `dw server:start-dev` |

## Ce qui diffère {#differences}

Ces fonctionnalités sont arrivées plus tard ou doivent être activées :

<SdkSupport features="local_activities worker_sessions sticky_execution update_validators service_calls timeout_cleanup_on_start" />

| | Go | PHP | Python | Rust | TypeScript |
| --- | --- | --- | --- | --- | --- |
| [Flux de workflow](./polyglot/workflow-streams.md) | Oui | Oui | Oui | Oui | Oui |
| Exécuter un workflow [dans un test sans Server](./testing.md) | Oui | Oui | Oui | Oui | Oui |
| Lire l’heure dans un workflow | Oui | Oui | Oui | Oui | Oui |
| Enregistrer des [attributs de recherche](./features/search-attributes.md) | Avec `dw` | Oui | Oui | Avec `dw` | Avec `dw` |

Si une fonctionnalité demande une version récente, sa page indique laquelle. Un
programme peut aussi [demander au Server](./compatibility.md#ask-the-server) ce
qu’il prend en charge.
