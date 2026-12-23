---
sidebar_position: 15
---

# Assistance {#support}

Durable Workflow est un projet open source utilisable gratuitement sous licence MIT. Aucun accord commercial n'est nécessaire pour l'exécuter, le distribuer ou l'utiliser dans des systèmes de production.

## Assistance communautaire {#community-support}

La communauté est le principal moyen d'obtenir de l'aide sur Durable Workflow. Elle convient aux questions publiques, aux discussions de conception, aux rapports de bogues et au partage de pratiques d'exploitation.

C'est le bon endroit pour :

- Poser des questions d'utilisation
- Demander des conseils de modélisation des workflows
- Comprendre le déterminisme et la relecture
- Partager des idées et des modèles
- Signaler des bogues ou des comportements inattendus

### GitHub Discussions {#github-discussions}

GitHub Discussions est l'endroit privilégié pour les questions détaillées, les discussions de conception et les problèmes qui peuvent être utiles à d'autres personnes.

https://github.com/durable-workflow/workflow/discussions

### Discord {#discord}

Discord convient aux :

- Questions rapides
- Discussions informelles
- Premiers retours
- Collaborations communautaires

https://discord.gg/xu5aDDpqVy

L'assistance communautaire est fournie dans la mesure des disponibilités. Elle suffit souvent pour le développement, l'expérimentation et de nombreux usages en production.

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

## Assistance commerciale facultative {#commercial-support-optional}

Une assistance commerciale et des prestations de conseil sont disponibles pour les équipes qui ont besoin de garanties supplémentaires ou de l'expertise du mainteneur.

L'utilisation de Durable Workflow ne nécessite **pas** d'accord commercial. Toutes les fonctionnalités restent entièrement open source, avec ou sans assistance commerciale.

L'assistance commerciale s'adresse aux équipes dont les systèmes de production exigent de la rigueur sur l'exactitude, la sécurité des mises à niveau, la topologie de déploiement et la sémantique des exécutions longues.

## Contenu de l'assistance commerciale {#what-commercial-support-covers}

Les prestations sont assurées par le mainteneur du projet et couvrent généralement :

- **Planification du déploiement en production**  
  Conseils pour choisir entre les modèles de déploiement mononœud, petit cluster étroit, Kubernetes et accompagnés, y compris la topologie de base de données, de stockage partagé, de proxy inverse, de répartiteur de charge et de workers.

- **Dimensionnement, fiabilité et planification des mises à niveau**  
  Aide sur les hypothèses de capacité, les sauvegardes et restaurations, l'ordre d'initialisation et des migrations, la sécurité des déploiements et les procédures d'exploitation.

- **Revue de sécurité**  
  Aide sur les identifiants limités par rôle, l'exposition réseau, les points de terminaison internes ou publics, la terminaison TLS et les limites d'accès des opérateurs et workers.

- **Revue d'architecture et de conception des workflows**  
  Conseils de modélisation, notamment sur les frontières des activités, les signaux, les boîtes d'entrée et de sortie et les exécutions longues.

- **Déterminisme et sécurité de la relecture**  
  Aide à identifier et éviter les comportements non déterministes, les problèmes de relecture et les défauts subtils susceptibles d'apparaître avec le temps.

- **Stratégie de mise à niveau et de versionnage**  
  Aide pour les mises à niveau sûres, le versionnage des workflows et le choix de modèles comme `continue-as-new`.

- **Diagnostic des comportements complexes**  
  Aide au diagnostic des workflows bloqués, des boucles inattendues, des problèmes de traitement des signaux et des comportements du runtime difficiles à analyser.

- **Correctifs et rétroportages**  
  Accès aux correctifs et rétroportages des versions prises en charge pour éviter l'entretien de forks privés.

- **Intégrations personnalisées sur accord**  
  Aide à l'intégration avec les plateformes de discussion, systèmes d'approbation, API internes ou outils d'observabilité existants.

## À qui s'adresse l'assistance commerciale {#who-commercial-support-is-for}

Elle convient généralement si vous :

- Exécutez Durable Workflow en **production**
- Déployez le serveur autonome pour **plusieurs équipes ou services**
- Construisez des **workflows longs ou avec intervention humaine**
- Concevez une **topologie en cluster, Kubernetes/Helm personnalisée ou propre à un fournisseur, multirégion actif/passif ou actif/actif, ou à basculement automatique auto-hébergé** au-delà du périmètre d'exploitation éprouvé dans une seule région
- Travaillez dans un environnement où **l'exactitude et la sécurité des mises à niveau comptent**
- Recherchez **l'expertise du mainteneur**
- Souhaitez éviter les forks et les risques de maintenance à long terme

## Contact {#contact}

Pour discuter de l'assistance commerciale ou du conseil, contactez :

**support@durable-workflow.com**

Un bref premier échange permet de comprendre votre cas d'usage et de déterminer les prochaines étapes.
