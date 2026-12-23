---
sidebar_position: 15
description: Où poser vos questions sur Durable Workflow, ce que vous pouvez exploiter vous-même, l’assistance commerciale et comment soutenir le projet.
---

# Assistance {#support}

Durable Workflow est un logiciel open source sous licence MIT. Vous n’avez pas
besoin de contrat pour développer avec lui ni pour l’exploiter en production.

## Demander à la communauté {#community-support}

- **[GitHub
  Discussions](https://github.com/durable-workflow/workflow/discussions)** pour
  les questions et les idées. Ceux qui se poseront la même question plus tard y
  trouveront la réponse.
- **[Discord](https://discord.gg/xu5aDDpqVy)** pour les questions rapides.
- **Une issue** dans le [dépôt](https://github.com/durable-workflow) du Server,
  de la CLI ou de votre SDK pour un bogue. Indiquez les versions que vous
  utilisez, et joignez la sortie de `dw debug workflow <workflow-id>` si un
  workflow ne fait pas ce que vous attendez.

Ce sont des bénévoles qui répondent : aucun délai n’est garanti.

## Ce que vous pouvez exploiter sans nous {#deployment-support-boundary}

La documentation couvre entièrement ces cas :

- **[Un seul Server](./deployment.md#single-node-production)** sur votre machine
  ou en production, avec Docker Compose
- **[Deux ou trois Servers](./deployment.md#small-clustered-deployments)** avec
  une même base de données
- **[Kubernetes](./deployment.md#helm-chart-for-kubernetes)** avec le chart Helm

Parlez-nous-en d’abord si vous avez besoin de plusieurs régions, d’un
basculement automatique de la base de données ou de votre propre accord de
niveau de service. Tout cela dépend de votre environnement, et nous n’avons pas
de recette valable pour tous.

## Assistance commerciale {#commercial-support-optional}

La personne qui maintient le projet propose une aide payante. Sujets habituels :

- **Avant de commencer :** revue de vos workflows et du déploiement, sécurité
  comprise
- **Croissance :** dimensionnement, sauvegardes, mises à niveau et installations
  plus grandes
- **Problèmes :** workflows bloqués, erreurs de relecture et autres
  comportements difficiles à expliquer
- **Modifications pour vous :** corrections pour la version que vous exploitez
  et intégrations avec vos systèmes

Écrivez à **support@durable-workflow.com** et décrivez ce que vous construisez.
Nous commençons volontiers par un court échange.

## Mécènes {#sponsors}

Les mécènes et les bénévoles font vivre le projet. Merci à eux :

- <a href="https://freispace.com" target="_blank" rel="noopener sponsored">Freispace Resource Scheduling</a>
- <a href="https://translateabook.com" target="_blank" rel="noopener sponsored">Translate a Book</a>

Vous pouvez les rejoindre sur [GitHub
Sponsors](https://github.com/sponsors/durable-workflow).
